
import { InventoryAggregate, IInventoryRepository, InventoryCategory, InventoryMaster, StockLevel, InventoryExtension } from '../domains/inventory/domain';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { procurementRepo } from '../infrastructure/ProcurementRepo';
import { causalEngine } from '../core/CausalEngine';
import { skuRegistryService } from './SkuRegistryService';
import { wmsRepo } from '../infrastructure/WmsRepo';
import { StockLot, WarehouseLocation } from '../domains/wms/domain';
import {
  adjustInventoryStock,
  upsertInventorySku,
  issueInventoryLot,
  listInventoryLocations,
  listInventoryLots,
  listInventoryMovements,
  listInventorySummary,
  receiveInventoryLot,
  setInventoryLocationFrozen,
  shipInventoryLot,
  upsertInventoryLocation,
  isInventoryBackendEnabled,
} from './services/InventoryApi';
import { getProcurementOrder, postProcurementReceipt } from './services/ProcurementApi';

export class InventoryService {
  private repo: IInventoryRepository = inventoryRepo;
  private useBackend(): boolean {
    const enabled = isInventoryBackendEnabled();
    if (!enabled) {
      throw new Error('Inventory backend is required. Set VITE_BACKEND_URL.');
    }
    return true;
  }

  private async ensureBackendLocation(): Promise<string> {
    const existing = await listInventoryLocations();
    if (existing.length > 0) return existing[0].id;
    const fallbackId = 'LOC-WH-MAIN-A-01';
    await upsertInventoryLocation({
      id: fallbackId,
      name: 'Main WH A-01',
      zone: 'AVAILABLE',
      isFrozen: false,
    });
    return fallbackId;
  }

  private async allocateLotsForSku(skuId: string, qty: number): Promise<Array<{ lotId: string; qty: number }>> {
    const lots = await listInventoryLots({ skuId, limit: 200 });
    let remaining = Math.max(0, Math.floor(Number(qty)));
    const allocations: Array<{ lotId: string; qty: number }> = [];
    for (const lot of lots) {
      if (remaining <= 0) break;
      const available = Math.max(0, Math.floor(Number(lot.qtyOnHand || 0)));
      if (available <= 0) continue;
      const take = Math.min(remaining, available);
      allocations.push({ lotId: lot.id, qty: take });
      remaining -= take;
    }
    if (remaining > 0) {
      throw new Error(`Insufficient lot qty for ${skuId}. Needed=${qty}, remaining=${remaining}.`);
    }
    return allocations;
  }

  async listLocations(): Promise<WarehouseLocation[]> {
    if (this.useBackend()) {
      const rows = await listInventoryLocations();
      if (rows.length > 0) return rows;
      await this.ensureBackendLocation();
      return await listInventoryLocations();
    }
    return await wmsRepo.listLocations();
  }

  async upsertLocation(params: { id: string; name: string; zone: string; isFrozen: boolean }): Promise<void> {
    if (this.useBackend()) {
      await upsertInventoryLocation(params);
      return;
    }
    const id = String(params.id || '').trim();
    const name = String(params.name || '').trim();
    const zone = String(params.zone || '').trim().toUpperCase();
    const isFrozen = Boolean(params.isFrozen);
    await wmsRepo.upsertLocation(new WarehouseLocation(id, name, zone as any, isFrozen, new Date()));
  }

  async setLocationFrozen(params: { locationId: string; isFrozen: boolean }): Promise<void> {
    if (this.useBackend()) {
      await setInventoryLocationFrozen(params);
      return;
    }
    await wmsRepo.setLocationFrozen({ locationId: params.locationId, isFrozen: params.isFrozen });
  }

  async listLots(params?: { skuId?: string; locationId?: string; limit?: number }): Promise<StockLot[]> {
    if (this.useBackend()) {
      return await listInventoryLots(params);
    }
    return await wmsRepo.listLots(params);
  }

