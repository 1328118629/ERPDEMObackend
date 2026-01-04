import { causalEngine } from '../core/CausalEngine';
import { salesRepo } from '../infrastructure/SalesRepo';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { productionRepo } from '../infrastructure/ProductionRepo';
import { supplierRepo } from '../infrastructure/SupplierRepo';
import { recipeService } from './RecipeService';
import { SalesOrderAggregate, OrderExtension } from '../domains/sales/domain';
import { ProductionAggregate, ProductionMaster, WorkStationMachine } from '../domains/production/domain';
import { orderLifecycleService } from './OrderLifecycleService';
import { salesService } from './SalesService';
import { isSalesBackendEnabled, SalesOrderPayload, upsertSalesOrder } from './services/SalesApi';

export interface MaterialRequirementLine {
  componentSkuId: string;
  componentName: string;
  category: string;
  uom: string;
  requiredQty: number;
  availableQty: number;
  shortageQty: number;
  currency: string;
  unitCost: number;
  shortageValue: number;
}

export interface ProcurementSuggestion {
  componentSkuId: string;
  supplierId: string;
  supplierName: string;
  recommendedQty: number;
  uom: string;
  etaIso: string;
  estimatedAmount: number;
  currency: string;
  reason: string;
}

export interface OrderPrePlanResult {
  orderId: string;
  traceToken: string;
  planId: string;
  createdAt: string;
  sample: {
    sampleMoId: string;
    dueDate: string;
    suggestedMachineId: string;
    suggestedDurationDays: number;
  };
  productionScale: {
    plannedScaleQty: number;
    dueDate: string;
    massMoIds: string[];
    estimatedLeadTimeDays: number;
  };
  materials: {
    missingRecipeSkuIds: string[];
    hasShortage: boolean;
    lines: MaterialRequirementLine[];
    shortageSkuIds: string[];
    shortageValueTotal: number;
  };
  procurement: {
    suggestions: ProcurementSuggestion[];
  };
}

function safeJsonParse<T>(s: string, fallback: T): T {
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

function safeJsonStringify(x: any): string {
  try {
    return JSON.stringify(x);
  } catch {
    return '{}';
  }
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86400000);
}

function pickMachineForSku(machines: WorkStationMachine[], skuId: string): WorkStationMachine | null {
  const upper = String(skuId || '').toUpperCase();
  if (upper.includes('TEE')) return machines.find(m => m.id === 'M1-SEW-02') || machines[0] || null;
  return machines.find(m => m.id === 'M1-SEW-01') || machines[0] || null;
}

function estimateDurationDays(plannedQty: number, machine: WorkStationMachine | null): number {
  const cap = Math.max(1, Math.floor(machine?.dailyCapacity || 1));
  return Math.max(1, Math.ceil(Math.max(1, Math.floor(plannedQty)) / cap));
}

function chooseSupplierIdByCategory(category: string): string {
  const c = String(category || '').toUpperCase();
  if (c === 'ACCESSORY') return 'SUP-002';
  return 'SUP-001';
}

function cloneOrderExtensionWithStrategy(ext: OrderExtension, strategySnapshot: string): OrderExtension {
  return new OrderExtension(
    ext.orderId,
    ext.rawPayload,
    ext.buyerMessage,
    ext.shippingAddress,
    ext.customerPhone,
    ext.demandSnapshot,
    ext.logisticsCompany,
    ext.trackingNumber,
    strategySnapshot,
  );
}

