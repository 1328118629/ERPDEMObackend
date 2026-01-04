import {
  ISkuRegistryRepository,
  SkuAssetAggregate,
  SkuAssetBusiness,
  SkuAssetExtension,
  SkuAssetMaster,
  SkuAssetState,
  SkuCategory,
} from '../domains/sku/domain';

/**
 * In-memory repository for the SKURegistry bounded context.
 * This is the canonical "assetization anchor" during the in-memory phase.
 */
class SkuRegistryRepository implements ISkuRegistryRepository {
  private assets = new Map<string, SkuAssetAggregate>();

  async findAll(): Promise<SkuAssetAggregate[]> {
    return Array.from(this.assets.values());
  }

  async findById(skuId: string): Promise<SkuAssetAggregate | null> {
    return this.assets.get(skuId) || null;
  }

  async save(asset: SkuAssetAggregate): Promise<void> {
    this.assets.set(asset.id, asset);
  }

  createDefault(params: { skuId: string; displayName: string; category: SkuCategory; uom?: string }): SkuAssetAggregate {
    const now = new Date();
    const master = new SkuAssetMaster(params.skuId, params.displayName, params.category, now, now);

    const business = new SkuAssetBusiness(
      params.skuId,
      params.uom ?? 'Pcs',
      {
        inventory: { onHand: 0, available: 0 },
        production: { openMoCount: 0, openQty: 0 },
        sales: { recentOrderQty: 0 },
      },
      {},
      [],
      now,
    );

    const extension = new SkuAssetExtension(params.skuId, [], [], { count: 0 }, [], now);

    // Vector layout (stable):
    // [0] onHand
    // [1] available
    // [2] openMoCount
    // [3] openMoQty
    // [4] recentSalesQty
    // [5] lastSurpriseValue (0..1)
    // [6] lastGateScore (0..1)
    // [7] lastAdjustedAmount (currency-scaled)
    const state = new SkuAssetState(params.skuId, [0, 0, 0, 0, 0, 0, 0, 0], now);

    return new SkuAssetAggregate(master, business, extension, state);
  }
}

export const skuRegistryRepo = new SkuRegistryRepository();


