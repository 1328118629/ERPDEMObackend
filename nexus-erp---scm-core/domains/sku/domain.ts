import { AggregateRoot, Entity } from '../../types';

export type SkuCategory = 'MATERIAL' | 'ACCESSORY' | 'PRODUCT' | 'UNKNOWN';

/**
 * Master table: stable identity + core attributes for data-assetization.
 * This should stay small and index-friendly.
 */
export class SkuAssetMaster implements Entity<SkuAssetMaster> {
  constructor(
    public readonly skuId: string,
    public displayName: string,
    public category: SkuCategory,
    public createdAt: Date,
    public updatedAt: Date,
  ) {}

  equals(other: SkuAssetMaster): boolean {
    return this.skuId === other.skuId;
  }
}

/**
 * Business table: bounded-context features and causal attributes.
 * This is where we keep cross-domain derived signals that are explainable.
 */
export class SkuAssetBusiness implements Entity<SkuAssetBusiness> {
  constructor(
    public readonly skuId: string,
    public uom: string,
    public contexts: {
      inventory: { onHand: number; available: number };
      production: { openMoCount: number; openQty: number };
      sales: { recentOrderQty: number };
    },
    public gating: {
      lastSurpriseValue?: number;
      lastGateScore?: number;
      lastAdjustedAmount?: number;
    },
    public lastSeenDomains: string[] = [],
    public updatedAt: Date = new Date(),
  ) {}

  equals(other: SkuAssetBusiness): boolean {
    return this.skuId === other.skuId;
  }
}

/**
 * Extension table: anti-fragile metadata for training/auditing.
 * This is intentionally flexible and may evolve rapidly.
 */
export class SkuAssetExtension implements Entity<SkuAssetExtension> {
  constructor(
    public readonly skuId: string,
    public notes: { at: Date; note: string; actor: string }[] = [],
    public eventSnapshots: {
      at: Date;
      eventType: string;
      triggerEventId: string;
      traceToken: string;
      skuId: string;
      role: 'PRODUCT' | 'COMPONENT' | 'SUBJECT';
      // Minimal, stable numeric context for ML feature tables
      contextVector: number[];
      // Optional free-form evidence for audit/replay
      evidence: Record<string, unknown>;
    }[] = [],
    public surpriseStats: { last?: number; max?: number; count: number } = { count: 0 },
    public tags: string[] = [],
    public updatedAt: Date = new Date(),
  ) {}

  equals(other: SkuAssetExtension): boolean {
    return this.skuId === other.skuId;
  }
}

/**
 * State table: vector snapshot of the SKU in the global system state-space.
 * Keep the vector dimension stable for downstream ML pipelines.
 */
export class SkuAssetState implements Entity<SkuAssetState> {
  constructor(
    public readonly skuId: string,
    public vector: number[],
    public updatedAt: Date,
  ) {}

  equals(other: SkuAssetState): boolean {
    return this.skuId === other.skuId;
  }
}

/**
 * Aggregate root for SKURegistry bounded context.
 */
export class SkuAssetAggregate extends AggregateRoot<SkuAssetAggregate> {
  public readonly id: string;

  constructor(
    public master: SkuAssetMaster,
    public business: SkuAssetBusiness,
    public extension: SkuAssetExtension,
    public state: SkuAssetState,
  ) {
    super();
    this.id = master.skuId;
  }

  public equals(other: SkuAssetAggregate): boolean {
    return this.id === other.id;
  }
}

export interface ISkuRegistryRepository {
  findAll(): Promise<SkuAssetAggregate[]>;
  findById(skuId: string): Promise<SkuAssetAggregate | null>;
  save(asset: SkuAssetAggregate): Promise<void>;
}


