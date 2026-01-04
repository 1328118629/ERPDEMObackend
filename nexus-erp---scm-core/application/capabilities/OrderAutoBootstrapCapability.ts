import { ICapability, StateLog } from '../../types';
import { orderPrePlanService } from '../OrderPrePlanService';
import { salesRepo } from '../../infrastructure/SalesRepo';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';
import { causalEngine } from '../../core/CausalEngine';

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86400000);
}

/**
 * OrderAutoBootstrapCapability
 * Trigger: OrderSubmitted (Sales)
 *
 * Goal:
 * - Auto-generate cross-department artifacts for a new order (Production/Procurement/Planning snapshot)
 * - Generate a Finance plan pulse (non-posting, informational) so Finance tab has immediate content
 *
 * Note: This does NOT hard-block the order; it only generates demands/plan snapshots.
 */
export class OrderAutoBootstrapCapability implements ICapability<StateLog, void> {
  public readonly id = 'CAP-ORDER-AUTO-BOOTSTRAP';

  async execute(log: StateLog): Promise<void> {
    if (log.eventType !== 'OrderSubmitted') return;

    const orderId = String(log.subjectId || '').trim();
    if (!orderId) return;

    // Idempotency: if a pre-plan already exists in the order snapshot, do not rebuild.
    const order = await salesRepo.findById(orderId);
    if (!order) return;
    try {
      const snap = JSON.parse(String(order.extension?.strategySnapshot || '{}'));
      if (snap?.orderPrePlan?.planId) return;
    } catch {
      // ignore
    }

    const items = Array.isArray(log.decisionOutput?.items) ? log.decisionOutput.items : [];
    const plannedScaleQty = Math.max(
      1,
      items.reduce((s: number, it: any) => s + Math.max(1, Math.floor(Number(it?.qty || 1))), 0),
    );
    const dueDate = addDays(new Date(), 14);

    // 1) Generate cross-department plan snapshot (Production MOs + Procurement suggestions).
    try {
      await orderPrePlanService.runPrePlan({
        orderId,
        plannedScaleQty,
        dueDateIso: dueDate.toISOString(),
        traceTokenOverride: log.traceToken,
      });
    } catch (e) {
      // Never break the app on auto bootstrap; record a pulse so it is traceable.
      await causalEngine.publishState({
        id: `ORDER-AUTO-BOOTSTRAP-FAIL-${Date.now()}`,
        eventType: 'OrderAutoBootstrapFailed@v1',
        domainId: 'COORDINATION',
        traceToken: log.traceToken,
        subjectId: orderId,
        causalParent: log.id,
        decisionOutput: {
          orderId,
          reason: e instanceof Error ? e.message : String(e),
        },
        confidence: 1.0,
        occurredOn: new Date(),
        status: 'COMMITTED',
      });
    }

    // 2) Finance plan (informational): expected revenue/cogs estimate.
    try {
      const inv = await inventoryRepo.findAll();
      const bySku = new Map(inv.map(i => [i.id, i]));

      const expectedRevenue = Number(order.master.totalAmount) || 0;
      let expectedCogsEstimate = 0;
      for (const it of order.items) {
        const qty = Math.max(1, Math.floor(Number(it.quantity || 1)));
        const sku = bySku.get(it.skuId);
        const unitCost = Number(sku?.master?.movingAverageCost) || Number(sku?.master?.standardCost) || 0;
        if (unitCost > 0) expectedCogsEstimate += qty * unitCost;
      }

      await causalEngine.publishState({
        id: `FIN-PLAN-${Date.now()}`,
        eventType: 'OrderFinancialPlanGenerated@v1',
        domainId: 'FINANCE',
        traceToken: log.traceToken,
        subjectId: orderId,
        causalParent: log.id,
        idempotencyKey: `finance:order:plan:${orderId}`,
        decisionOutput: {
          orderId,
          currency: String(order.master.currency || 'CNY'),
          expectedRevenue,
          expectedCogsEstimate,
          expectedGrossMargin: expectedRevenue - expectedCogsEstimate,
          note: 'Auto-generated plan. Real postings will appear after shipment/payment events.',
        },
        confidence: 0.75,
        occurredOn: new Date(),
        status: 'COMMITTED',
      });
    } catch {
      // ignore
    }
  }
}

export const orderAutoBootstrapCap = new OrderAutoBootstrapCapability();





























