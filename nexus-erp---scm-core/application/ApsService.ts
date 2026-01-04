import { causalEngine } from '../core/CausalEngine';
import { productionRepo } from '../infrastructure/ProductionRepo';
import { ProductionAggregate, WorkStationMachine } from '../domains/production/domain';
import { iamService } from './IamService';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { productionDisturbanceNormalizer } from './agenticKernel/production/ProductionDisturbanceNormalizer';
import { apsCandidateDecisionFactory } from './agenticKernel/production/ApsCandidateDecisionFactory';
import { productionScheduleGatingEngine } from './agenticKernel/production/ProductionScheduleGatingEngine';
import { decisionComposer } from './agenticKernel/production/DecisionComposer';
import { schedulePatchGenerator } from './agenticKernel/production/SchedulePatchGenerator';
import { productionScheduleExecutor } from './agenticKernel/production/ProductionScheduleExecutor';
import { PatchApplyResult, ScheduleSuggestion } from './agenticKernel/types';
import { getFreezeWindowPolicy } from './governance/ThresholdPolicy';
import { financeService } from './FinanceService';

export interface ApsScheduleSuggestion {
  moId: string;
  skuId: string;
  plannedQty: number;
  dueDate: string;
  assignedMachineId: string;
  assignedLineId: string;
  startDate: string;
  endDate: string;
  durationDays: number;
  capacityPerDay: number;
}

export interface ApsRunResult {
  runId: string;
  traceToken: string;
  createdAt: string;
  suggestions: ApsScheduleSuggestion[];
  decisionId?: string;
  gateMode?: 'ALLOW' | 'ADVISE_ONLY' | 'BLOCK';
  gateReason?: string;
  noBomMoIds?: string[];
}

