import { AggregateRoot, Entity } from '../../types';

export type LocationZone = 'AVAILABLE' | 'QA' | 'BLOCKED';

export class WarehouseLocation implements Entity<WarehouseLocation> {
  constructor(
    public readonly id: string,
    public name: string,
    public zone: LocationZone,
    public isFrozen: boolean,
    public updatedAt: Date,
  ) {}
  equals(other: WarehouseLocation): boolean {
    return this.id === other.id;
  }
}

export class StockLot implements Entity<StockLot> {
  constructor(
    public readonly id: string,
    public readonly skuId: string,
    public locationId: string,
    public qtyOnHand: number,
    public unitCostSnapshot: number,
    public receivedAt: Date,
    public referenceId: string,
    public expiryIso: string,
    public status: 'AVAILABLE' | 'QA_HOLD' | 'BLOCKED',
  ) {}
  equals(other: StockLot): boolean {
    return this.id === other.id;
  }
}

export class WmsAggregate extends AggregateRoot<WmsAggregate> {
  public readonly id: string;
  constructor(
    public locations: WarehouseLocation[],
    public lots: StockLot[],
  ) {
    super();
    this.id = 'WMS';
  }
  equals(other: WmsAggregate): boolean {
    return this.id === other.id;
  }
}

export interface IWmsRepository {
  listLocations(): Promise<WarehouseLocation[]>;
  findLocationById(id: string): Promise<WarehouseLocation | null>;
  upsertLocation(loc: WarehouseLocation): Promise<void>;
  setLocationFrozen(params: { locationId: string; isFrozen: boolean }): Promise<void>;

  findLotById(id: string): Promise<StockLot | null>;
  listLots(params?: { skuId?: string; locationId?: string; limit?: number }): Promise<StockLot[]>;
  addLot(lot: StockLot): Promise<void>;
  adjustLotQty(params: { lotId: string; qtyDelta: number }): Promise<void>;
}



