import { WorkStationMachine } from '../../../domains/production/domain';
import { DisturbanceEvent, EvidenceRef, ReplanDecisionRaw, ScheduleSuggestion } from '../types';
import { ProductionAggregate } from '../../../domains/production/domain';

function toDateOnly(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86400000);
}

function mintDecisionId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function pickMachineForSku(machines: WorkStationMachine[], skuId: string): WorkStationMachine | null {
  const upper = String(skuId || '').toUpperCase();
  if (upper.includes('TEE')) return machines.find((m) => m.id === 'M1-SEW-02') || machines[0] || null;
  return machines.find((m) => m.id === 'M1-SEW-01') || machines[0] || null;
}

type Snapshot = {
  mos: ProductionAggregate[];
  machines: WorkStationMachine[];
  lineIds: string[];
};

/**
 * Algorithm freedom zone:
 * - consumes ONLY normalized DisturbanceEvents + a snapshot
 * - produces a raw decision (no writes, no facts)
 */
export class ApsCandidateDecisionFactory {
  create(params: { snapshot: Snapshot; disturbances: DisturbanceEvent[]; traceToken: string; triggerEventId: string }): ReplanDecisionRaw {
    const traceToken = String(params.traceToken || '').trim();
    const triggerEventId = String(params.triggerEventId || '').trim();
    if (!traceToken) throw new Error('traceToken is required.');
    if (!triggerEventId) throw new Error('triggerEventId is required.');

    const decisionId = mintDecisionId('DEC-APS');
    const mos = params.snapshot.mos.filter((m) => String(m.master.status || '').toUpperCase() !== 'COMPLETED');
    const machines = params.snapshot.machines || [];
    const defaultLineId = params.snapshot.lineIds[0] || 'LINE-01';

    const disturbancesByMoId = new Map<string, DisturbanceEvent[]>();
    for (const d of params.disturbances || []) {
      const moId = String(d.scopeKey || '').startsWith('MO:') ? String(d.scopeKey).slice(3) : '';
      if (!moId) continue;
      disturbancesByMoId.set(moId, [...(disturbancesByMoId.get(moId) || []), d]);
    }

    // Readiness-derived ordering:
    // - NoBom / MaterialShortage / SampleNotReady are treated as deferrable disturbances, not blockers.
    const rank = (mo: ProductionAggregate): number => {
      const ds = disturbancesByMoId.get(mo.id) || [];
      const hasNoBom = ds.some((d) => d.type === 'NoBom');
      const hasMat = ds.some((d) => d.type === 'MaterialShortage');
      const hasSample = ds.some((d) => d.type === 'SampleNotReady');
      const readyPenalty = (hasNoBom ? 10 : 0) + (hasMat ? 5 : 0) + (hasSample ? 3 : 0);
      const urg = mo.master.priority === 'URGENT' ? -100 : 0;
      return readyPenalty * 1000 + urg + (mo.master.dueDate?.getTime?.() || 0);
    };

    mos.sort((a, b) => rank(a) - rank(b));

    const machineNextAvailable = new Map<string, Date>();
    for (const m of machines) machineNextAvailable.set(m.id, toDateOnly(new Date()));

    const suggestions: ScheduleSuggestion[] = [];
    const evidenceRefs: EvidenceRef[] = [];

    for (const mo of mos) {
      const machine = pickMachineForSku(machines, mo.master.skuId);
      if (!machine) continue;

      const cap = Math.max(1, Math.floor(machine.dailyCapacity || 1));
      const durationDays = Math.max(1, Math.ceil(Number(mo.master.plannedQty || 0) / cap));
      const baseStart = machineNextAvailable.get(machine.id) || toDateOnly(new Date());

      const ds = disturbancesByMoId.get(mo.id) || [];
      const deferDays = (ds.some((d) => d.type === 'NoBom') ? 7 : 0) + (ds.some((d) => d.type === 'MaterialShortage') ? 7 : 0) + (ds.some((d) => d.type === 'SampleNotReady') ? 3 : 0);
      const start = deferDays > 0 ? addDays(baseStart, deferDays) : baseStart;
      const end = addDays(start, durationDays);
      machineNextAvailable.set(machine.id, end);

      const noteParts: string[] = [];
      if (ds.some((d) => d.type === 'NoBom')) noteParts.push('No BOM');
      if (ds.some((d) => d.type === 'MaterialShortage')) noteParts.push('Material shortage');
      if (ds.some((d) => d.type === 'SampleNotReady')) noteParts.push('Sample not ready');

      suggestions.push({
        moId: mo.id,
        assignedMachineId: machine.id,
        assignedLineId: mo.assignedLineId || defaultLineId,
        startDateIso: start.toISOString(),
        endDateIso: end.toISOString(),
        durationDays,
        capacityPerDay: cap,
        note: noteParts.length > 0 ? `Deferred: ${noteParts.join(', ')}` : 'Ready',
      });

      evidenceRefs.push({ factId: mo.id, domainId: 'PRODUCTION' });
    }

    return {
      decisionId,
      triggerEventId,
      traceToken,
      domainId: 'PLANNING',
      summary: `APS raw plan: ${suggestions.length} jobs`,
      touchedJobIds: suggestions.map((s) => s.moId),
      suggestions,
      evidenceRefs,
    };
  }

  fromCommittedSuggestions(params: { traceToken: string; triggerEventId: string; suggestions: ScheduleSuggestion[] }): ReplanDecisionRaw {
    const traceToken = String(params.traceToken || '').trim();
    const triggerEventId = String(params.triggerEventId || '').trim();
    if (!traceToken) throw new Error('traceToken is required.');
    if (!triggerEventId) throw new Error('triggerEventId is required.');
    const decisionId = mintDecisionId('DEC-APS-COMMIT');
    const suggestions = Array.isArray(params.suggestions) ? params.suggestions : [];
    return {
      decisionId,
      triggerEventId,
      traceToken,
      domainId: 'PLANNING',
      summary: `APS commit candidate: ${suggestions.length} jobs`,
      touchedJobIds: suggestions.map((s) => s.moId),
      suggestions,
      evidenceRefs: suggestions.map((s) => ({ factId: s.moId, domainId: 'PRODUCTION' as const })),
    };
  }
}

export const apsCandidateDecisionFactory = new ApsCandidateDecisionFactory();


























