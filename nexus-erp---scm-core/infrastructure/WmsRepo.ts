import { IWmsRepository, StockLot, WarehouseLocation } from '../domains/wms/domain';

function mintId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeZone(s: string): 'AVAILABLE' | 'QA' | 'BLOCKED' {
  const up = String(s || '').trim().toUpperCase();
  if (up === 'QA') return 'QA';
  if (up === 'BLOCKED') return 'BLOCKED';
  return 'AVAILABLE';
}

class WmsRepository implements IWmsRepository {
  private locations = new Map<string, WarehouseLocation>();
  private lots = new Map<string, StockLot>();

  constructor() {
    this.seed();
  }

  private seed() {
    const now = new Date();
    const seeded: Array<{ id: string; name: string; zone: 'AVAILABLE' | 'QA' | 'BLOCKED'; frozen?: boolean }> = [
      { id: 'LOC-WH-MAIN-A-01', name: 'WH-MAIN / A-01', zone: 'AVAILABLE' },
      // Keep location ids aligned with InventoryRepo binLocation -> InventoryService mapping: `LOC-WH-MAIN-${bin}`.
      { id: 'LOC-WH-MAIN-F-01', name: 'WH-MAIN / F-01', zone: 'AVAILABLE' },
      { id: 'LOC-WH-MAIN-S-V-01', name: 'WH-MAIN / S-V-01', zone: 'AVAILABLE' },
      { id: 'LOC-WH-MAIN-G-04', name: 'WH-MAIN / G-04', zone: 'AVAILABLE' },
      { id: 'LOC-WH-MAIN-R-09', name: 'WH-MAIN / R-09', zone: 'AVAILABLE' },
      { id: 'LOC-WH-MAIN-P-01', name: 'WH-MAIN / P-01', zone: 'AVAILABLE' },
      { id: 'LOC-WH-MAIN-P-05', name: 'WH-MAIN / P-05', zone: 'AVAILABLE' },
      { id: 'LOC-WH-MAIN-QA-01', name: 'WH-MAIN / QA-01', zone: 'QA' },
      { id: 'LOC-WH-MAIN-BLK-01', name: 'WH-MAIN / BLK-01', zone: 'BLOCKED', frozen: true },
    ];
    for (const l of seeded) {
      this.locations.set(
        l.id,
        new WarehouseLocation(l.id, l.name, l.zone, Boolean(l.frozen), now),
      );
    }
  }

  async listLocations(): Promise<WarehouseLocation[]> {
    return Array.from(this.locations.values()).sort((a, b) => a.id.localeCompare(b.id));
  }

  async findLocationById(id: string): Promise<WarehouseLocation | null> {
    const locId = String(id || '').trim();
    return this.locations.get(locId) || null;
  }

  async upsertLocation(loc: WarehouseLocation): Promise<void> {
    const id = String(loc.id || '').trim() || mintId('LOC');
    const name = String(loc.name || '').trim();
    if (!name) throw new Error('Location name is required.');
    const zone = normalizeZone(loc.zone);
    const isFrozen = Boolean(loc.isFrozen);
    this.locations.set(id, new WarehouseLocation(id, name, zone, isFrozen, new Date()));
  }

  async setLocationFrozen(params: { locationId: string; isFrozen: boolean }): Promise<void> {
    const locationId = String(params.locationId || '').trim();
    const hit = this.locations.get(locationId);
    if (!hit) throw new Error('Location not found.');
    hit.isFrozen = Boolean(params.isFrozen);
    hit.updatedAt = new Date();
    this.locations.set(hit.id, hit);
  }

  async listLots(params?: { skuId?: string; locationId?: string; limit?: number }): Promise<StockLot[]> {
    const skuId = String(params?.skuId || '').trim();
    const locationId = String(params?.locationId || '').trim();
    const limit = Math.max(1, Math.floor(Number(params?.limit || 200)));
    const rows = Array.from(this.lots.values())
      .filter((l) => (skuId ? l.skuId === skuId : true))
      .filter((l) => (locationId ? l.locationId === locationId : true))
      .sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime());
    return rows.slice(0, limit);
  }

  async findLotById(id: string): Promise<StockLot | null> {
    const lotId = String(id || '').trim();
    return this.lots.get(lotId) || null;
  }

  async addLot(lot: StockLot): Promise<void> {
    const id = String(lot.id || '').trim() || mintId('LOT');
    const skuId = String(lot.skuId || '').trim();
    const locationId = String(lot.locationId || '').trim();
    if (!skuId) throw new Error('skuId is required.');
    if (!locationId) throw new Error('locationId is required.');
    const loc = this.locations.get(locationId);
    if (!loc) throw new Error('Location not found.');
    if (loc.isFrozen) throw new Error(`Location is frozen: ${locationId}`);

    const expiryIso = String(lot.expiryIso || '').trim();
    const status = String(lot.status || '').trim().toUpperCase() === 'QA_HOLD' ? 'QA_HOLD' : String(lot.status || '').trim().toUpperCase() === 'BLOCKED' ? 'BLOCKED' : 'AVAILABLE';

    this.lots.set(
      id,
      new StockLot(
        id,
        skuId,
        locationId,
        Math.max(0, Number(lot.qtyOnHand) || 0),
        Math.max(0, Number(lot.unitCostSnapshot) || 0),
        lot.receivedAt ? new Date(lot.receivedAt) : new Date(),
        String(lot.referenceId || '').trim(),
        expiryIso,
        status as any,
      ),
    );
  }

  async adjustLotQty(params: { lotId: string; qtyDelta: number }): Promise<void> {
    const lotId = String(params.lotId || '').trim();
    const hit = this.lots.get(lotId);
    if (!hit) throw new Error('Lot not found.');
    const delta = Number(params.qtyDelta);
    if (!Number.isFinite(delta) || delta === 0) throw new Error('qtyDelta must be non-zero.');
    const next = hit.qtyOnHand + delta;
    if (next < 0) throw new Error('Lot qty cannot go negative.');
    hit.qtyOnHand = next;
    this.lots.set(hit.id, hit);
  }
}

export const wmsRepo: IWmsRepository = new WmsRepository();



