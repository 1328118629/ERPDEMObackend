import { causalEngine } from '../core/CausalEngine';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { productionRepo } from '../infrastructure/ProductionRepo';
import { salesRepo } from '../infrastructure/SalesRepo';
import { procurementService } from './ProcurementService';
import { NexusMinter } from './NexusMinter';
import { ProductionAggregate, ProductionMaster } from '../domains/production/domain';
import { productionService } from './ProductionService';
import { supplierRepo } from '../infrastructure/SupplierRepo';
import { iamService } from './IamService';

export type MrpActionType = 'BUY' | 'MAKE';

export interface MrpRecommendation {
  id: string;
  action: MrpActionType;
  skuId: string;
  skuName: string;
  category: string;
  requiredQty: number;
  uom: string;
  evidence: {
    demandQty: number;
    onHand: number;
    available: number;
    openMoQty: number;
    netShortage: number;
  };
}

export interface MrpRunResult {
  runId: string;
  traceToken: string;
  createdAt: string;
  recommendations: MrpRecommendation[];
}

function mintMrpRunId(): string {
  return `MRP-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
}

function chooseSupplierIdByCategory(category: string): string {
  const c = String(category || '').toUpperCase();
  if (c === 'ACCESSORY') return 'SUP-002';
  return 'SUP-001';
}

/**
 * MRP service (AI-kernel aligned, but not ML-dependent):
 * - Derives buy/make recommendations from real repo state
 * - Emits a causal pulse for auditing/replay
 * - Supports one-click execution into Procurement/Production
 */
export class MrpService {
  async runMrp(): Promise<MrpRunResult> {
    const runId = mintMrpRunId();
    const traceToken = `TRC-MRP-${runId}`;

    const [invs, mos, sos] = await Promise.all([inventoryRepo.findAll(), productionRepo.findAll(), salesRepo.findAll()]);

    const inventoryBySkuId = new Map(invs.map(i => [i.id, i]));

    // Demand: all sales orders not shipped/completed/cancelled
    const demandBySkuId = new Map<string, number>();
    for (const so of sos) {
      const st = String(so.master.status || '').toUpperCase();
      if (st === 'SHIPPED' || st === 'COMPLETED' || st === 'CANCELLED') continue;
      for (const it of so.items) {
        demandBySkuId.set(it.skuId, (demandBySkuId.get(it.skuId) || 0) + Number(it.quantity || 0));
      }
    }

    // Supply in-process: open production orders for product SKUs
    const openMoQtyBySkuId = new Map<string, number>();
    for (const mo of mos) {
      if (mo.master.status === 'COMPLETED') continue;
      const remaining = Math.max(0, Number(mo.master.plannedQty || 0) - Number(mo.master.completedQty || 0));
      if (remaining <= 0) continue;
      openMoQtyBySkuId.set(mo.master.skuId, (openMoQtyBySkuId.get(mo.master.skuId) || 0) + remaining);
    }

    const recommendations: MrpRecommendation[] = [];
    for (const [skuId, demandQty] of demandBySkuId.entries()) {
      const inv = inventoryBySkuId.get(skuId);
      const onHand = inv?.totalOnHand ?? 0;
      const available = inv?.totalAvailable ?? 0;
      const openMoQty = openMoQtyBySkuId.get(skuId) || 0;
      const netShortage = Math.max(0, demandQty - (available + openMoQty));
      if (netShortage <= 0) continue;

      const category = String(inv?.master?.category || 'UNKNOWN');
      const action: MrpActionType = category.toUpperCase() === 'PRODUCT' ? 'MAKE' : 'BUY';
      recommendations.push({
        id: NexusMinter.mintRequirementId('MRP', skuId),
        action,
        skuId,
        skuName: inv?.master?.name || skuId,
        category,
        requiredQty: netShortage,
        uom: inv?.master?.uom || 'Pcs',
        evidence: { demandQty, onHand, available, openMoQty, netShortage },
      });
    }

    // Emit pulse for replay/audit (no downstream dependency required)
    await causalEngine.publishState({
      id: `MRP-RUN-${Date.now()}`,
      eventType: 'MrpRunCompleted@v1',
      domainId: 'PLANNING',
      traceToken,
      subjectId: runId,
      idempotencyKey: `planning:mrp:run:${runId}`,
      decisionOutput: {
        runId,
        recommendationCount: recommendations.length,
        skuIds: recommendations.map(r => r.skuId),
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });

    return { runId, traceToken, createdAt: new Date().toISOString(), recommendations };
  }

  async executeRecommendation(params: { traceToken: string; rec: MrpRecommendation }): Promise<void> {
    const traceToken = String(params.traceToken || '').trim();
    if (!traceToken) throw new Error('traceToken is required.');

    await iamService.assertPermission({ permission: 'PLANNING_EXECUTE', traceToken, subjectId: params.rec?.skuId, decisionOutput: { action: params.rec?.action } });

    const rec = params.rec;
    if (rec.action === 'BUY') {
      const supplierId = chooseSupplierIdByCategory(rec.category);
      const supplier = await supplierRepo.findById(supplierId);
      if (!supplier) throw new Error(`Supplier not found: ${supplierId}`);

      const inv = await inventoryRepo.findById(rec.skuId);
      const unitCost = Number(inv?.master?.movingAverageCost) || Number(inv?.master?.standardCost) || 0;
      if (!Number.isFinite(unitCost) || unitCost <= 0) throw new Error(`Missing unit cost for SKU: ${rec.skuId}`);

      await procurementService.createPO({
        supplierId,
        skuId: rec.skuId,
        qty: rec.requiredQty,
        amount: rec.requiredQty * unitCost,
        eta: new Date(Date.now() + 86400000 * 7).toISOString(),
        traceTokenOverride: traceToken,
      });
      return;
    }

    // MAKE: create a planned production order (MO) and broadcast a production pulse
    const moId = `MO-${Date.now().toString().slice(-4)}-${Math.random().toString(36).substring(2, 6)}`.toUpperCase();
    const master = new ProductionMaster(
      moId,
      `Planned MO: ${rec.skuName}`,
      'MASS',
      rec.skuId,
      Math.max(1, Math.floor(rec.requiredQty)),
      0,
      'CREATED',
      'NORMAL',
      new Date(Date.now() + 86400000 * 10),
    );

    const agg = new ProductionAggregate(master, {
      accumulatedLaborCost: 0,
      accumulatedMaterialCost: 0,
      overheadAllocated: 0,
      lastAssetUpdate: new Date(),
    });
    await productionRepo.save(agg);

    await causalEngine.publishState({
      id: `PROD-PLAN-${Date.now()}`,
      eventType: 'ProductionTaskCreated@v1',
      domainId: 'PRODUCTION',
      traceToken,
      subjectId: moId,
      decisionOutput: { skuId: rec.skuId, qty: rec.requiredQty, source: 'MRP' },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });

    // Optional: immediately issue materials if available, so the flow can circulate.
    try {
      await productionService.issueMaterials(moId);
    } catch {
      // If materials are not available yet, keep MO in CREATED/READY state; MRP+WMS will resolve later.
    }
  }
}

export const mrpService = new MrpService();