function mintApsRunId(): string {
  return `APS-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
}

function toDateOnly(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86400000);
}

function daysBetween(start: Date, end: Date): number {
  return Math.max(0, Math.ceil((end.getTime() - start.getTime()) / 86400000));
}

function buildExistingByMoId(mos: ProductionAggregate[]): Map<
  string,
  { scheduleStart?: Date; scheduleEnd?: Date; status?: string; assignedMachineId?: string | null; assignedLineId?: string | null }
> {
  const map = new Map<
    string,
    { scheduleStart?: Date; scheduleEnd?: Date; status?: string; assignedMachineId?: string | null; assignedLineId?: string | null }
  >();
  for (const mo of mos) {
    map.set(mo.id, {
      scheduleStart: mo.master.scheduleStart ? new Date(mo.master.scheduleStart) : undefined,
      scheduleEnd: mo.master.scheduleEnd ? new Date(mo.master.scheduleEnd) : undefined,
      status: mo.master.status,
      assignedMachineId: (mo as any).assignedMachineId ?? null,
      assignedLineId: (mo as any).assignedLineId ?? null,
    });
  }
  return map;
}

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

function isMoFrozen(params: { mo: ProductionAggregate; history: any[] }): boolean {
  const status = String(params.mo.master.status || '').toUpperCase();
  const assignedWorkerId = String((params.mo as any).assignedWorkerId || '').trim();
  const assignedMachineId = String((params.mo as any).assignedMachineId || '').trim();
  const assignedLineId = String((params.mo as any).assignedLineId || '').trim();
  const assignedWorkCenterId = String((params.mo as any).assignedWorkCenterId || '').trim();
  const hasAssignments = Boolean(assignedWorkerId || assignedMachineId || assignedLineId || assignedWorkCenterId);
  const started = status === 'WIP' || status === 'PAUSED' || status === 'COMPLETED';
  const issuedOrStarted = hasMoIssuedOrStarted(params.history, params.mo.id);
  return Boolean(hasAssignments || started || issuedOrStarted);
}

function didScheduleChange(params: {
  existing?: { scheduleStart?: Date; scheduleEnd?: Date; assignedMachineId?: string | null; assignedLineId?: string | null };
  suggestion: ApsScheduleSuggestion;
}): boolean {
  const ex = params.existing;
  const s = params.suggestion;
  const exStart = ex?.scheduleStart ? ex.scheduleStart.toISOString().slice(0, 10) : '';
  const exEnd = ex?.scheduleEnd ? ex.scheduleEnd.toISOString().slice(0, 10) : '';
  const sStart = String(s.startDate || '').slice(0, 10);
  const sEnd = String(s.endDate || '').slice(0, 10);
  const exMachine = String(ex?.assignedMachineId || '').trim();
  const exLine = String(ex?.assignedLineId || '').trim();
  const sMachine = String(s.assignedMachineId || '').trim();
  const sLine = String(s.assignedLineId || '').trim();
  return Boolean(exStart !== sStart || exEnd !== sEnd || exMachine !== sMachine || exLine !== sLine);
}

function toLegacySuggestion(params: { moById: Map<string, ProductionAggregate>; s: ScheduleSuggestion }): ApsScheduleSuggestion | null {
  const mo = params.moById.get(params.s.moId);
  if (!mo) return null;
  return {
    moId: params.s.moId,
    skuId: mo.master.skuId,
    plannedQty: mo.master.plannedQty,
    dueDate: mo.master.dueDate.toISOString(),
    assignedMachineId: params.s.assignedMachineId,
    assignedLineId: params.s.assignedLineId,
    startDate: params.s.startDateIso,
    endDate: params.s.endDateIso,
    durationDays: params.s.durationDays,
    capacityPerDay: params.s.capacityPerDay,
  };
}

/**
 * APS service (capacity-aware, deterministic):
 * - Suggests schedules for open MOs using real machine capacities
 * - Commit writes back to ProductionAggregate master schedule fields + emits pulses
 */
export class ApsService {
  async runAps(): Promise<ApsRunResult> {
    const runId = mintApsRunId();
    const traceToken = `TRC-APS-${runId}`;

    const [orders, machines, lines] = await Promise.all([
      productionRepo.findAll(),
      productionRepo.findMachines(),
      productionRepo.findLines(),
    ]);

    const invAll = await inventoryRepo.findAll();
    const openOrders = orders.filter((o) => String(o.master.status || '').toUpperCase() !== 'COMPLETED');
    const existingByMoId = buildExistingByMoId(openOrders);
    const moById = new Map(openOrders.map((o) => [o.id, o]));

    const disturbances = productionDisturbanceNormalizer.normalize({ mos: openOrders, inventory: invAll, horizonDays: 7 });
    const noBomMoIds = Array.from(
      new Set(
        (disturbances || [])
          .filter((d) => d.type === 'NoBom')
          .map((d) => String(d.scopeKey || '').replace('MO:', '').trim())
          .filter(Boolean)
      )
    );
    const rawDecision = apsCandidateDecisionFactory.create({
      snapshot: { mos: openOrders, machines, lineIds: lines.map((l) => l.id) },
      disturbances,
      traceToken,
      triggerEventId: `APS-RUN-${runId}`,
    });
    const gate = productionScheduleGatingEngine.gate({ rawDecision, snapshot: { existingByMoId }, disturbances });
    const finalDecision = decisionComposer.compose({ rawDecision, gate, snapshot: { existingByMoId } });

    const suggestions: ApsScheduleSuggestion[] = finalDecision.suggestions
      .map((s) => toLegacySuggestion({ moById, s }))
      .filter((x): x is ApsScheduleSuggestion => Boolean(x));

    await causalEngine.publishState({
      id: `APS-RUN-${Date.now()}`,
      eventType: 'ApsRunCompleted@v1',
      domainId: 'PLANNING',
      traceToken,
      subjectId: runId,
      decisionOutput: {
        runId,
        decisionId: finalDecision.decisionId,
        gateMode: finalDecision.gate.mode,
        gateReason: finalDecision.gate.reason.summary,
        suggestionCount: suggestions.length,
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });

    return {
      runId,
      traceToken,
      createdAt: new Date().toISOString(),
      suggestions,
      decisionId: finalDecision.decisionId,
      gateMode: finalDecision.gate.mode,
      gateReason: finalDecision.gate.reason.summary,
      noBomMoIds,
    };
  }

  async commitSchedule(params: { traceToken: string; suggestions: ApsScheduleSuggestion[] }): Promise<PatchApplyResult> {
    const traceToken = String(params.traceToken || '').trim();
    if (!traceToken) throw new Error('traceToken is required.');

    await iamService.assertPermission({ permission: 'PRODUCTION_SCHEDULE', traceToken, subjectId: 'APS', decisionOutput: { count: params.suggestions.length } });

    const [orders, invAll] = await Promise.all([productionRepo.findAll(), inventoryRepo.findAll()]);
    const openOrders = orders.filter((o) => String(o.master.status || '').toUpperCase() !== 'COMPLETED');
    const existingByMoId = buildExistingByMoId(openOrders);
    const history = causalEngine.getFullHistory();

    const freeze = getFreezeWindowPolicy();
    const enforceFreeze = freeze.enforce && freeze.forbidAutoPatch;

    // Freeze window enforcement: do not apply scheduling patches to in-flight MOs.
    const incoming = Array.isArray(params.suggestions) ? params.suggestions : [];
    const blocked: Array<{ moId: string; reason: string }> = [];
    const allowed = enforceFreeze
      ? incoming.filter((s) => {
          const mo = openOrders.find((o) => o.id === s.moId);
          if (!mo) return false;
          const frozen = isMoFrozen({ mo, history });
          const changed = didScheduleChange({ existing: existingByMoId.get(s.moId), suggestion: s });
          if (frozen && changed) {
            blocked.push({ moId: s.moId, reason: 'FREEZE_WINDOW_IN_FLIGHT' });
            return false;
          }
          return true;
        })
      : incoming;

    if (enforceFreeze && blocked.length > 0) {
      const triggerEventId = `APS-FREEZE-${Date.now()}`;
      await causalEngine.publishState({
        id: triggerEventId,
        eventType: 'ApsCommitBlockedByFreeze@v1',
        domainId: 'PLANNING',
        traceToken,
        subjectId: 'APS',
        idempotencyKey: `aps:commit:freeze_blocked:${blocked.map((x) => x.moId).sort().join('|')}`,
        decisionOutput: {
          blocked: blocked.slice(0, 50),
          allowedCount: allowed.length,
          totalIncoming: incoming.length,
          policy: freeze,
        },
        confidence: 1.0,
        occurredOn: new Date(),
        status: 'COMMITTED',
      });

      await financeService.ensureGovernanceTicketForTrigger({
        kind: 'MANUAL_REVIEW_ESCALATION',
        triggerEventId,
        traceToken,
        actor: 'SYSTEM',
        domainId: 'PLANNING',
        category: 'RISK_ALERT',
        severity: 'HIGH',
        description: `[FreezeWindow] APS commit blocked ${blocked.length}/${incoming.length} MOs (in-flight). Manual arbitration required for changes: ${blocked
          .map((x) => x.moId)
          .slice(0, 12)
          .join(', ')}`,
      });
      await financeService.markTicketInvestigatingByTrigger({ triggerEventId, actor: 'SYSTEM' });
    }

    if (allowed.length === 0) {
      if (enforceFreeze && incoming.length > 0) {
        return {
          patchId: `PATCH-FREEZE-${Date.now()}`,
          decisionId: `APS-FREEZE-${Date.now()}`,
          traceToken,
          status: 'BLOCKED',
          appliedActionCount: 0,
          message: 'APS commit blocked by Freeze Window: all selected MOs are in-flight. Remove frozen MOs or arbitrate manually.',
        };
      }
      return {
        patchId: `PATCH-NOOP-${Date.now()}`,
        decisionId: `APS-NOOP-${Date.now()}`,
        traceToken,
        status: 'APPLIED',
        appliedActionCount: 0,
        message: 'No suggestions to commit.',
      };
    }

    const kernelSuggestions: ScheduleSuggestion[] = (allowed || []).map((s) => ({
      moId: s.moId,
      assignedMachineId: s.assignedMachineId,
      assignedLineId: s.assignedLineId,
      startDateIso: s.startDate,
      endDateIso: s.endDate,
      durationDays: s.durationDays,
      capacityPerDay: s.capacityPerDay,
      note: '',
    }));

    const disturbances = productionDisturbanceNormalizer.normalize({ mos: openOrders, inventory: invAll, horizonDays: 7 });
    const rawDecision = apsCandidateDecisionFactory.fromCommittedSuggestions({
      traceToken,
      triggerEventId: `APS-COMMIT-${Date.now()}`,
      suggestions: kernelSuggestions,
    });
    const gate = productionScheduleGatingEngine.gate({ rawDecision, snapshot: { existingByMoId }, disturbances });
    const finalDecision = decisionComposer.compose({ rawDecision, gate, snapshot: { existingByMoId } });
    const patch = schedulePatchGenerator.generate(finalDecision);
    const res = await productionScheduleExecutor.apply({
      finalDecision,
      patch,
      snapshot: { existingByMoId },
      disturbances,
    });

    return res;
  }
}

export const apsService = new ApsService();


