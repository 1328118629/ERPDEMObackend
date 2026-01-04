import { causalEngine } from '../../../core/CausalEngine';
import { productionRepo } from '../../../infrastructure/ProductionRepo';
import { governanceNoteService } from '../../GovernanceNoteService';
import { financeService } from '../../FinanceService';
import { getFreezeWindowPolicy } from '../../governance/ThresholdPolicy';
import { outcomeLearningLog } from '../learning/OutcomeLearningLog';
import { DisturbanceEvent, FinalDecision, OutcomeMetrics, PatchApplyResult, SchedulePatch } from '../types';

function hoursBetween(a: Date, b: Date): number {
  return Math.abs((b.getTime() - a.getTime()) / 3600000);
}

type ExecutorSnapshot = {
  existingByMoId: Map<string, { scheduleStart?: Date; scheduleEnd?: Date; traceToken?: string }>;
};

function hasMoIssuedOrStarted(history: any[], moId: string): boolean {
  const mid = String(moId || '').trim();
  if (!mid) return false;
  for (let i = history.length - 1; i >= 0; i--) {
    const h: any = history[i];
    if (String(h.subjectId) !== mid) continue;
    const et = String(h.eventType || '');
    if (et === 'MaterialsIssuedToMo@v1') return true;
    if (et === 'ProcessCompleted@v1') return true;
    if (et === 'FinishedGoodsPutawayConfirmed@v1') return true;
  }
  return false;
}

function isMoFrozen(params: { status: string; assignedWorkerId?: string | null; assignedMachineId?: string | null; assignedLineId?: string | null; assignedWorkCenterId?: string | null; history: any[]; moId: string }): boolean {
  const status = String(params.status || '').toUpperCase();
  const hasAssignments = Boolean(
    String(params.assignedWorkerId || '').trim() ||
    String(params.assignedMachineId || '').trim() ||
    String(params.assignedLineId || '').trim() ||
    String(params.assignedWorkCenterId || '').trim()
  );
  const started = status === 'WIP' || status === 'PAUSED' || status === 'COMPLETED';
  const issuedOrStarted = hasMoIssuedOrStarted(params.history, params.moId);
  return Boolean(hasAssignments || started || issuedOrStarted);
}

function didActionChange(params: { prev?: { scheduleStart?: Date; scheduleEnd?: Date }; currentMachineId?: string | null; currentLineId?: string | null; nextStartIso: string; nextEndIso: string; nextMachineId: string; nextLineId: string }): boolean {
  const exStart = params.prev?.scheduleStart ? params.prev.scheduleStart.toISOString().slice(0, 10) : '';
  const exEnd = params.prev?.scheduleEnd ? params.prev.scheduleEnd.toISOString().slice(0, 10) : '';
  const sStart = String(params.nextStartIso || '').slice(0, 10);
  const sEnd = String(params.nextEndIso || '').slice(0, 10);
  const exMachine = String(params.currentMachineId || '').trim();
  const exLine = String(params.currentLineId || '').trim();
  const sMachine = String(params.nextMachineId || '').trim();
  const sLine = String(params.nextLineId || '').trim();
  return Boolean(exStart !== sStart || exEnd !== sEnd || exMachine !== sMachine || exLine !== sLine);
}

/**
 * Execution + Governance:
 * - If gate says ALLOW: apply patch => write facts + emit pulses
 * - If requires arbitration / advise-only: do not apply; write governance note + emit pulse
 */
