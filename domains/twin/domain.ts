import { Entity } from '../../types';

// ============================================================================
// 🧊 Digital Twin Domain
// ============================================================================

export interface TwinPosition {
  x: number; // Grid X
  y: number; // Grid Y
  z: number; // Height layer (for stacking)
}

export class BinLocation implements Entity<BinLocation> {
  constructor(
    public readonly id: string, // e.g., "A-01-01"
    public zone: string,
    public position: TwinPosition,
    public capacity: number,
    public type: 'PALLET' | 'SHELF' | 'AGV_STATION'
  ) {}
  equals(other: BinLocation): boolean { return this.id === other.id; }
}

export class StoredItem {
  constructor(
    public skuId: string,
    public name: string,
    public color: string, // Visualization color
    public quantity: number,
    public layerIndex: number // 0 = bottom
  ) {}
}

export class TwinAggregate {
  constructor(
    public bin: BinLocation,
    public items: StoredItem[]
  ) {}

  get utilization(): number {
    return this.items.length / this.bin.capacity;
  }
}