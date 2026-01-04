import { FinalDecision, GateOutput, ReplanDecisionRaw, ScheduleSuggestion } from '../types';

function capTimeShiftIso(params: { prevStart?: Date; nextStartIso: string; maxShiftHours: number }): string {
  const prevStart = params.prevStart;
  if (!prevStart) return params.nextStartIso;
  const next = new Date(params.nextStartIso);
  const deltaMs = next.getTime() - prevStart.getTime();
  const capMs = Math.max(0, params.maxShiftHours) * 3600000;
  const cappedDelta = Math.max(-capMs, Math.min(capMs, deltaMs));
  return new Date(prevStart.getTime() + cappedDelta).toISOString();
}

type SnapshotForCompose = {
  existingByMoId: Map<string, { scheduleStart?: Date; scheduleEnd?: Date }>;
};

/**
 * Composes a stable, final decision by applying gate modulation.
 * Important: this step should never add new intent. It can only bound/clip the raw decision.
 */
export class DecisionComposer {
  compose(params: { rawDecision: ReplanDecisionRaw; gate: GateOutput; snapshot: SnapshotForCompose }): FinalDecision {
    const raw = params.rawDecision;
    const gate = params.gate;

    const maxJobsTouched = Math.max(0, Math.floor(gate.modulation.maxJobsTouched || 0));
    const sliced = maxJobsTouched > 0 ? (raw.suggestions || []).slice(0, maxJobsTouched) : [];

    const suggestions: ScheduleSuggestion[] = sliced.map((s) => {
      const prev = params.snapshot.existingByMoId.get(s.moId);
      const startDateIso = capTimeShiftIso({
        prevStart: prev?.scheduleStart,
        nextStartIso: s.startDateIso,
        maxShiftHours: gate.modulation.maxTimeShiftHours,
      });

      // Keep duration constant when clipping start time
      const durationMs = Math.max(0, new Date(s.endDateIso).getTime() - new Date(s.startDateIso).getTime());
      const endDateIso = new Date(new Date(startDateIso).getTime() + durationMs).toISOString();

      return { ...s, startDateIso, endDateIso };
    });

    return {
      decisionId: raw.decisionId,
      traceToken: raw.traceToken,
      summary: `${raw.summary} | gate=${gate.mode}${gate.requiresArbitration ? ':ARBITRATE' : ''}`,
      suggestions,
      gate,
    };
  }
}

export const decisionComposer = new DecisionComposer();


























