import { FinalDecision, PatchAction, SchedulePatch } from '../types';

function mintId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Patch-not-replace:
 * Convert a FinalDecision into a SchedulePatch (atomic, replayable actions with preconditions + compensation).
 */
export class SchedulePatchGenerator {
  generate(finalDecision: FinalDecision): SchedulePatch {
    const patchId = mintId('PATCH-SCHED');
    const actions: PatchAction[] = finalDecision.suggestions.map((s) => ({
      id: mintId('ACT-ASSIGN'),
      type: 'AssignResource',
      subjectId: s.moId,
      payload: {
        moId: s.moId,
        assignedMachineId: s.assignedMachineId,
        assignedLineId: s.assignedLineId,
        scheduleStartIso: s.startDateIso,
        scheduleEndIso: s.endDateIso,
        note: s.note || '',
      },
      preconditions: [
        { kind: 'JobExists', subjectId: s.moId },
        { kind: 'JobNotCompleted', subjectId: s.moId },
      ],
      compensation: { kind: 'RevertSchedule', subjectId: s.moId },
    }));

    return {
      patchId,
      traceToken: finalDecision.traceToken,
      decisionId: finalDecision.decisionId,
      actions,
    };
  }
}

export const schedulePatchGenerator = new SchedulePatchGenerator();


























