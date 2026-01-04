import { ICapability, StateLog } from '../../types';
import { inventoryService } from '../InventoryService';

/**
 * IntentDispatchCapability
 *
 * Why: GenericFormEngine publishes "Intent" pulses (e.g. InventoryBasicsUpdated).
 * We need a deterministic bridge that applies those intents to in-memory repos.
 *
 * Note: This is intentionally explicit (not reflection-based) so it is easy to audit
 * and later move behind a backend API.
 */
export class IntentDispatchCapability implements ICapability<StateLog, void> {
  public readonly id = 'CAP-INTENT-DISPATCH';

  async execute(log: StateLog): Promise<void> {
    const et = String(log.eventType || '').trim();
    if (!et) return;

    if (et === 'InventoryBasicsUpdated') {
      const skuId = String(log.subjectId || '').trim();
      if (!skuId) return;
      const data = (log.decisionOutput || {}) as any;
      await inventoryService.updateItemBasics(skuId, data);
      return;
    }
  }
}

export const intentDispatchCap = new IntentDispatchCapability();


