export class OrderPrePlanService {
  /**
   * Warning-first (not hard-lock):
   * - Always creates SAMPLE + MASS MOs
   * - Computes BOM/material plan only when recipe exists
   * - Emits pulses for replay
   * - Persists snapshot in SalesOrder.extension.strategySnapshot
   */
  async runPrePlan(params: {
    orderId: string;
    plannedScaleQty: number;
    dueDateIso: string;
    traceTokenOverride?: string;
    mode?: 'FULL' | 'PLAN_ONLY';
  }): Promise<OrderPrePlanResult> {
    const orderId = String(params.orderId || '').trim();
    const plannedScaleQty = Math.max(1, Math.floor(Number(params.plannedScaleQty || 0)));
    const dueDateIso = String(params.dueDateIso || '').trim();
    if (!orderId) throw new Error('orderId is required.');
    if (!dueDateIso) throw new Error('dueDateIso is required.');

    const orderAgg = isSalesBackendEnabled()
      ? await salesService.getOrderAggregate(orderId)
      : await salesRepo.findById(orderId);
    if (!orderAgg) throw new Error('Order not found.');

    const traceToken =
      typeof params.traceTokenOverride === 'string' && params.traceTokenOverride.trim()
        ? params.traceTokenOverride.trim()
        : `TRC-SALES-${orderId}`;

    const dueDate = new Date(dueDateIso);
    if (!Number.isFinite(dueDate.getTime())) throw new Error('Invalid dueDateIso.');
    const mode: 'FULL' | 'PLAN_ONLY' = params.mode === 'PLAN_ONLY' ? 'PLAN_ONLY' : 'FULL';

    const planId = `PREPLAN-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const machines = await productionRepo.findMachines();

    const invAll = await inventoryRepo.findAll();
    const invBySku = new Map(invAll.map(i => [i.id, i]));

    // Classify order lines:
    // - PRODUCT -> MAKE path (needs recipe/BOM, creates MOs)
    // - MATERIAL/ACCESSORY -> BUY path (no recipe required, generates procurement suggestion)
    const makeItems = orderAgg.items.filter(it => String(invBySku.get(it.skuId)?.master?.category || '').toUpperCase() === 'PRODUCT');
    const buyItems = orderAgg.items.filter(it => !makeItems.some(m => m.id === it.id));

    // 1) SAMPLE MO (FULL mode only)
    let sampleMoId = 'N/A';
    let sampleDue = new Date();
    let sampleMachineId = 'N/A';
    let sampleDurationDays = 0;
    if (mode === 'FULL' && makeItems.length > 0) {
      const primarySku = makeItems[0]?.skuId || orderAgg.items[0]?.skuId || 'UNKNOWN';
      const sampleMachine = pickMachineForSku(machines, primarySku);
      sampleDurationDays = estimateDurationDays(1, sampleMachine);
      sampleDue = addDays(new Date(), sampleDurationDays);
      sampleMachineId = sampleMachine?.id || 'UNASSIGNED';
      sampleMoId = `MO-SAMPLE-${orderId}-${Date.now().toString().slice(-5)}`.toUpperCase();

      const sampleMaster = new ProductionMaster(
        sampleMoId,
        `Sample for ${orderId}`,
        'SAMPLE',
        primarySku,
        1,
        0,
        'CREATED',
        'NORMAL',
        sampleDue,
        orderId,
        orderAgg.master.customerName,
      );
      const sampleAgg = new ProductionAggregate(sampleMaster, {
        accumulatedLaborCost: 0,
        accumulatedMaterialCost: 0,
        overheadAllocated: 0,
        lastAssetUpdate: new Date(),
      });
      sampleAgg.assignedMachineId = sampleMachine?.id || null;
      sampleAgg.assignedLineId = 'LINE-02';
      await productionRepo.save(sampleAgg);

      await causalEngine.publishState({
        id: `SAMPLE-REQ-${Date.now()}`,
        eventType: 'SampleRequested@v1',
        domainId: 'DESIGN',
        traceToken,
        subjectId: orderId,
        idempotencyKey: `design:sample:request:${orderId}`,
        decisionOutput: { orderId, sampleMoId, skuId: primarySku, qty: 1, dueDate: sampleDue.toISOString() },
        confidence: 1.0,
        occurredOn: new Date(),
        status: 'COMMITTED',
      });

      // Drive order into PROTOTYPING (sampling can be parallel with procurement).
      try {
        await orderLifecycleService.transitionOrderStatus({
          orderId,
          traceToken,
          nextStatus: 'PROTOTYPING',
          reason: 'Sample requested (can run in parallel with procurement).',
          actor: 'SYSTEM',
        });
      } catch {
        // ignore
      }
    }

    // 2) MASS MOs (only for PRODUCT lines; multi-SKU)
    const orderTotalQty = orderAgg.items.reduce((s, it) => s + Math.max(1, Math.floor(Number(it.quantity || 1))), 0);
    const scaleFactor = plannedScaleQty / Math.max(1, orderTotalQty);
    const massMoIds: string[] = [];

    // Materials plan (computed only if recipe exists)
    const missingRecipeSkuIds = new Set<string>();
    const requirementsByComponent = new Map<string, MaterialRequirementLine>();

    // BUY path: treat the line item itself as material requirement (no recipe needed)
    for (const it of buyItems) {
      const inv = invBySku.get(it.skuId);
      const category = String(inv?.master?.category || 'UNKNOWN');
      const uom = String(inv?.master?.uom || 'Pcs');
      const unitCost = Number(inv?.master?.movingAverageCost) || Number(inv?.master?.standardCost) || 0;
      const baseQty = Math.max(1, Math.floor(Number(it.quantity || 1)));
      const requiredQty = Math.max(1, Math.ceil(baseQty * scaleFactor));
      const availableQty = Number(inv?.totalAvailable) || 0;
      const shortageQty = Math.max(0, requiredQty - availableQty);
      const shortageValue = shortageQty * Math.max(0, unitCost);
      requirementsByComponent.set(it.skuId, {
        componentSkuId: it.skuId,
        componentName: inv?.master?.name || it.skuId,
        category,
        uom,
        requiredQty,
        availableQty,
        shortageQty,
        currency: 'CNY',
        unitCost,
        shortageValue: Math.round(shortageValue * 100) / 100,
      });
    }

    // MAKE path: PRODUCT lines require recipe/BOM for material plan.
    // In PLAN_ONLY mode, we do NOT create MOs (Production should be explicit).
    for (const it of makeItems) {
      const baseQty = Math.max(1, Math.floor(Number(it.quantity || 1)));
      const plannedProductQty = Math.max(1, Math.ceil(baseQty * scaleFactor));
      // Attach BOM / compute material requirements (both modes)
      const recipe = await recipeService.getEffectiveRecipe(it.skuId, dueDate.toISOString());
      if (!recipe) {
        missingRecipeSkuIds.add(it.skuId);
      } else {
        for (const c of recipe.components) {
          const inv = invBySku.get(c.componentSkuId);
          const perUnit = c.qtyPerUnit / Math.max(1, Number((recipe as any).baseQty || 1));
          const requiredQty = perUnit * plannedProductQty;
          const availableQty = Number(inv?.totalAvailable) || 0;
          const uom = String((inv as any)?.extension?.specs?.uomCode || inv?.master?.uom || 'PCS');
          const currency = String((inv as any)?.extension?.specs?.currencyCode || 'CNY');
          const unitCost = Number(inv?.master?.movingAverageCost) || Number(inv?.master?.standardCost) || 0;
          const category = String(inv?.master?.category || 'UNKNOWN');

          const prev = requirementsByComponent.get(c.componentSkuId);
          const mergedRequired = (prev?.requiredQty || 0) + requiredQty;
          const shortageQty = Math.max(0, mergedRequired - availableQty);
          const shortageValue = shortageQty * Math.max(0, unitCost);
          requirementsByComponent.set(c.componentSkuId, {
            componentSkuId: c.componentSkuId,
            componentName: inv?.master?.name || c.componentSkuId,
            category,
            uom,
            requiredQty: Math.round(mergedRequired * 1000) / 1000,
            availableQty,
            shortageQty: Math.round(shortageQty * 1000) / 1000,
            currency,
            unitCost,
            shortageValue: Math.round(shortageValue * 100) / 100,
          });
        }
      }

      if (mode === 'FULL') {
        const machine = pickMachineForSku(machines, it.skuId);
        const durationDays = estimateDurationDays(plannedProductQty, machine);

        const moId = `MO-${orderId}-${it.skuId}-${Date.now().toString().slice(-5)}`
          .toUpperCase()
          .replace(/[^A-Z0-9-]/g, '');
        massMoIds.push(moId);

        const master = new ProductionMaster(
          moId,
          `Mass plan for ${orderId}`,
          'MASS',
          it.skuId,
          plannedProductQty,
          0,
          'CREATED',
          'NORMAL',
          dueDate,
          orderId,
          orderAgg.master.customerName,
        );
        // Seed operations so production progress is measurable (state vector transitions).
        master.operations = [
          { id: `OP-CUT-${moId}`, name: 'CUT', targetQty: plannedProductQty, completedQty: 0, orderIndex: 1 },
          { id: `OP-SEW-${moId}`, name: 'SEW', targetQty: plannedProductQty, completedQty: 0, orderIndex: 2 },
          { id: `OP-QC-${moId}`, name: 'QC', targetQty: plannedProductQty, completedQty: 0, orderIndex: 3 },
          { id: `OP-PACK-${moId}`, name: 'PACK', targetQty: plannedProductQty, completedQty: 0, orderIndex: 4 },
        ];
        const agg = new ProductionAggregate(master, {
          accumulatedLaborCost: 0,
          accumulatedMaterialCost: 0,
          overheadAllocated: 0,
          lastAssetUpdate: new Date(),
        });
        agg.assignedMachineId = machine?.id || null;
        agg.assignedLineId = 'LINE-01';
        if (recipe) {
          agg.bom = recipe.components.map(c => {
            const inv = invBySku.get(c.componentSkuId);
            const perUnit = c.qtyPerUnit / Math.max(1, Number((recipe as any).baseQty || 1));
            const requiredQty = Math.max(1, Math.floor(perUnit * plannedProductQty));
            const available = Number(inv?.totalAvailable) || 0;
            return {
              skuId: c.componentSkuId,
              materialName: inv?.master?.name || c.componentSkuId,
              requiredQty,
              isReady: available >= requiredQty,
            };
          });
        }

        await productionRepo.save(agg);

        await causalEngine.publishState({
          id: `PROD-PREPLAN-${Date.now()}-${moId}`,
          eventType: 'ProductionScaleEstimated@v1',
          domainId: 'PLANNING',
          traceToken,
          subjectId: orderId,
          idempotencyKey: `planning:preplan:mo:${orderId}:${moId}`,
          decisionOutput: {
            orderId,
            moId,
            skuId: it.skuId,
            plannedQty: plannedProductQty,
            dueDate: dueDate.toISOString(),
            suggestedMachineId: machine?.id || null,
            suggestedDurationDays: durationDays,
          },
          confidence: 1.0,
          occurredOn: new Date(),
          status: 'COMMITTED',
        });
      }
    }

    const lines = Array.from(requirementsByComponent.values()).sort((a, b) => b.shortageValue - a.shortageValue);
    const shortageSkuIds = lines.filter(l => l.shortageQty > 0).map(l => l.componentSkuId);
    const shortageValueTotal = lines.reduce((s, l) => s + (Number(l.shortageValue) || 0), 0);
    const hasShortage = shortageSkuIds.length > 0;

    // 3) Procurement suggestions (only for real shortages)
    const suggestions: ProcurementSuggestion[] = [];
    for (const l of lines.filter(x => x.shortageQty > 0)) {
      const supplierId = chooseSupplierIdByCategory(l.category);
      const supplier = await supplierRepo.findById(supplierId);
      if (!supplier) continue;
      const etaIso = addDays(new Date(), 7).toISOString();
      const recommendedQty = Math.max(1, Math.ceil(l.shortageQty));
      const estimatedAmount = recommendedQty * Math.max(0, l.unitCost);
      suggestions.push({
        componentSkuId: l.componentSkuId,
        supplierId,
        supplierName: supplier.master.name,
        recommendedQty,
        uom: l.uom,
        etaIso,
        estimatedAmount: Math.round(estimatedAmount * 100) / 100,
        currency: 'CNY',
        reason: `Shortage=${l.shortageQty} ${l.uom}; category=${l.category}`,
      });
    }

    // 4) Lead-time estimate: parallel capacity by machine id
    const machineLoadDays = new Map<string, number>();
    for (const moId of massMoIds) {
      const agg = await productionRepo.findById(moId);
      const machineId = String(agg?.assignedMachineId || 'UNASSIGNED');
      const qty = Number(agg?.master?.plannedQty || 1);
      const machine = machines.find(m => m.id === agg?.assignedMachineId) || null;
      const dur = estimateDurationDays(qty, machine);
      machineLoadDays.set(machineId, (machineLoadDays.get(machineId) || 0) + dur);
    }
    const estimatedLeadTimeDays = massMoIds.length > 0 ? Math.max(1, ...Array.from(machineLoadDays.values())) : 0;

    await causalEngine.publishState({
      id: `PREPLAN-MAT-${Date.now()}`,
      eventType: 'OrderMaterialPrePlanGenerated@v1',
      domainId: 'PLANNING',
      traceToken,
      subjectId: orderId,
      idempotencyKey: `planning:preplan:materials:${orderId}:${planId}`,
      decisionOutput: {
        orderId,
        planId,
        missingRecipeSkuIds: Array.from(missingRecipeSkuIds),
        hasShortage,
        shortageSkuIds,
        shortageValueTotal,
        lines: lines.map(x => ({
          componentSkuId: x.componentSkuId,
          requiredQty: x.requiredQty,
          availableQty: x.availableQty,
          shortageQty: x.shortageQty,
          uom: x.uom,
          unitCost: x.unitCost,
          currency: x.currency,
        })),
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });

    await causalEngine.publishState({
      id: `PREPLAN-LT-${Date.now()}`,
      eventType: 'OrderLeadTimeEstimated@v1',
      domainId: 'PLANNING',
      traceToken,
      subjectId: orderId,
      idempotencyKey: `planning:preplan:leadtime:${orderId}:${planId}`,
      decisionOutput: {
        orderId,
        planId,
        estimatedLeadTimeDays,
        hasMaterialBlockingShortage: hasShortage,
        machineLoadDays: Array.from(machineLoadDays.entries()).map(([machineId, days]) => ({ machineId, days })),
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });

    // Evaluate kitting once (non-blocking). Only in FULL mode to reduce cross-module coupling.
    if (mode === 'FULL') {
      try {
        await orderLifecycleService.evaluateMaterialKitting({ orderId, traceToken, actor: 'SYSTEM' });
      } catch {
        // ignore
      }
    }

    // Persist snapshot into order extension
    await this.persistPlanSnapshot(orderAgg, {
      planId,
      traceToken,
      sample: { sampleMoId, dueDate: sampleDue.toISOString(), suggestedMachineId: sampleMachineId !== 'N/A' ? sampleMachineId : null, suggestedDurationDays: sampleDurationDays },
      productionScale: { plannedScaleQty, dueDate: dueDate.toISOString(), massMoIds, estimatedLeadTimeDays },
      materials: { missingRecipeSkuIds: Array.from(missingRecipeSkuIds), hasShortage, shortageSkuIds, shortageValueTotal, lines },
      procurement: { suggestions },
      updatedAt: new Date().toISOString(),
    });

    return {
      orderId,
      traceToken,
      planId,
      createdAt: new Date().toISOString(),
      sample: {
        sampleMoId,
        dueDate: sampleDue.toISOString(),
        suggestedMachineId: sampleMachineId,
        suggestedDurationDays: sampleDurationDays,
      },
      productionScale: {
        plannedScaleQty,
        dueDate: dueDate.toISOString(),
        massMoIds,
        estimatedLeadTimeDays,
      },
      materials: {
        missingRecipeSkuIds: Array.from(missingRecipeSkuIds),
        hasShortage,
        lines,
        shortageSkuIds,
        shortageValueTotal: Math.round(shortageValueTotal * 100) / 100,
      },
      procurement: { suggestions },
    };
  }

  private async persistPlanSnapshot(order: SalesOrderAggregate, plan: any): Promise<void> {
    const current = safeJsonParse<Record<string, any>>(order.extension.strategySnapshot || '{}', {});
    const next = { ...current, orderPrePlan: plan };
    const nextExt = cloneOrderExtensionWithStrategy(order.extension, safeJsonStringify(next));
    order.extension = nextExt;
    if (isSalesBackendEnabled()) {
      const payload: SalesOrderPayload = {
        orderId: order.master.id,
        customerId: order.master.customerId,
        customerName: order.master.customerName,
        platform: order.master.platform,
        platformOrderId: order.master.platformOrderId,
        storeName: order.master.storeName,
        status: order.master.status,
        totalAmount: order.master.totalAmount,
        currency: order.master.currency || 'CNY',
        paymentTime: order.master.paymentTime ? order.master.paymentTime.toISOString() : undefined,
        extension: {
          rawPayload: order.extension.rawPayload,
          buyerMessage: order.extension.buyerMessage,
          shippingAddress: order.extension.shippingAddress,
          customerPhone: order.extension.customerPhone,
          demandSnapshot: order.extension.demandSnapshot,
          logisticsCompany: order.extension.logisticsCompany,
          trackingNumber: order.extension.trackingNumber,
          strategySnapshot: order.extension.strategySnapshot,
        },
        items: order.items.map((line) => {
          const qty = Math.max(1, Math.floor(Number(line.quantity || 0)));
          const unitPrice = Number(line.unitPrice || 0);
          return {
            lineId: line.id,
            skuId: String(line.skuId || '').trim(),
            skuName: String(line.productName || line.platformSku || line.skuId || 'Item'),
            qty,
            unitPrice,
            amount: qty * unitPrice,
          };
        }),
      };
      await upsertSalesOrder(payload);
      return;
    }
    await salesRepo.save(order);
  }
}

export const orderPrePlanService = new OrderPrePlanService();


