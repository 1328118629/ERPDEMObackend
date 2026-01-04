import { causalEngine } from '../core/CausalEngine';
import { financeService } from './FinanceService';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { productionRepo } from '../infrastructure/ProductionRepo';
import { InventoryMovement } from '../domains/inventory/domain';
import { wmsRepo } from '../infrastructure/WmsRepo';
import { StateLog } from '../types';

type RollbackResult = {
  reversedLedger: boolean;
  reversedInventory: boolean;
  reversedProduction: boolean;
  warnings: string[];
};

type RollbackInventoryResult = {
  changed: boolean;
  rollbackQty?: number;
  rollbackAmount?: number;
  referenceId?: string;
};

function movementRollbackAlreadyApplied(movements: InventoryMovement[], originalMovementId: string): boolean {
  return movements.some((m) => m.type === 'ADJUSTMENT' && typeof m.remark === 'string' && m.remark.includes(`ROLLBACK_OF:${originalMovementId}`));
}

class RollbackService {
  async rollbackByTriggerEvent(params: {
    triggerEventId: string;
    reason: string;
    actor: string;
    qty?: number;
    amount?: number;
    traceToken?: string;
    subjectId?: string;
    referenceId?: string;
    originalEventType?: string;
  }): Promise<RollbackResult> {
    const triggerEventId = String(params.triggerEventId || '').trim();
    const reason = String(params.reason || '').trim();
    const actor = String(params.actor || 'ADMIN');
    const qtyOverride = Number(params.qty);
    const amountOverride = Number(params.amount);
    if (!triggerEventId) throw new Error('triggerEventId is required.');
    if (!reason) throw new Error('reason is required.');

    const warnings: string[] = [];

    // 1) Always reverse finance first (red-storno).
    await financeService.rollbackByTriggerEvent({
      triggerEventId,
      reason,
      actor,
      amountOverride: Number.isFinite(amountOverride) && amountOverride > 0 ? amountOverride : undefined,
    });

    // 2) Try to locate the original causal event by ID.
    const history = causalEngine.getFullHistory();
    const original = history.find((h) => h.id === triggerEventId);

    const fallbackTraceToken = String(params.traceToken || '').trim();
    const fallbackSubjectId = String(params.subjectId || '').trim();
    const fallbackReferenceId = String(params.referenceId || '').trim();
    const fallbackOriginalEventType = String(params.originalEventType || '').trim();

    const traceToken = original?.traceToken || fallbackTraceToken || 'TRACE-UNKNOWN';
    const subjectId = original?.subjectId || fallbackSubjectId || 'UNKNOWN';
    const originalEventType = original?.eventType || fallbackOriginalEventType || 'UNKNOWN';
    const referenceId = original?.decisionOutput?.referenceId || fallbackReferenceId || '';

    const inventoryResult = original
      ? await this.rollbackInventorySide(
          original,
          actor,
          reason,
          warnings,
          Number.isFinite(qtyOverride) && qtyOverride > 0 ? qtyOverride : undefined,
          Number.isFinite(amountOverride) && amountOverride > 0 ? amountOverride : undefined,
        )
      : { changed: false, rollbackQty: Number.isFinite(qtyOverride) ? qtyOverride : undefined, rollbackAmount: Number.isFinite(amountOverride) ? amountOverride : undefined, referenceId };
    const productionChanged = original ? await this.rollbackProductionSide(original, actor, reason, warnings) : false;

    // Escalate to governance ticket if rollback is partial or risky.
    // We store the escalation trace in acceptanceSuite to avoid duplicate tickets.
    const shouldEscalate = warnings.length > 0 || inventoryResult.changed === false || productionChanged === false;
    if (shouldEscalate) {
      await financeService.ensureGovernanceTicketForTrigger({
        kind: 'ROLLBACK_ESCALATION',
        triggerEventId,
        traceToken: original.traceToken,
        actor,
        category: 'RISK_ALERT',
        severity: warnings.length > 0 ? 'HIGH' : 'MED',
        description: `Rollback requires review for ${original.eventType}. triggerEventId=${triggerEventId}. InventoryChanged=${inventoryResult.changed}. ProductionChanged=${productionChanged}. Warnings=${warnings.join(' | ') || 'none'}`,
      });
    }

    // Emit a governance pulse for audit (and UI reactivity) without triggering finance auto-posting.
    await causalEngine.publishState({
      id: `RBK-${Date.now()}`,
      eventType: 'RollbackApplied@v1',
      domainId: 'GOVERNANCE',
        traceToken,
        subjectId,
        causalParent: original?.id,
        decisionOutput: {
          triggerEventId,
          actor,
          reason,
        originalEventType,
        inventoryChanged: inventoryResult.changed,
        productionChanged,
        escalated: shouldEscalate,
        rollbackQty: inventoryResult.rollbackQty,
        rollbackAmount: inventoryResult.rollbackAmount,
        referenceId: inventoryResult.referenceId || referenceId,
        warnings,
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });

    return { reversedLedger: true, reversedInventory: inventoryResult.changed, reversedProduction: productionChanged, warnings };
  }

  private async rollbackInventorySide(
    original: StateLog,
    actor: string,
    reason: string,
    warnings: string[],
    qtyOverride?: number,
    amountOverride?: number,
  ): Promise<RollbackInventoryResult> {
    // We mutate inventory aggregates directly and record an ADJUSTMENT movement to preserve traceability.
    // We intentionally do NOT publish PhysicalStockAdjusted@v1 to avoid re-triggering auto-posting.
    const invAggs = await inventoryRepo.findAll();

    if (original.eventType === 'ShipmentDelivered@v1') {
      const soId = original.subjectId;
      let changed = false;
      for (const agg of invAggs) {
        const outbounds = agg.movements.filter((m) => m.type === 'OUTBOUND_SO' && m.referenceId === soId);
        for (const m of outbounds) {
          if (movementRollbackAlreadyApplied(agg.movements, m.id)) continue;
          // Reverse outbound: add stock back.
          if (agg.stocks.length > 0) agg.stocks[0].quantityOnHand += Math.abs(Number(m.quantity) || 0);
          const value = Math.abs(Number(m.totalValueChange) || 0);
          agg.master.totalValue += value;
          agg.master.updatedAt = new Date();
          const lotId = String((m as any).lotId || '').trim();
          if (lotId) {
            try {
              // eslint-disable-next-line no-await-in-loop
              await wmsRepo.adjustLotQty({ lotId, qtyDelta: Math.abs(Number(m.quantity) || 0) });
            } catch (e: any) {
              warnings.push(`Failed to rollback lot qty for lotId=${lotId}: ${e?.message || 'Unknown error'}`);
            }
          }
          agg.movements.push(
            new InventoryMovement(
              `RBK-${Date.now()}`,
              agg.id,
              'ADJUSTMENT',
              Math.abs(Number(m.quantity) || 0),
              Number(m.unitCostSnapshot) || 0,
              value,
              soId,
              new Date(),
              actor,
              `Rollback outbound shipment. ROLLBACK_OF:${m.id}. Reason: ${reason}`,
            ),
          );
          changed = true;
        }
        if (changed) await inventoryRepo.save(agg);
      }
      return { changed };
    }

    if (original.eventType === 'PhysicalStockAdjusted@v1') {
      const skuId = String(original.subjectId || '');
      const qtyChange = Number(original.decisionOutput?.qtyChange) || 0;
      const currentValue = Number(original.decisionOutput?.currentValue) || 0;
      const referenceId = String(original.decisionOutput?.referenceId || '');

      const agg = await inventoryRepo.findById(skuId);
      if (!agg) {
        warnings.push(`Inventory SKU not found for rollback: ${skuId}`);
        return { changed: false };
      }

      // Only rollback Putaway/Issue/Outbound/Inbound style pulses; ignore manual adjustments to avoid loops.
      const originalReason = String(original.decisionOutput?.reason || '');
      if (originalReason.startsWith('ManualAdjustment:')) {
        warnings.push('Skipping rollback of manual adjustment pulse to avoid feedback loops.');
        return { changed: false };
      }

      const sign = qtyChange >= 0 ? 1 : -1;
      const absQtyChange = Math.abs(qtyChange);
      let reverseQty = absQtyChange;
      if (Number.isFinite(qtyOverride) && qtyOverride! > 0) {
        reverseQty = Math.min(absQtyChange, Math.abs(qtyOverride!));
      }
      let reverseAmount = Math.abs(currentValue);
      if (Number.isFinite(amountOverride) && amountOverride! > 0) {
        reverseAmount = Math.min(Math.abs(currentValue), Math.abs(amountOverride!));
      } else if (absQtyChange > 0) {
        reverseAmount = Math.abs(currentValue) * (reverseQty / absQtyChange);
      }
      const inverseQty = -sign * reverseQty;
      if (agg.stocks.length === 0) throw new Error(`No stock found for SKU: ${skuId}`);
      const nextOnHand = agg.stocks[0].quantityOnHand + inverseQty;
      if (nextOnHand < 0) {
        warnings.push(`Rollback would make on-hand negative for ${skuId}. Skipped.`);
        return { changed: false };
      }

      agg.stocks[0].quantityOnHand = nextOnHand;
      agg.master.totalValue += -reverseAmount;
      agg.master.updatedAt = new Date();

      const unitCost = reverseQty !== 0 ? Math.abs(reverseAmount / reverseQty) : Number(agg.master.movingAverageCost) || 0;
      agg.movements.push(
        new InventoryMovement(
          `RBK-${Date.now()}`,
          skuId,
          'ADJUSTMENT',
          inverseQty,
          unitCost,
          -reverseAmount,
          String(original.decisionOutput?.referenceId || 'ROLLBACK'),
          new Date(),
          actor,
          `Rollback inventory pulse ${original.id}. Reason: ${reason}`,
        ),
      );
      await inventoryRepo.save(agg);

      const lotId = String(original.decisionOutput?.lotId || '').trim();
      if (lotId) {
        try {
          await wmsRepo.adjustLotQty({ lotId, qtyDelta: inverseQty });
        } catch (e: any) {
          warnings.push(`Failed to rollback lot qty for lotId=${lotId}: ${e?.message || 'Unknown error'}`);
        }
      }
      return { changed: true, rollbackQty: reverseQty, rollbackAmount: reverseAmount, referenceId };
    }

    if (original.eventType === 'MaterialsIssuedToMo@v1') {
      const moId = original.subjectId;
      let changed = false;
      for (const agg of invAggs) {
        const issues = agg.movements.filter((m) => m.type === 'PRODUCTION_ISSUE' && m.referenceId === moId);
        for (const m of issues) {
          if (movementRollbackAlreadyApplied(agg.movements, m.id)) continue;
          if (agg.stocks.length > 0) agg.stocks[0].quantityOnHand += Math.abs(Number(m.quantity) || 0);
          const value = Math.abs(Number(m.totalValueChange) || 0);
          agg.master.totalValue += value;
          agg.master.updatedAt = new Date();

          const lotId = String((m as any).lotId || '').trim();
          if (lotId) {
            try {
              // eslint-disable-next-line no-await-in-loop
              await wmsRepo.adjustLotQty({ lotId, qtyDelta: Math.abs(Number(m.quantity) || 0) });
            } catch (e: any) {
              warnings.push(`Failed to rollback lot qty for lotId=${lotId}: ${e?.message || 'Unknown error'}`);
            }
          }

          agg.movements.push(
            new InventoryMovement(
              `RBK-${Date.now()}`,
              agg.id,
              'ADJUSTMENT',
              Math.abs(Number(m.quantity) || 0),
              Number(m.unitCostSnapshot) || 0,
              value,
              moId,
              new Date(),
              actor,
              `Rollback production issue. ROLLBACK_OF:${m.id}. Reason: ${reason}`,
            ),
          );
          changed = true;
        }
        if (changed) await inventoryRepo.save(agg);
      }
      return { changed };
    }

    return { changed: false };
  }

  private async rollbackProductionSide(original: StateLog, actor: string, reason: string, warnings: string[]): Promise<boolean> {
    if (original.eventType === 'MaterialsIssuedToMo@v1') {
      const moId = original.subjectId;
      const issuedValue = Number(original.decisionOutput?.issuedValue) || 0;
      const mo = await productionRepo.findById(moId);
      if (!mo) {
        warnings.push(`MO not found for rollback: ${moId}`);
        return false;
      }
      mo.finance.accumulatedMaterialCost = Math.max(0, Number(mo.finance.accumulatedMaterialCost) - issuedValue);
      mo.finance.lastAssetUpdate = new Date();
      await productionRepo.save(mo);
      return true;
    }

    if (original.eventType === 'ProcessCompleted@v1') {
      const moId = original.subjectId;
      const qty = Math.max(0, Math.floor(Number(original.decisionOutput?.qty) || 0));
      const laborCost = Number(original.decisionOutput?.laborCost) || 0;
      const overheadCost = Number(original.decisionOutput?.overheadCost) || 0;
      const mo = await productionRepo.findById(moId);
      if (!mo) {
        warnings.push(`MO not found for rollback: ${moId}`);
        return false;
      }

      mo.master.completedQty = Math.max(0, Number(mo.master.completedQty) - qty);
      mo.master.status = mo.master.completedQty >= mo.master.plannedQty ? 'COMPLETED' : (mo.master.completedQty > 0 ? 'WIP' : 'READY');
      mo.finance.accumulatedLaborCost = Math.max(0, Number(mo.finance.accumulatedLaborCost) - laborCost);
      mo.finance.overheadAllocated = Math.max(0, Number(mo.finance.overheadAllocated) - overheadCost);
      mo.finance.lastAssetUpdate = new Date();
      await productionRepo.save(mo);
      return true;
    }

    // No-op for other event types for now.
    void actor;
    void reason;
    return false;
  }
}

export const rollbackService = new RollbackService();