export class ProductionScheduleExecutor {
  async apply(params: { finalDecision: FinalDecision; patch: SchedulePatch; snapshot: ExecutorSnapshot; disturbances: DisturbanceEvent[] }): Promise<PatchApplyResult> {
    const { finalDecision, patch } = params;
    const freeze = getFreezeWindowPolicy();
    const enforceFreeze = freeze.enforce && freeze.forbidAutoPatch;
    const history = causalEngine.getFullHistory();

    if (finalDecision.gate.mode !== 'ALLOW') {
      const message = finalDecision.gate.requiresArbitration
        ? `Arbitration required: ${finalDecision.gate.reason.summary}`
        : `Blocked by gate (${finalDecision.gate.mode}): ${finalDecision.gate.reason.summary}`;

      await governanceNoteService.addDebugNote({
        triggerEventId: finalDecision.gate.decisionId,
        subjectId: 'APS',
        traceToken: finalDecision.traceToken,
        note: `APS governance decision\n\nmode=${finalDecision.gate.mode}\nrequiresArbitration=${String(finalDecision.gate.requiresArbitration)}\n\nreason=${finalDecision.gate.reason.summary}`,
      });

      await causalEngine.publishState({
        id: `APS-ARBITRATION-${Date.now()}`,
        eventType: 'ArbitrationRequired@v1',
        domainId: 'GOVERNANCE',
        traceToken: finalDecision.traceToken,
        subjectId: 'APS',
        decisionOutput: {
          decisionId: finalDecision.decisionId,
          gate: finalDecision.gate,
          patchId: patch.patchId,
        },
        confidence: 1.0,
        occurredOn: new Date(),
        status: 'COMMITTED',
      });

      const outcome: OutcomeMetrics = {
        jobsTouched: finalDecision.suggestions.length,
        maxTimeShiftHours: 0,
        arbitrationTriggered: Boolean(finalDecision.gate.requiresArbitration),
      };
      outcomeLearningLog.append({
        recordedAtIso: new Date().toISOString(),
        disturbanceIds: (params.disturbances || []).map((d) => d.id),
        decisionId: finalDecision.decisionId,
        traceToken: finalDecision.traceToken,
        gate: finalDecision.gate,
        patch,
        outcome,
      });

      return {
        patchId: patch.patchId,
        decisionId: finalDecision.decisionId,
        traceToken: finalDecision.traceToken,
        status: finalDecision.gate.requiresArbitration ? 'ARBITRATION_REQUIRED' : 'BLOCKED',
        appliedActionCount: 0,
        message,
      };
    }

    let appliedCount = 0;
    let maxShiftHours = 0;
    const blockedByFreeze: Array<{ moId: string; reason: string }> = [];

    for (const action of patch.actions) {
      if (action.type !== 'AssignResource') continue;
      const moId = String(action.subjectId || '').trim();
      if (!moId) continue;

      // eslint-disable-next-line no-await-in-loop
      const agg = await productionRepo.findById(moId);
      if (!agg) continue;
      if (String(agg.master.status || '').toUpperCase() === 'COMPLETED') continue;

      const prev = params.snapshot.existingByMoId.get(moId);
      const nextStartIso = String(action.payload.scheduleStartIso || '').trim();
      const nextEndIso = String(action.payload.scheduleEndIso || '').trim();
      const nextMachineId = String(action.payload.assignedMachineId || '').trim();
      const nextLineId = String(action.payload.assignedLineId || '').trim();

      if (enforceFreeze) {
        const frozen = isMoFrozen({
          status: String(agg.master.status || ''),
          assignedWorkerId: (agg as any).assignedWorkerId,
          assignedMachineId: (agg as any).assignedMachineId,
          assignedLineId: (agg as any).assignedLineId,
          assignedWorkCenterId: (agg as any).assignedWorkCenterId,
          history,
          moId,
        });
        const changed = didActionChange({
          prev,
          currentMachineId: (agg as any).assignedMachineId,
          currentLineId: (agg as any).assignedLineId,
          nextStartIso,
          nextEndIso,
          nextMachineId,
          nextLineId,
        });
        if (frozen && changed) {
          blockedByFreeze.push({ moId, reason: 'FREEZE_WINDOW_IN_FLIGHT' });
          // Do not apply this action; require arbitration.
          continue;
        }
      }

      if (prev?.scheduleStart && nextStartIso) {
        maxShiftHours = Math.max(maxShiftHours, hoursBetween(prev.scheduleStart, new Date(nextStartIso)));
      }

      agg.assignedMachineId = String(action.payload.assignedMachineId || '').trim() || agg.assignedMachineId;
      agg.assignedLineId = String(action.payload.assignedLineId || '').trim() || agg.assignedLineId;
      if (nextStartIso) agg.master.scheduleStart = new Date(nextStartIso);
      if (nextEndIso) agg.master.scheduleEnd = new Date(nextEndIso);
      if (agg.master.status === 'CREATED') agg.master.status = 'SCHEDULED';

      // eslint-disable-next-line no-await-in-loop
      await productionRepo.save(agg);
      appliedCount++;

      // eslint-disable-next-line no-await-in-loop
      await causalEngine.publishState({
        id: `APS-COMMIT-${Date.now()}-${moId}`,
        eventType: 'ProductionScheduled@v1',
        domainId: 'PRODUCTION',
        traceToken: finalDecision.traceToken,
        subjectId: moId,
        decisionOutput: {
          moId,
          machineId: agg.assignedMachineId,
          lineId: agg.assignedLineId,
          startDate: agg.master.scheduleStart?.toISOString?.(),
          endDate: agg.master.scheduleEnd?.toISOString?.(),
          decisionId: finalDecision.decisionId,
          patchId: patch.patchId,
        },
        confidence: 1.0,
        occurredOn: new Date(),
        status: 'COMMITTED',
      });

      const orderId = String(agg.master.styleNo || '').trim();
      if (orderId) {
        // eslint-disable-next-line no-await-in-loop
        await causalEngine.publishState({
          id: `ORDER-SCHED-${Date.now()}-${moId}`,
          eventType: 'OrderProductionScheduled@v1',
          domainId: 'PLANNING',
          traceToken: finalDecision.traceToken,
          subjectId: orderId,
          idempotencyKey: `planning:order:schedule:${orderId}:${moId}:${String(agg.master.scheduleStart?.toISOString?.() || '')}:${String(agg.master.scheduleEnd?.toISOString?.() || '')}`,
          decisionOutput: {
            orderId,
            moId,
            machineId: agg.assignedMachineId,
            lineId: agg.assignedLineId,
            startDate: agg.master.scheduleStart?.toISOString?.(),
            endDate: agg.master.scheduleEnd?.toISOString?.(),
            decisionId: finalDecision.decisionId,
            patchId: patch.patchId,
          },
          confidence: 1.0,
          occurredOn: new Date(),
          status: 'COMMITTED',
        });
      }
    }

    if (enforceFreeze && blockedByFreeze.length > 0) {
      const triggerEventId = `APS-EXEC-FREEZE-${Date.now()}`;
      await causalEngine.publishState({
        id: triggerEventId,
        eventType: 'ApsPatchSkippedByFreeze@v1',
        domainId: 'PLANNING',
        traceToken: finalDecision.traceToken,
        subjectId: 'APS',
        idempotencyKey: `aps:executor:freeze_skipped:${blockedByFreeze.map((x) => x.moId).sort().join('|')}`,
        decisionOutput: {
          patchId: patch.patchId,
          decisionId: finalDecision.decisionId,
          skipped: blockedByFreeze.slice(0, 50),
          appliedActionCount: appliedCount,
          policy: freeze,
        },
        confidence: 1.0,
        occurredOn: new Date(),
        status: 'COMMITTED',
      });

      await financeService.ensureGovernanceTicketForTrigger({
        kind: 'MANUAL_REVIEW_ESCALATION',
        triggerEventId,
        traceToken: finalDecision.traceToken,
        actor: 'SYSTEM',
        domainId: 'PLANNING',
        category: 'RISK_ALERT',
        severity: 'HIGH',
        description: `[FreezeWindow] APS executor skipped ${blockedByFreeze.length} schedule actions for in-flight MOs: ${blockedByFreeze
          .map((x) => x.moId)
          .slice(0, 12)
          .join(', ')}`,
      });
      await financeService.markTicketInvestigatingByTrigger({ triggerEventId, actor: 'SYSTEM' });
    }

    const outcome: OutcomeMetrics = {
      jobsTouched: finalDecision.suggestions.length,
      maxTimeShiftHours: maxShiftHours,
      arbitrationTriggered: enforceFreeze && blockedByFreeze.length > 0 ? true : false,
    };
    outcomeLearningLog.append({
      recordedAtIso: new Date().toISOString(),
      disturbanceIds: (params.disturbances || []).map((d) => d.id),
      decisionId: finalDecision.decisionId,
      traceToken: finalDecision.traceToken,
      gate: finalDecision.gate,
      patch,
      outcome,
    });

    return {
      patchId: patch.patchId,
      decisionId: finalDecision.decisionId,
      traceToken: finalDecision.traceToken,
      status: 'APPLIED',
      appliedActionCount: appliedCount,
      message:
        enforceFreeze && blockedByFreeze.length > 0
          ? `Applied ${appliedCount} schedule actions; skipped ${blockedByFreeze.length} by Freeze Window`
          : `Applied ${appliedCount} schedule actions`,
    };
  }
}

export const productionScheduleExecutor = new ProductionScheduleExecutor();