  async listMovements(params?: { skuId?: string; referenceId?: string; traceToken?: string; eventType?: string; limit?: number }) {
    if (this.useBackend()) {
      return await listInventoryMovements(params);
    }
    if (!params?.skuId) return [];
    const agg = await this.repo.findById(params.skuId);
    if (!agg) return [];
    return agg.movements
      .filter((m) => !params.referenceId || m.referenceId === params.referenceId)
      .filter((m) => !params.eventType || m.type === params.eventType)
      .map((m) => ({
        id: m.id,
        skuId: m.skuId,
        lotId: m.lotId || null,
        locationId: m.locationId || null,
        qtyChange: m.quantity,
        unitCost: m.unitCostSnapshot,
        referenceId: m.referenceId || null,
        reason: m.remark || null,
        traceToken: null,
        eventType: m.type,
        occurredOn: m.timestamp.toISOString(),
      }));
  }

  async getIssuedQtyForMo(params: { skuId: string; moId: string }): Promise<number> {
    const skuId = String(params.skuId || '').trim();
    const moId = String(params.moId || '').trim();
    if (!skuId || !moId) return 0;
    if (this.useBackend()) {
      const rows = await listInventoryMovements({ skuId, referenceId: moId, eventType: 'PhysicalStockAdjusted@v1', limit: 500 });
      return rows
        .filter((m) => String(m.referenceId || '').trim() === moId)
        .reduce((sum, m) => sum + Math.abs(Number(m.qtyChange || 0)), 0);
    }
    const agg = await this.repo.findById(skuId);
    if (!agg) return 0;
    return agg.movements
      .filter((m) => m.type === 'PRODUCTION_ISSUE' && m.referenceId === moId)
      .reduce((sum, m) => sum + (Number(m.quantity) || 0), 0);
  }

  /**
   * 📥 单一发布锚点：实物入库/调整
   */
  async receiveItem(id: string, qty: number, unitCost: number, referenceId: string, traceTokenOverride?: string) {
    // Backward compatible wrapper: infer a default location from current stock bin or fallback to a WMS default.
    if (this.useBackend()) {
      const defaultLocationId = await this.ensureBackendLocation();
      const lotId = `LOT-${id}-${Date.now().toString().slice(-6)}`;
      return await this.receiveItemWithPutaway({
        skuId: id,
        qty,
        unitCost,
        referenceId,
        traceTokenOverride,
        locationId: defaultLocationId,
        lotId,
        expiryIso: '',
      });
    }
    const agg = await this.repo.findById(id);
    const bin = String(agg?.stocks?.[0]?.binLocation || '').trim();
    const defaultLocationId = bin ? `LOC-WH-MAIN-${bin}` : 'LOC-WH-MAIN-A-01';
    const lotId = `LOT-${id}-${Date.now().toString().slice(-6)}`;
    return await this.receiveItemWithPutaway({
      skuId: id,
      qty,
      unitCost,
      referenceId,
      traceTokenOverride,
      locationId: defaultLocationId,
      lotId,
      expiryIso: '',
    });
  }

