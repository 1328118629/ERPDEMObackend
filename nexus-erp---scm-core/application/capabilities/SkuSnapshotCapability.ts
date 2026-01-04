import { StateLog } from '../../types';
import { skuRegistryService } from '../SkuRegistryService';

/**
 * SKU snapshot capability:
 * For each relevant event, attach an eventSnapshot into SKURegistry Extension table.
 * This makes "find anomaly -> replay trace -> label -> train" a single loop.
 */
class SkuSnapshotCapability {
  public readonly id = 'CAP-SKU-SNAPSHOT';

  public async execute(log: StateLog): Promise<void> {
    await skuRegistryService.touchFromEvent(log);
  }
}

export const skuSnapshotCap = new SkuSnapshotCapability();





























