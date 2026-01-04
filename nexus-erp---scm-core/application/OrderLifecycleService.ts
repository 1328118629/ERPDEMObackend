import { causalEngine } from '../core/CausalEngine';
import { salesRepo } from '../infrastructure/SalesRepo';
import { productionRepo } from '../infrastructure/ProductionRepo';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { OrderAuditLog, OrderStatus, SalesOrderAggregate } from '../domains/sales/domain';
import { salesService } from './SalesService';
import { productionService } from './ProductionService';
import { inventoryService } from './InventoryService';
import { isSalesBackendEnabled, SalesOrderPayload, upsertSalesOrder } from './services/SalesApi';
import { isInventoryBackendEnabled } from './services/InventoryApi';
import { isProductionBackendEnabled } from './services/ProductionApi';

type SampleStatus = 'NONE' | 'REQUESTED' | 'APPROVED';

export interface OrderVectorState {
  orderStatus: OrderStatus;
  sampleStatus: SampleStatus;
  kitCoveragePct: number;
  productionProgressPct: number;
  scheduleStatus: 'NONE' | 'SCHEDULED';
  warnings: string[];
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

function clampPct(x: number): number {
  if (!Number.isFinite(x)) return 0;
  return Math.max(0, Math.min(100, Math.round(x * 10) / 10));
}

export class OrderLifecycleService {
  private async loadOrder(orderId: string): Promise<SalesOrderAggregate | null> {
    if (isSalesBackendEnabled()) {
      return await salesService.getOrderAggregate(orderId);
    }
    return await salesRepo.findById(orderId);
  }

  private buildSalesPayload(order: SalesOrderAggregate): SalesOrderPayload {
    const items = order.items.map((line) => {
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
    });

    return {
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
      items,
    };
  }

  private async persistOrder(order: SalesOrderAggregate): Promise<void> {
    if (isSalesBackendEnabled()) {
      await upsertSalesOrder(this.buildSalesPayload(order));
      return;
    }
    await salesRepo.save(order);
  }

  async getOrderVectorState(params: { orderId: string }): Promise<OrderVectorState> {
    const orderId = String(params.orderId || '').trim();
    if (!orderId) throw new Error('orderId is required.');

    const order = await this.loadOrder(orderId);
    if (!order) throw new Error('Order not found.');

    const prePlan = safeJsonParse<any>(order.extension.strategySnapshot || '{}', {}).orderPrePlan || null;
    const sampleStatus: SampleStatus = (prePlan?.sample?.status as SampleStatus) || (prePlan?.sample?.sampleMoId ? 'REQUESTED' : 'NONE');

    // Related MOs are linked by ProductionMaster.styleNo (we store orderId there).
    const mos = (isProductionBackendEnabled() ? await productionService.listOrders() : await productionRepo.findAll())
      .filter(m => String(m.master.styleNo || '').trim() === orderId);
    const massMos = mos.filter(m => m.master.orderType === 'MASS');

    // Kitting coverage: average of BOM line readiness across mass MOs.
    let kitCoveragePct = 0;
    if (massMos.length > 0) {
      const perMo = massMos.map(mo => {
        const lines = mo.bom || [];
        if (lines.length === 0) return 0;
        const ready = lines.filter(l => l.isReady).length;
        return (ready / lines.length) * 100;
      });
      kitCoveragePct = clampPct(perMo.reduce((a, b) => a + b, 0) / perMo.length);
    }

    // Production progress: sum completed / sum planned across mass MOs.
    let productionProgressPct = 0;
    if (massMos.length > 0) {
      const planned = massMos.reduce((s, m) => s + Number(m.master.plannedQty || 0), 0);
      const done = massMos.reduce((s, m) => s + Number(m.master.completedQty || 0), 0);
      productionProgressPct = planned > 0 ? clampPct((done / planned) * 100) : 0;
    }

    const scheduleStatus: 'NONE' | 'SCHEDULED' = massMos.some(m => m.master.status === 'SCHEDULED' || m.master.status === 'WIP')
      ? 'SCHEDULED'
      : 'NONE';

    const warnings: string[] = [];
    if (massMos.length > 0 && massMos.some(m => !m.bom || m.bom.length === 0)) warnings.push('BOM missing on one or more MOs.');
    if (massMos.length > 0 && kitCoveragePct < 100) warnings.push('Materials are not fully kitted.');
    if (massMos.length > 0 && sampleStatus !== 'APPROVED') warnings.push('Sample not approved.');

    return {
      orderStatus: order.master.status,
      sampleStatus,
      kitCoveragePct,
      productionProgressPct,
      scheduleStatus,
      warnings,
    };
  }

