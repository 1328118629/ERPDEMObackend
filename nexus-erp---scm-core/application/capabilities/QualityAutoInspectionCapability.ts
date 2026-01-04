import { ICapability, StateLog } from '../../types';
import { qualityService } from '../QualityService';

/**
 * Auto inspection-lot generator:
 * Turns real business events into QMS inspection lots (IQC/FQC/OQC).
 */
export class QualityAutoInspectionCapability implements ICapability<StateLog, void> {
  public readonly id = 'CAP-QUALITY-AUTO-LOT';

  async execute(log: StateLog): Promise<void> {
    await qualityService.autoCreateFromEvent(log);
  }
}

export const qualityAutoLotCap = new QualityAutoInspectionCapability();





