  async receiveItemWithPutaway(params: {
    skuId: string;
    qty: number;
    unitCost: number;
    referenceId: string;
    locationId: string;
    lotId: string;
    expiryIso?: string;
    traceTokenOverride?: string;
  }): Promise<{ lotId: string; locationId: string }> {
    const skuId = String(params.skuId || '').trim();
    const locationId = String(params.locationId || '').trim();
    const lotId = String(params.lotId || '').trim();
    const expiryIso = String(params.expiryIso || '').trim();
    if (!skuId) throw new Error('skuId is required.');
    if (!locationId) throw new Error('locationId is required.');
    if (!lotId) throw new Error('lotId is required.');
    const qty = Math.floor(Number(params.qty));
    const unitCost = Number(params.unitCost);
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('qty must be a positive integer.');
    if (!Number.isFinite(unitCost) || unitCost < 0) throw new Error('unitCost must be non-negative.');

    if (this.useBackend()) {
      const result = await receiveInventoryLot({
        skuId,
        qty,
        unitCost,
        referenceId: params.referenceId,
        locationId,
        lotId,
        expiryIso: expiryIso || undefined,
        traceToken: params.traceTokenOverride,
      });
      if (typeof params.referenceId === 'string' && params.referenceId.startsWith('PO-')) {
        try {
          const order = await getProcurementOrder(params.referenceId);
          const line = order.lines.find(l => String(l.skuId || '').trim() === skuId);
          if (line?.id) {
            await postProcurementReceipt(params.referenceId, line.id, qty);
          }
        } catch {
          // Ignore secondary sync failures.
        }
      }
      return result;
    }

    const agg = await this.repo.findById(skuId);
    if(agg) { 
        agg.receive(qty, unitCost, params.referenceId, 'SYSTEM', locationId, lotId); 
        await this.repo.save(agg); 

        // Cross-domain alignment: if this inbound is from a PO, align Procurement line receipt.
        // We keep this minimal and deterministic to avoid invasive refactors.
        if (typeof params.referenceId === 'string' && params.referenceId.startsWith('PO-')) {
            const po = await procurementRepo.findById(params.referenceId);
            const line = po?.lines.find(l => l.skuId === skuId);
            if (po && line) {
                po.receiveGoods(line.id, qty);
                await procurementRepo.save(po);
            }
        }

        await wmsRepo.addLot(
          new StockLot(
            lotId,
            skuId,
            locationId,
            qty,
            unitCost,
            new Date(),
            String(params.referenceId || ''),
            expiryIso,
            'AVAILABLE',
          ),
        );

        // 🧬 关键点：携带 currentValue 供 FICO 模块自动过账
        const traceToken =
          params.traceTokenOverride ||
          (typeof params.referenceId === 'string' && params.referenceId.startsWith('PO-')
            ? `TRC-PO-${params.referenceId}`
            : `TRC-INV-${skuId}-${Date.now()}`);

        await skuRegistryService.ensureSku(skuId);
        await causalEngine.publishState({
            id: `INV-PULSE-${Date.now()}`,
            eventType: 'PhysicalStockAdjusted@v1', 
            domainId: 'INVENTORY',
            traceToken,
            subjectId: skuId,
            idempotencyKey: `inventory:sku:receive:${skuId}:${params.referenceId}:${qty}:${unitCost}:${locationId}:${lotId}`,
            decisionOutput: { skuId: skuId, qtyChange: qty, uom: agg.master.uom, referenceId: params.referenceId, reason: `Inbound from ${params.referenceId}`, currentValue: qty * unitCost, currency: 'CNY', locationId, lotId, expiryIso },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED'
        });
    }
    return { lotId, locationId };
  }