  async transitionOrderStatus(params: { orderId: string; traceToken: string; nextStatus: OrderStatus; reason: string; actor: string }): Promise<void> {
    const orderId = String(params.orderId || '').trim();
    const traceToken = String(params.traceToken || '').trim();
    if (!orderId) throw new Error('orderId is required.');
    if (!traceToken) throw new Error('traceToken is required.');

    const order = await this.loadOrder(orderId);
    if (!order) throw new Error('Order not found.');

    const prev = order.master.status;
    order.master.status = params.nextStatus;
    order.auditLogs.push(
      new OrderAuditLog(
        `AUD-${Date.now()}`,
        orderId,
        'STATE_TRANSITION',
        true,
        `Status: ${prev} -> ${params.nextStatus}. Reason=${params.reason}. Actor=${params.actor}`,
        new Date(),
      ),
    );
    await this.persistOrder(order);

    const vector = await this.getOrderVectorState({ orderId });
    await causalEngine.publishState({
      id: `ORDER-STATE-${Date.now()}`,
      eventType: 'OrderStateTransitioned@v1',
      domainId: 'SALES',
      traceToken,
      subjectId: orderId,
      idempotencyKey: `sales:order:state:${orderId}:${prev}:${params.nextStatus}`,
      decisionOutput: { orderId, prevStatus: prev, nextStatus: params.nextStatus, actor: params.actor, reason: params.reason, vector },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async approveSample(params: { orderId: string; traceToken: string; actor: string; note?: string }): Promise<void> {
    const orderId = String(params.orderId || '').trim();
    const traceToken = String(params.traceToken || '').trim();
    const actor = String(params.actor || 'ADMIN').trim();
    if (!orderId) throw new Error('orderId is required.');
    if (!traceToken) throw new Error('traceToken is required.');

    const order = await this.loadOrder(orderId);
    if (!order) throw new Error('Order not found.');

    const snap = safeJsonParse<any>(order.extension.strategySnapshot || '{}', {});
    snap.orderPrePlan = snap.orderPrePlan || {};
    snap.orderPrePlan.sample = snap.orderPrePlan.sample || {};
    snap.orderPrePlan.sample.status = 'APPROVED';
    snap.orderPrePlan.sample.approvedAt = new Date().toISOString();
    snap.orderPrePlan.sample.approvedBy = actor;
    snap.orderPrePlan.sample.approvalNote = String(params.note || '').trim();
    // OrderExtension fields are readonly: replace extension instance atomically.
    order.extension = new (order.extension as any).constructor(
      order.extension.orderId,
      order.extension.rawPayload,
      order.extension.buyerMessage,
      order.extension.shippingAddress,
      order.extension.customerPhone,
      order.extension.demandSnapshot,
      order.extension.logisticsCompany,
      order.extension.trackingNumber,
      safeJsonStringify(snap),
    );
    await this.persistOrder(order);

    const vector = await this.getOrderVectorState({ orderId });
    await causalEngine.publishState({
      id: `SAMPLE-APPROVE-${Date.now()}`,
      eventType: 'SampleApproved@v1',
      domainId: 'DESIGN',
      traceToken,
      subjectId: orderId,
      idempotencyKey: `design:sample:approve:${orderId}`,
      decisionOutput: { orderId, actor, note: params.note || '', vector },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async evaluateMaterialKitting(params: { orderId: string; traceToken: string; actor: string }): Promise<void> {
    const orderId = String(params.orderId || '').trim();
    const traceToken = String(params.traceToken || '').trim();
    if (!orderId) throw new Error('orderId is required.');
    if (!traceToken) throw new Error('traceToken is required.');

    const order = await this.loadOrder(orderId);
    if (!order) throw new Error('Order not found.');

    const invAll = isInventoryBackendEnabled() ? await inventoryService.getAllItems() : await inventoryRepo.findAll();
    const invBySku = new Map(invAll.map(i => [i.id, i]));
    const mos = (isProductionBackendEnabled() ? await productionService.listOrders() : await productionRepo.findAll())
      .filter(m => String(m.master.styleNo || '').trim() === orderId && m.master.orderType === 'MASS');

    for (const mo of mos) {
      if (!mo.bom || mo.bom.length === 0) continue;
      for (const b of mo.bom) {
        const inv = invBySku.get(b.skuId);
        const available = Number(inv?.totalAvailable) || 0;
        b.isReady = available >= Number(b.requiredQty || 0);
      }
      // eslint-disable-next-line no-await-in-loop
      if (isProductionBackendEnabled()) {
        await productionService.saveAggregate(mo);
      } else {
        await productionRepo.save(mo);
      }
    }

    const vector = await this.getOrderVectorState({ orderId });
    await causalEngine.publishState({
      id: `KIT-EVAL-${Date.now()}`,
      eventType: 'OrderMaterialKittingEvaluated@v1',
      domainId: 'INVENTORY',
      traceToken,
      subjectId: orderId,
      idempotencyKey: `inventory:kitting:evaluate:${orderId}`,
      decisionOutput: { orderId, actor: params.actor, vector },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async startMassProduction(params: { orderId: string; traceToken: string; actor: string; kitThresholdPct?: number }): Promise<void> {
    const orderId = String(params.orderId || '').trim();
    const traceToken = String(params.traceToken || '').trim();
    if (!orderId) throw new Error('orderId is required.');
    if (!traceToken) throw new Error('traceToken is required.');

    const threshold = Number(params.kitThresholdPct ?? 95);
    const vector = await this.getOrderVectorState({ orderId });

    const blockers: string[] = [];
    if (vector.sampleStatus !== 'APPROVED') blockers.push('SAMPLE_NOT_APPROVED');
    if (vector.kitCoveragePct < threshold) blockers.push(`KIT_BELOW_THRESHOLD(${vector.kitCoveragePct}%<${threshold}%)`);

    if (blockers.length > 0) {
      await causalEngine.publishState({
        id: `MASS-BLOCK-${Date.now()}`,
        eventType: 'MassProductionStartBlocked@v1',
        domainId: 'PRODUCTION',
        traceToken,
        subjectId: orderId,
        idempotencyKey: `production:mass:block:${orderId}:${blockers.join('|')}`,
        decisionOutput: { orderId, actor: params.actor, blockers, vector },
        confidence: 1.0,
        occurredOn: new Date(),
        status: 'COMMITTED',
      });
      throw new Error(`Mass production blocked: ${blockers.join(', ')}`);
    }

    await this.transitionOrderStatus({ orderId, traceToken, nextStatus: 'MASS_PRODUCTION', reason: 'Sample approved and materials kitted', actor: params.actor });

    await causalEngine.publishState({
      id: `MASS-START-${Date.now()}`,
      eventType: 'MassProductionStarted@v1',
      domainId: 'PRODUCTION',
      traceToken,
      subjectId: orderId,
      idempotencyKey: `production:mass:start:${orderId}`,
      decisionOutput: { orderId, actor: params.actor, vector: await this.getOrderVectorState({ orderId }) },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }
}

export const orderLifecycleService = new OrderLifecycleService();


        
