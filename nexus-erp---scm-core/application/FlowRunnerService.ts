import { financeService } from './FinanceService';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { procurementService } from './ProcurementService';
import { productionService } from './ProductionService';
import { salesService } from './SalesService';
import { logisticsModuleService } from './LogisticsModuleService';
import { inventoryService } from './InventoryService';
import { supplierRepo } from '../infrastructure/SupplierRepo';
import { customerRepo } from '../infrastructure/CustomerRepo';

export interface FlowRunResult {
  runId: string;
  traces: { superTraceToken: string; salesLegacyTraceToken: string; procurementLegacyTraceToken: string };
  entities: {
    soId: string;
    moIds: string[];
    poId: string;
    materialSkuId: string;
    productSkuId: string;
  };
}

export interface FullFlowParams {
  supplierId: string;
  customerId: string;
  materialSkuId: string;
  productSkuId: string;
  poQty: number;
  soQty: number;
  soAmount: number;
  etaDays: number;
}

function uniqueRunId(): string {
  return `RUN-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
}

/**
 * FlowRunnerService
 * Runs real, in-memory, cross-domain flows to validate "business can circulate".
 *
 * Design goals:
 * - Deterministic enough for repeated runs (domain services already have idempotency guards)
 * - Uses real domain services (no mocks, no placeholders)
 * - Returns trace tokens for causal replay
 */
export class FlowRunnerService {
  async runFullFlow(params?: Partial<FullFlowParams>): Promise<FlowRunResult> {
    const runId = uniqueRunId();
    const superTraceToken = `TRC-RUN-${runId}`;

    // --- 1) Procurement → GR → IV → Pay (P2P loop) ---
    const supplierId = String(params?.supplierId || 'SUP-001').trim();
    const customerId = String(params?.customerId || 'CUST-007').trim();
    const materialSkuId = String(params?.materialSkuId || 'MAT-1001').trim();
    const productSkuId = String(params?.productSkuId || 'SKU-TEE-001').trim();
    const poQty = Math.max(1, Math.floor(Number(params?.poQty ?? 120)));
    const soQty = Math.max(1, Math.floor(Number(params?.soQty ?? 10)));
    const soAmount = Math.max(1, Math.floor(Number(params?.soAmount ?? 12800)));
    const etaDays = Math.max(1, Math.min(365, Math.floor(Number(params?.etaDays ?? 5))));

    if (!supplierId) throw new Error('supplierId is required.');
    if (!customerId) throw new Error('customerId is required.');
    if (!materialSkuId) throw new Error('materialSkuId is required.');
    if (!productSkuId) throw new Error('productSkuId is required.');

    const supplier = await supplierRepo.findById(supplierId);
    if (!supplier) throw new Error(`Supplier not found: ${supplierId}`);
    const customer = await customerRepo.findById(customerId);
    if (!customer) throw new Error(`Customer not found: ${customerId}`);

    const invMaterial = await inventoryRepo.findById(materialSkuId);
    if (!invMaterial) throw new Error(`Material SKU not found in inventory: ${materialSkuId}`);
    const unitCost = Number(invMaterial?.master?.movingAverageCost) || Number(invMaterial?.master?.standardCost) || 25;
    const poAmount = poQty * unitCost;

    const poId = await procurementService.createPO({
      supplierId,
      skuId: materialSkuId,
      qty: poQty,
      amount: poAmount,
      eta: new Date(Date.now() + 86400000 * etaDays).toISOString(),
      traceTokenOverride: superTraceToken,
    });

    await procurementService.approveOrder(poId, `FlowRunner approve ${runId}`, superTraceToken);

    // Logistics becomes part of the real P2P loop: booking -> delivery triggers GR automatically.
    const bookingLogId = await logisticsModuleService.requestBookingFromPO(poId, superTraceToken);
    const shipmentId = await logisticsModuleService.confirmBooking(bookingLogId);
    if (shipmentId) {
      await logisticsModuleService.updateShipmentStep(shipmentId, 'LOADING');
      await logisticsModuleService.updateShipmentStep(shipmentId, 'DEPARTED');
      await logisticsModuleService.updateShipmentStep(shipmentId, 'ARRIVED_HUB');
      await logisticsModuleService.updateShipmentStep(shipmentId, 'DELIVERED');
    }
    await financeService.receiveInvoice({
      poId,
      invoiceNo: `INV-${runId}`,
      amount: poAmount,
      vendorId: supplierId,
      traceTokenOverride: superTraceToken,
    });
    await financeService.releasePayment(poId, undefined, superTraceToken);

    // --- 2) Sales → Production/WIP → Shipment → Payment (O2C + P2M) ---
    const soId = await salesService.submitOrder({
      customerId,
      amount: soAmount,
      items: [{ skuId: productSkuId, qty: soQty, unitPrice: soAmount / soQty }],
      traceTokenOverride: superTraceToken,
    });

    // Create a real MO (do not guess ids). This ensures the flow is runnable even if capability wiring changes.
    const moCreate = await productionService.createMassMoManual({
      orderId: soId,
      skuId: productSkuId,
      plannedQty: soQty,
      dueDateIso: new Date(Date.now() + 86400000 * 14).toISOString().slice(0, 10),
      traceTokenOverride: superTraceToken,
      actor: 'SYSTEM',
    });
    const moId = moCreate.moId;
    await productionService.issueMaterials(moId);
    await productionService.completeOperation(moId, 'EMP-000', 'M1-SEW-01', soQty);
    await productionService.confirmPutaway(moId);

    // Now fulfill order (WMS outbound by lot) then receive payment.
    // O2C financial close requires outbound lot evidence.
    const lots = await inventoryService.listLots({ skuId: productSkuId, limit: 20 });
    const usable = lots.find((l) => Number(l.qtyOnHand || 0) >= soQty);
    if (!usable) {
      throw new Error(`No shippable lot found for productSkuId=${productSkuId}. Please putaway to WMS lot first.`);
    }
    await salesService.fulfillOrderByLot({
      orderId: soId,
      allocations: [{ skuId: productSkuId, lotId: usable.id, qty: soQty }],
      traceTokenOverride: superTraceToken,
    });
    await salesService.receiveOrderPayment(soId, soAmount, superTraceToken);

    return {
      runId,
      traces: {
        superTraceToken,
        salesLegacyTraceToken: `TRC-SALES-${soId}`,
        procurementLegacyTraceToken: `TRC-PO-${poId}`,
      },
      entities: { soId, moIds: [moId], poId, materialSkuId, productSkuId },
    };
  }
}

export const flowRunnerService = new FlowRunnerService();


