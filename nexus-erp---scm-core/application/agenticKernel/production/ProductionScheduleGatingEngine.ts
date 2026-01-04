import { DisturbanceEvent, EvidenceRef, GateOutput, ReplanDecisionRaw } from '../types';
import { getApsPolicy } from '../../governance/ThresholdPolicy';

function mintDecisionId(prefix: string, base: string): string {
  return `${prefix}-${base}-${Math.random().toString(36).slice(2, 8)}`;
}

function hoursBetween(a: Date, b: Date): number {
  return Math.abs((b.getTime() - a.getTime()) / 3600000);
}

type SnapshotForGate = {
  existingByMoId: Map<string, { scheduleStart?: Date; scheduleEnd?: Date; status?: string }>;
};

/**
 * Gate = training stability mechanism + governance boundary.
 * It never writes facts. It outputs constraints + a decision mode.
 */
export class ProductionScheduleGatingEngine {
  gate(params: { rawDecision: ReplanDecisionRaw; snapshot: SnapshotForGate; disturbances: DisturbanceEvent[] }): GateOutput {
    const baseDecisionId = String(params.rawDecision.decisionId || '').trim();
    const decisionId = baseDecisionId ? baseDecisionId : mintDecisionId('DEC', 'UNKNOWN');

    const apsPolicy = getApsPolicy();
    const strict = apsPolicy.strictGating;
    const maxJobsTouched = apsPolicy.maxJobsTouched;
    const maxTimeShiftHours = apsPolicy.maxTimeShiftHours;
    const allowCrossLine = false;
    const allowOutsource = false;
    const softConstraintBudget = 1;

    const evidenceRefs: EvidenceRef[] = [...(params.rawDecision.evidenceRefs || [])];
    const reasons: string[] = [];

    // Basic bound: cap touched jobs for stability.
    const touched = params.rawDecision.touchedJobIds?.length || 0;
    if (touched > maxJobsTouched) reasons.push(`Jobs touched (${touched}) exceeds cap (${maxJobsTouched})`);

    // Compute max shift against existing schedules (if present).
    let computedMaxShiftHours = 0;
    for (const s of params.rawDecision.suggestions || []) {
      const prev = params.snapshot.existingByMoId.get(s.moId);
      if (!prev?.scheduleStart) continue;
      const shift = hoursBetween(prev.scheduleStart, new Date(s.startDateIso));
      computedMaxShiftHours = Math.max(computedMaxShiftHours, shift);
    }
    if (computedMaxShiftHours > maxTimeShiftHours) reasons.push(`Max time shift (${computedMaxShiftHours.toFixed(1)}h) exceeds cap (${maxTimeShiftHours}h)`);

    // Governance: freeze window. If any job is moved into the next 48 hours with a meaningful shift, require arbitration.
    const freezeHrs = 48;
    const freezeUntil = new Date(Date.now() + freezeHrs * 3600000);
    let requiresArbitration = false;
    for (const s of params.rawDecision.suggestions || []) {
      const prev = params.snapshot.existingByMoId.get(s.moId);
      const prevStart = prev?.scheduleStart;
      if (!prevStart) continue;
      const nextStart = new Date(s.startDateIso);
      const shift = hoursBetween(prevStart, nextStart);
      if (nextStart <= freezeUntil && shift >= 2) {
        requiresArbitration = true;
        reasons.push(`Freeze window violation: ${s.moId} moves ${shift.toFixed(1)}h within ${freezeHrs}h`);
      }
    }

    // If there are missing-BOM disturbances, do not block, but degrade to ADVISE_ONLY to avoid committing unknown material constraints.
    const hasNoBom = (params.disturbances || []).some((d) => d.type === 'NoBom');
    if (hasNoBom) reasons.push('At least one MO has no BOM; material constraints may be inaccurate');

    let mode: GateOutput['mode'] = 'ALLOW';
    if (requiresArbitration) mode = 'ADVISE_ONLY';
    if (strict && hasNoBom) mode = 'ADVISE_ONLY';
    if (strict && touched > maxJobsTouched * 2) mode = 'BLOCK';
    if (strict && computedMaxShiftHours > maxTimeShiftHours * 2) mode = 'BLOCK';

    const summary = reasons.length > 0 ? reasons.join(' | ') : 'Within limits';
    return {
      decisionId,
      mode,
      requiresArbitration,
      reason: { summary, evidenceRefs },
      modulation: {
        maxJobsTouched,
        maxTimeShiftHours,
        allowCrossLine,
        allowOutsource,
        softConstraintBudget,
      },
    };
  }
}

export const productionScheduleGatingEngine = new ProductionScheduleGatingEngine();



