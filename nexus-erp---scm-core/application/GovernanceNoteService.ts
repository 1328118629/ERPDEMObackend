import { financeService } from './FinanceService';
import { iamService } from './IamService';
import { causalEngine } from '../core/CausalEngine';

export class GovernanceNoteService {
  /**
   * Adds a human debug/audit note into the Extension table (FinanceAggregate.acceptanceSuite)
   * and emits a causal pulse so it is replayable.
   */
  async addDebugNote(params: { triggerEventId: string; subjectId: string; traceToken: string; note: string }): Promise<void> {
    const triggerEventId = String(params.triggerEventId || '').trim();
    const subjectId = String(params.subjectId || '').trim();
    const traceToken = String(params.traceToken || '').trim();
    const note = String(params.note || '').trim();
    if (!triggerEventId) throw new Error('triggerEventId is required.');
    if (!subjectId) throw new Error('subjectId is required.');
    if (!traceToken) throw new Error('traceToken is required.');
    if (!note) throw new Error('note is required.');

    const user = await iamService.getCurrentUser();
    const actor = user?.master?.username || user?.id || 'UNKNOWN';

    await financeService.addExtensionNote({
      triggerEventId,
      subjectId,
      actor,
      note,
      category: 'MANUAL_REVIEW',
    });

    await causalEngine.publishState({
      id: `DBG-NOTE-${Date.now()}`,
      eventType: 'GovernanceDebugNoteAdded@v1',
      domainId: 'GOVERNANCE',
      traceToken,
      subjectId,
      decisionOutput: { triggerEventId, actor, note },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }
}

export const governanceNoteService = new GovernanceNoteService();





