  async putawayFromProduction(skuId: string, qty: number, unitCost: number, moId: string, traceTokenOverride?: string) {
    if (this.useBackend()) {
      const locationId = await this.ensureBackendLocation();
      const lotId = `LOT-FG-${moId}-${skuId}`;
      await receiveInventoryLot({
        skuId,
        qty,
        unitCost,
        referenceId: moId,
        locationId,
        lotId,
        traceToken: traceTokenOverride || `TRC-PROD-${moId}`,
      });
      return;
    }
    const agg = await this.repo.findById(skuId);
    if (!agg) throw new Error(`SKU not found: ${skuId}`);
    agg.putawayFromProduction(qty, unitCost, moId, 'SYSTEM');
    await this.repo.save(agg);

    // Ensure WMS lot evidence exists for downstream "ship by lot" and O2C close checks.
    // Why: O2C financial close requires outbound lot evidence for auditability.
    try {
      const bin = String(agg?.stocks?.[0]?.binLocation || '').trim();
      const preferredLocationId = bin ? `LOC-WH-MAIN-${bin}` : 'LOC-WH-MAIN-A-01';
      const location = (await wmsRepo.findLocationById(preferredLocationId)) ? preferredLocationId : 'LOC-WH-MAIN-A-01';
      const lotId = `LOT-FG-${moId}-${skuId}`;
      const existing = await wmsRepo.findLotById(lotId);
      if (existing) {
        await wmsRepo.adjustLotQty({ lotId, qtyDelta: qty });
      } else {
        await wmsRepo.addLot(
          new StockLot(
            lotId,
            skuId,
            location,
            qty,
            Math.max(0, Number(unitCost) || 0),
            new Date(),
            String(moId || ''),
            '',
            'AVAILABLE',
          ),
        );
      }
    } catch {
      // Best-effort only: do not block production putaway if WMS lot creation fails.
    }

    const traceToken = traceTokenOverride || `TRC-PROD-${moId}`;
    await skuRegistryService.ensureSku(skuId);
    await causalEngine.publishState({
      id: `INV-PUTAWAY-${Date.now()}`,
      eventType: 'PhysicalStockAdjusted@v1',
      domainId: 'INVENTORY',
      traceToken,
      subjectId: skuId,
      idempotencyKey: `inventory:sku:putaway:${skuId}:${moId}:${qty}:${unitCost}`,
      decisionOutput: {
        skuId,
        qtyChange: qty,
        uom: agg.master.uom,
        referenceId: moId,
        reason: `Putaway from ${moId}`,
        currentValue: qty * unitCost,
        currency: 'CNY',
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async issueToProduction(skuId: string, qty: number, moId: string, traceTokenOverride?: string) {
    if (this.useBackend()) {
      const allocations = await this.allocateLotsForSku(skuId, qty);
      for (const alloc of allocations) {
        // eslint-disable-next-line no-await-in-loop
        await issueInventoryLot({
          moId,
          skuId,
          lotId: alloc.lotId,
          qty: alloc.qty,
          traceToken: traceTokenOverride || `TRC-PROD-${moId}`,
        });
      }
      return;
    }
    const agg = await this.repo.findById(skuId);
    if (!agg) throw new Error(`SKU not found: ${skuId}`);
    const unitCost = Number(agg.master.movingAverageCost) || Number(agg.master.standardCost) || 0;
    agg.issueToProduction(qty, unitCost, moId, 'SYSTEM');
    await this.repo.save(agg);

    const traceToken = traceTokenOverride || `TRC-PROD-${moId}`;
    await skuRegistryService.ensureSku(skuId);
    await causalEngine.publishState({
      id: `INV-ISSUE-${Date.now()}`,
      eventType: 'PhysicalStockAdjusted@v1',
      domainId: 'INVENTORY',
      traceToken,
      subjectId: skuId,
      idempotencyKey: `inventory:sku:issue:${skuId}:${moId}:${qty}:${unitCost}`,
      decisionOutput: {
        skuId,
        qtyChange: -qty,
        uom: agg.master.uom,
        referenceId: moId,
        reason: `Issue to ${moId}`,
        currentValue: -qty * unitCost,
        currency: 'CNY',
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async issueToProductionFromLot(params: { skuId: string; qty: number; moId: string; lotId: string; traceTokenOverride?: string }): Promise<{ locationId: string; lotId: string; unitCostSnapshot: number }> {
    const skuId = String(params.skuId || '').trim();
    const moId = String(params.moId || '').trim();
    const lotId = String(params.lotId || '').trim();
    const qty = Math.floor(Number(params.qty));
    if (!skuId) throw new Error('skuId is required.');
    if (!moId) throw new Error('moId is required.');
    if (!lotId) throw new Error('lotId is required.');
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('qty must be a positive integer.');

    if (this.useBackend()) {
      await issueInventoryLot({
        moId,
        skuId,
        lotId,
        qty,
        traceToken: params.traceTokenOverride || `TRC-PROD-${moId}`,
      });
      return { locationId: '', lotId, unitCostSnapshot: 0 };
    }

    const lot = await wmsRepo.findLotById(lotId);
    if (!lot) throw new Error(`Lot not found: ${lotId}`);
    if (String(lot.skuId || '').trim() !== skuId) throw new Error(`Lot SKU mismatch. Lot=${lot.skuId}, requested=${skuId}`);
    if (Number(lot.qtyOnHand || 0) < qty) throw new Error(`Insufficient lot qty. LotOnHand=${lot.qtyOnHand}, requested=${qty}.`);
    const loc = await wmsRepo.findLocationById(lot.locationId);
    if (!loc) throw new Error(`Location not found: ${lot.locationId}`);
    if (loc.isFrozen) throw new Error(`Location is frozen: ${loc.id}`);

    // Idempotency: do not re-issue the same lot to the same MO if a movement already exists.
    const agg = await this.repo.findById(skuId);
    if (!agg) throw new Error(`SKU not found: ${skuId}`);
    const already = agg.movements.some((m) => m.type === 'PRODUCTION_ISSUE' && m.referenceId === moId && String((m as any).lotId || '').trim() === lotId);
    if (already) {
      return { locationId: lot.locationId, lotId: lot.id, unitCostSnapshot: Number(lot.unitCostSnapshot) || 0 };
    }

    await wmsRepo.adjustLotQty({ lotId: lot.id, qtyDelta: -qty });

    const unitCostSnapshot = Math.max(0, Number(lot.unitCostSnapshot) || 0);
    agg.issueToProduction(qty, unitCostSnapshot, moId, 'SYSTEM', lot.locationId, lot.id);
    await this.repo.save(agg);

    const traceToken = params.traceTokenOverride || `TRC-PROD-${moId}`;
    await skuRegistryService.ensureSku(skuId);
    await causalEngine.publishState({
      id: `INV-ISSUE-${Date.now()}`,
      eventType: 'PhysicalStockAdjusted@v1',
      domainId: 'INVENTORY',
      traceToken,
      subjectId: skuId,
      idempotencyKey: `inventory:sku:issue_lot:${skuId}:${moId}:${lot.id}:${qty}:${unitCostSnapshot}:${lot.locationId}`,
      decisionOutput: {
        skuId,
        qtyChange: -qty,
        uom: agg.master.uom,
        referenceId: moId,
        reason: `Issue to ${moId}`,
        currentValue: -qty * unitCostSnapshot,
        currency: 'CNY',
        lotId: lot.id,
        locationId: lot.locationId,
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });

    return { locationId: lot.locationId, lotId: lot.id, unitCostSnapshot };
  }

  async shipToSales(skuId: string, qty: number, soId: string, traceTokenOverride?: string) {
    if (this.useBackend()) {
      const allocations = await this.allocateLotsForSku(skuId, qty);
      for (const alloc of allocations) {
        // eslint-disable-next-line no-await-in-loop
        await shipInventoryLot({
          orderId: soId,
          skuId,
          lotId: alloc.lotId,
          qty: alloc.qty,
          traceToken: traceTokenOverride || `TRC-SALES-${soId}`,
        });
      }
      return;
    }
    const agg = await this.repo.findById(skuId);
    if (!agg) throw new Error(`SKU not found: ${skuId}`);
    const unitCost = Number(agg.master.movingAverageCost) || Number(agg.master.standardCost) || 0;
    agg.shipToSales(qty, unitCost, soId, 'SYSTEM');
    await this.repo.save(agg);

    const traceToken = traceTokenOverride || `TRC-SALES-${soId}`;
    await skuRegistryService.ensureSku(skuId);
    await causalEngine.publishState({
      id: `INV-SHIP-${Date.now()}`,
      eventType: 'PhysicalStockAdjusted@v1',
      domainId: 'INVENTORY',
      traceToken,
      subjectId: skuId,
      idempotencyKey: `inventory:sku:ship:${skuId}:${soId}:${qty}:${unitCost}`,
      decisionOutput: {
        skuId,
        qtyChange: -qty,
        uom: agg.master.uom,
        referenceId: soId,
        reason: `Outbound for ${soId}`,
        currentValue: -qty * unitCost,
        currency: 'CNY',
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async shipToSalesFromLot(params: { skuId: string; qty: number; soId: string; lotId: string; traceTokenOverride?: string }): Promise<{ locationId: string; lotId: string; unitCostSnapshot: number }> {
    const skuId = String(params.skuId || '').trim();
    const soId = String(params.soId || '').trim();
    const lotId = String(params.lotId || '').trim();
    const qty = Math.floor(Number(params.qty));
    if (!skuId) throw new Error('skuId is required.');
    if (!soId) throw new Error('soId is required.');
    if (!lotId) throw new Error('lotId is required.');
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('qty must be a positive integer.');

    if (this.useBackend()) {
      await shipInventoryLot({
        orderId: soId,
        skuId,
        lotId,
        qty,
        traceToken: params.traceTokenOverride || `TRC-SALES-${soId}`,
      });
      return { locationId: '', lotId, unitCostSnapshot: 0 };
    }

    const lot = await wmsRepo.findLotById(lotId);
    if (!lot) throw new Error(`Lot not found: ${lotId}`);
    if (String(lot.skuId || '').trim() !== skuId) throw new Error(`Lot SKU mismatch. Lot=${lot.skuId}, requested=${skuId}`);
    if (Number(lot.qtyOnHand || 0) < qty) throw new Error(`Insufficient lot qty. LotOnHand=${lot.qtyOnHand}, requested=${qty}.`);
    const loc = await wmsRepo.findLocationById(lot.locationId);
    if (!loc) throw new Error(`Location not found: ${lot.locationId}`);
    if (loc.isFrozen) throw new Error(`Location is frozen: ${loc.id}`);

    const agg = await this.repo.findById(skuId);
    if (!agg) throw new Error(`SKU not found: ${skuId}`);

    // Idempotency: do not re-ship the same lot to the same SO if a movement already exists.
    const already = agg.movements.some((m) => m.type === 'OUTBOUND_SO' && m.referenceId === soId && String((m as any).lotId || '').trim() === lotId);
    if (already) {
      return { locationId: lot.locationId, lotId: lot.id, unitCostSnapshot: Number(lot.unitCostSnapshot) || 0 };
    }

    await wmsRepo.adjustLotQty({ lotId: lot.id, qtyDelta: -qty });

    const unitCostSnapshot = Math.max(0, Number(lot.unitCostSnapshot) || 0);
    agg.shipToSales(qty, unitCostSnapshot, soId, 'SYSTEM', lot.locationId, lot.id);
    await this.repo.save(agg);

    const traceToken = params.traceTokenOverride || `TRC-SALES-${soId}`;
    await skuRegistryService.ensureSku(skuId);
    await causalEngine.publishState({
      id: `INV-SHIP-${Date.now()}`,
      eventType: 'PhysicalStockAdjusted@v1',
      domainId: 'INVENTORY',
      traceToken,
      subjectId: skuId,
      idempotencyKey: `inventory:sku:ship_lot:${skuId}:${soId}:${lot.id}:${qty}:${unitCostSnapshot}:${lot.locationId}`,
      decisionOutput: {
        skuId,
        qtyChange: -qty,
        uom: agg.master.uom,
        referenceId: soId,
        reason: `Outbound for ${soId}`,
        currentValue: -qty * unitCostSnapshot,
        currency: 'CNY',
        lotId: lot.id,
        locationId: lot.locationId,
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });

    return { locationId: lot.locationId, lotId: lot.id, unitCostSnapshot };
  }

  async manualAdjustStock(params: { skuId: string; qtyDelta: number; remark: string; actor?: string }): Promise<void> {
    const skuId = params.skuId;
    const remark = params.remark?.trim() || '';
    const qtyDelta = Number(params.qtyDelta);
    if (!remark) throw new Error('Remark is required.');
    if (!Number.isFinite(qtyDelta) || qtyDelta === 0) throw new Error('Quantity delta must be non-zero.');

    if (this.useBackend()) {
      await adjustInventoryStock({
        skuId,
        qtyDelta,
        remark,
        traceToken: `TRC-INV-ADJ-${skuId}`,
      });
      return;
    }

    const agg = await this.repo.findById(skuId);
    if (!agg) throw new Error(`SKU not found: ${skuId}`);

    const unitCost = Number(agg.master.movingAverageCost) || Number(agg.master.standardCost) || 0;
    const actor = params.actor || 'ADMIN';

    agg.manualAdjust(qtyDelta, unitCost, 'MANUAL_ADJUSTMENT', actor, remark);
    await this.repo.save(agg);

    const traceToken = `TRC-INV-ADJ-${skuId}`;
    await skuRegistryService.ensureSku(skuId);
    await causalEngine.publishState({
      id: `INV-ADJ-${Date.now()}`,
      eventType: 'PhysicalStockAdjusted@v1',
      domainId: 'INVENTORY',
      traceToken,
      subjectId: skuId,
      idempotencyKey: `inventory:sku:manual_adjust:${skuId}:${qtyDelta}:${remark}`,
      decisionOutput: {
        skuId,
        qtyChange: qtyDelta,
        uom: agg.master.uom,
        referenceId: 'MANUAL_ADJUSTMENT',
        reason: `ManualAdjustment: ${remark}`,
        currentValue: qtyDelta * unitCost,
        currency: 'CNY',
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async applyCycleCountByLot(params: {
    locationId: string;
    lines: Array<{ lotId: string; countedQty: number }>;
    reason: string;
    actor?: string;
    traceTokenOverride?: string;
  }): Promise<{ cycleCountId: string; adjustedLots: number; totalQtyDelta: number }> {
    const locationId = String(params.locationId || '').trim();
    const reason = String(params.reason || '').trim();
    if (!locationId) throw new Error('locationId is required.');
    if (!reason) throw new Error('reason is required.');
    const lines = Array.isArray(params.lines) ? params.lines : [];
    if (lines.length === 0) throw new Error('lines is required.');

    const loc = await wmsRepo.findLocationById(locationId);
    if (!loc) throw new Error(`Location not found: ${locationId}`);
    if (loc.isFrozen) throw new Error(`Location is frozen: ${locationId}`);

    const cycleCountId = `CC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
    const actor = String(params.actor || 'ADMIN');
    const traceToken = String(params.traceTokenOverride || '').trim() || `TRC-WMS-CC-${cycleCountId}`;

    let adjustedLots = 0;
    let totalQtyDelta = 0;

    for (const row of lines) {
      const lotId = String(row.lotId || '').trim();
      const countedQty = Math.max(0, Math.floor(Number(row.countedQty)));
      if (!lotId) throw new Error('lotId is required.');

      // eslint-disable-next-line no-await-in-loop
      const lot = await wmsRepo.findLotById(lotId);
      if (!lot) throw new Error(`Lot not found: ${lotId}`);
      if (String(lot.locationId || '').trim() !== locationId) throw new Error(`Lot location mismatch. Lot=${lot.locationId}, expected=${locationId}`);

      const systemQty = Math.max(0, Math.floor(Number(lot.qtyOnHand || 0)));
      const delta = countedQty - systemQty;
      if (delta === 0) continue;

      // eslint-disable-next-line no-await-in-loop
      await wmsRepo.adjustLotQty({ lotId, qtyDelta: delta });

      // eslint-disable-next-line no-await-in-loop
      const skuAgg = await this.repo.findById(lot.skuId);
      if (!skuAgg) throw new Error(`SKU not found for lot: ${lot.skuId}`);

      const unitCostSnapshot = Math.max(0, Number(lot.unitCostSnapshot) || 0);
      skuAgg.manualAdjust(delta, unitCostSnapshot, cycleCountId, actor, `CycleCount: ${reason}`, locationId, lotId);
      // eslint-disable-next-line no-await-in-loop
      await this.repo.save(skuAgg);

      adjustedLots++;
      totalQtyDelta += delta;

      // eslint-disable-next-line no-await-in-loop
      await skuRegistryService.ensureSku(lot.skuId);
      // eslint-disable-next-line no-await-in-loop
      await causalEngine.publishState({
        id: `INV-CC-${Date.now()}-${lotId}`,
        eventType: 'PhysicalStockAdjusted@v1',
        domainId: 'INVENTORY',
        traceToken,
        subjectId: lot.skuId,
        idempotencyKey: `inventory:cycle_count:${cycleCountId}:${lotId}:${countedQty}`,
        decisionOutput: {
          skuId: lot.skuId,
          qtyChange: delta,
          uom: skuAgg.master.uom,
          referenceId: cycleCountId,
          reason: `CycleCount: ${reason}`,
          currentValue: delta * unitCostSnapshot,
          currency: 'CNY',
          lotId,
          locationId,
          countedQty,
          systemQty,
        },
        confidence: 1.0,
        occurredOn: new Date(),
        status: 'COMMITTED',
      });
    }

    return { cycleCountId, adjustedLots, totalQtyDelta };
  }

  async getAllItems(): Promise<InventoryAggregate[]> {
    if (this.useBackend()) {
      const rows = await listInventorySummary();
      const aggregates = rows.map((row) => {
        const master = new InventoryMaster(
          row.skuId,
          row.name,
          row.category as InventoryCategory,
          String(row.subCategory || ''),
          row.uom,
          Number(row.minStockLevel || 0),
          Number(row.movingAverageCost || 0),
          Number(row.standardCost || 0),
          Number(row.totalValue || 0),
          row.updatedAt ? new Date(row.updatedAt) : new Date(),
        );
        const stocks = [
          new StockLevel(
            `${row.skuId}-WH-BACKEND`,
            'WH-BACKEND',
            Number(row.totalOnHand || 0),
            0,
            0,
            '',
          ),
        ];
        const extension = new InventoryExtension(row.skuId);
        return new InventoryAggregate(master, stocks, extension, []);
      });
      for (const agg of aggregates) {
        // Keep a local cache for modules that still rely on inventoryRepo directly.
        // eslint-disable-next-line no-await-in-loop
        await this.repo.save(agg);
      }
      return aggregates;
    }
    return await this.repo.findAll();
  }

  /**
   * 🔍 SupplyChainService 专用：全量库存视图 (ACL 适配器)
   */
  async getFullInventoryView(): Promise<any[]> {
      if (this.useBackend()) {
          const rows = await listInventorySummary();
          return rows.map(row => ({
              id: row.skuId,
              name: row.name,
              minStockLevel: 0,
              abcClass: 'A',
              biz: { costPrice: row.movingAverageCost || row.standardCost },
              financials: { totalValue: row.totalValue },
              pipeline: { available: row.totalOnHand }
          }));
      }
      const items = await this.repo.findAll();
      return items.map(agg => ({
          id: agg.id,
          name: agg.master.name,
          minStockLevel: agg.master.minStockLevel,
          abcClass: agg.extension.abcClass,
          biz: { costPrice: agg.master.movingAverageCost },
          financials: { totalValue: agg.master.totalValue },
          pipeline: { available: agg.totalAvailable }
      }));
  }

  /**
   * 🖊️ 处理来自通用 UI 的深度干预 Intent
   */
  async updateItemBasics(id: string, data: any) {
      if (this.useBackend()) {
          const skuId = String(id || '').trim();
          if (!skuId) throw new Error('skuId is required.');
          const payload: any = { ...(data || {}) };
          if (payload.minStock !== undefined && payload.minStockLevel === undefined) payload.minStockLevel = payload.minStock;
          if (payload.valuation && !payload.valuationStrategy) payload.valuationStrategy = payload.valuation;
          await upsertInventorySku({
            skuId,
            name: String(payload.name || skuId),
            category: String(payload.category || 'MATERIAL'),
            subCategory: payload.subCategory ? String(payload.subCategory) : null,
            uom: String(payload.uom || 'PCS'),
            minStockLevel: Number(payload.minStockLevel || 0),
            standardCost: payload.standardCost == null ? null : Number(payload.standardCost),
            movingAverageCost: payload.movingAverageCost == null ? null : Number(payload.movingAverageCost),
          });
          const agg = await this.repo.findById(skuId);
          if (agg) {
            agg.applyDeepIntervention(payload, 'Inventory master data updated', 'ADMIN');
            await this.repo.save(agg);
          }
          return;
      }
      const agg = await this.repo.findById(id);
      if(agg) {
          // Normalize schema keys -> domain keys (keeps UI schemas stable).
          const payload: any = { ...(data || {}) };
          if (payload.minStock !== undefined && payload.minStockLevel === undefined) payload.minStockLevel = payload.minStock;
          if (payload.valuation && !payload.valuationStrategy) payload.valuationStrategy = payload.valuation;
          // In MDM governance, allow uomCode/taxCode/currencyCode to be stored in Extension.specs.
          agg.applyDeepIntervention(payload, 'Inventory master data updated', 'ADMIN');
          await this.repo.save(agg);
      }
  }

  async getQuadContext(): Promise<any> {
    if (this.useBackend()) {
      const rows = await listInventorySummary();
      return {
        domain: 'INVENTORY/WMS',
        aggregates: rows.map(row => ({
          master: {
            id: row.skuId,
            name: row.name,
            category: row.category,
            uom: row.uom,
            totalOnHand: row.totalOnHand,
            totalValue: row.totalValue,
            movingAverageCost: row.movingAverageCost,
            standardCost: row.standardCost,
          },
          business: [],
          state: [],
          extension: {},
        })),
      };
    }
    const items = await this.repo.findAll();
    return { domain: 'INVENTORY/WMS', aggregates: items.map(agg => ({ master: agg.master, business: agg.stocks, state: agg.movements.slice(-10), extension: agg.extension })) };
  }
}

export const inventoryService = new InventoryService();
