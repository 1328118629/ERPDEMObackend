
import { productionRepo } from '../infrastructure/ProductionRepo';
import { causalEngine } from '../core/CausalEngine';
import { assetInterlockCap, wageDerivationCap } from './capabilities/ResourceInterlockCapabilities';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { inventoryService } from './InventoryService';
import { skuRegistryService } from './SkuRegistryService';
import { wipAllocationPolicyService, WipComplexity } from './WipAllocationPolicyService';
import { recipeService } from './RecipeService';
import { supplierRepo } from '../infrastructure/SupplierRepo';
import { salesService } from './SalesService';
import { ProductionAggregate, ProductionMaster, ProductionStatus } from '../domains/production/domain';
import {
    deleteProductionWorkCenter,
    getProductionMo,
    isProductionBackendEnabled,
    listProductionLines,
    listProductionMachines,
    listProductionMos,
    listProductionWorkCenters,
    upsertProductionMo,
    upsertProductionWorkCenter,
} from './services/ProductionApi';

export class ProductionService {
    private repo = productionRepo;
    private useBackend(): boolean {
        const enabled = isProductionBackendEnabled();
        if (!enabled) {
            throw new Error('Production backend is required. Set VITE_BACKEND_URL.');
        }
        return true;
    }

    private async persistMoSnapshot(agg: ProductionAggregate, traceTokenOverride?: string): Promise<void> {
        if (!this.useBackend()) return;
        const master = agg.master;
        const traceToken = traceTokenOverride || this.getTraceTokenForMo(master.id);
        await upsertProductionMo({
            moId: master.id,
            orderId: master.styleNo || null,
            skuId: master.skuId,
            status: master.status,
            plannedQty: Number(master.plannedQty || 0),
            dueDateIso: master.dueDate ? new Date(master.dueDate).toISOString().slice(0, 10) : null,
            traceToken,
        });
    }

    private normalizeStatus(value: string): ProductionStatus {
        const upper = String(value || '').trim().toUpperCase();
        const allowed: ProductionStatus[] = ['CREATED', 'SCHEDULED', 'READY', 'WIP', 'PAUSED', 'COMPLETED'];
        return allowed.includes(upper as ProductionStatus) ? (upper as ProductionStatus) : 'CREATED';
    }

    private hydrateAggregateFromRow(row: { moId: string; orderId?: string | null; skuId: string; status: string; plannedQty: number; dueDateIso?: string | null; createdAt?: string | null }): ProductionAggregate {
        const dueDate = row.dueDateIso ? new Date(row.dueDateIso) : new Date();
        const master = new ProductionMaster(
            row.moId,
            row.orderId ? `Mass plan for ${row.orderId}` : `MO ${row.moId}`,
            'MASS',
            row.skuId,
            Math.max(0, Math.floor(Number(row.plannedQty || 0))),
            0,
            this.normalizeStatus(row.status),
            'NORMAL',
            Number.isFinite(dueDate.getTime()) ? dueDate : new Date(),
            String(row.orderId || ''),
            '',
        );
        const agg = new ProductionAggregate(master, {
            accumulatedLaborCost: 0,
            accumulatedMaterialCost: 0,
            overheadAllocated: 0,
            lastAssetUpdate: new Date(),
        });
        return agg;
    }

    async listOrders(): Promise<ProductionAggregate[]> {
        if (this.useBackend()) {
            const rows = await listProductionMos({ limit: 200 });
            const out: ProductionAggregate[] = [];
            for (const row of rows) {
                const existing = await this.repo.findById(row.moId);
                if (existing) {
                    out.push(existing);
                } else {
                    const agg = this.hydrateAggregateFromRow(row);
                    await this.repo.save(agg);
                    out.push(agg);
                }
            }
            return out;
        }
        return await this.repo.findAll();
    }

    async getOrderAggregate(moId: string): Promise<ProductionAggregate | null> {
        const id = String(moId || '').trim();
        if (!id) return null;
        const existing = await this.repo.findById(id);
        if (existing) return existing;
        if (this.useBackend()) {
            const row = await getProductionMo(id);
            if (!row) return null;
            const agg = this.hydrateAggregateFromRow(row);
            await this.repo.save(agg);
            return agg;
        }
        return null;
    }

    async saveAggregate(agg: ProductionAggregate, traceTokenOverride?: string): Promise<void> {
        await this.repo.save(agg);
        await this.persistMoSnapshot(agg, traceTokenOverride);
    }

    private getOverheadRate(params: { complexity: WipComplexity; assetId: string; baseRate: number; assetFactor: number }): { rate: number; basis: string } {
        const base = params.baseRate;
        const asset = String(params.assetId || '').toUpperCase();
        const rate = base * params.assetFactor;
        return { rate, basis: `LABOR_PCT(complexity=${params.complexity}, asset=${asset}, assetFactor=${params.assetFactor})` };
    }

    // Capability wiring lives in `core/Registry.ts` to avoid double-registration.
    // (Double-registration causes duplicated pulses like WageAccrualSuggested@v1.)
    constructor() {}

    async listWorkCenters(): Promise<Array<{ id: string; name: string; type: string; lineId: string | null; machineIds: string[]; status: string; scadaTag?: string; dailyCapacity?: number }>> {
        if (this.useBackend()) {
            const rows = await listProductionWorkCenters();
            return rows.map(w => ({
                id: String(w.id),
                name: String(w.name),
                type: String(w.type),
                lineId: w.lineId ? String(w.lineId) : null,
                machineIds: Array.isArray(w.machineIds) ? w.machineIds.map(x => String(x)) : [],
                status: String(w.status),
                scadaTag: w.scadaTag ? String(w.scadaTag) : undefined,
                dailyCapacity: Number.isFinite(Number(w.dailyCapacity)) ? Number(w.dailyCapacity) : undefined,
            }));
        }
        const wcs = await this.repo.findWorkCenters();
        return wcs.map(w => ({
            id: String(w.id),
            name: String(w.name),
            type: String(w.type),
            lineId: w.lineId ? String(w.lineId) : null,
            machineIds: Array.isArray(w.machineIds) ? w.machineIds.map(x => String(x)) : [],
            status: String(w.status),
            scadaTag: w.scadaTag ? String(w.scadaTag) : undefined,
            dailyCapacity: Number.isFinite(Number(w.dailyCapacity)) ? Number(w.dailyCapacity) : undefined,
        }));
    }

    async upsertWorkCenter(params: {
        id: string;
        name: string;
        type: string;
        lineId?: string | null;
        machineIds?: string[];
        status?: 'ACTIVE' | 'INACTIVE';
        scadaTag?: string;
        dailyCapacity?: number;
        actor?: string;
    }): Promise<void> {
        const id = String(params.id || '').trim();
        const name = String(params.name || '').trim();
        const type = String(params.type || '').trim().toUpperCase();
        if (!id) throw new Error('workCenter.id is required.');
        if (!name) throw new Error('workCenter.name is required.');
        if (!type) throw new Error('workCenter.type is required.');

        const lineId = params.lineId ? String(params.lineId).trim() : null;
        const machineIds = Array.isArray(params.machineIds) ? params.machineIds.map(x => String(x).trim()).filter(Boolean) : [];
        const status = params.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
        const scadaTag = String(params.scadaTag || '').trim() || undefined;
        const dailyCapacity = Number.isFinite(Number(params.dailyCapacity)) ? Number(params.dailyCapacity) : undefined;

        if (this.useBackend()) {
            await upsertProductionWorkCenter({
                id,
                name,
                type,
                lineId,
                machineIds,
                status,
                scadaTag: scadaTag || null,
                dailyCapacity: dailyCapacity == null ? null : dailyCapacity,
            });
        } else {
            await this.repo.upsertWorkCenter({
                id,
                name,
                type: type as any,
                lineId,
                machineIds,
                status,
                scadaTag,
                dailyCapacity,
            } as any);
        }

        await causalEngine.publishState({
            id: `MES-WC-${Date.now()}-${id}`,
            eventType: 'WorkCenterUpserted@v1',
            domainId: 'PRODUCTION',
            traceToken: `TRC-MES-WC-${id}`,
            subjectId: id,
            idempotencyKey: `mes:workcenter:upsert:${id}:${status}:${machineIds.join(',')}:${lineId || ''}`,
            decisionOutput: { workCenterId: id, name, type, lineId, machineIds, status, scadaTag, dailyCapacity, actor: String(params.actor || 'SYSTEM') },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED',
        });
    }

    async deleteWorkCenter(id: string): Promise<void> {
        const wid = String(id || '').trim();
        if (!wid) throw new Error('workCenterId is required.');
        if (this.useBackend()) {
            await deleteProductionWorkCenter(wid);
        } else {
            await this.repo.deleteWorkCenter(wid);
        }
        await causalEngine.publishState({
            id: `MES-WC-DEL-${Date.now()}-${wid}`,
            eventType: 'WorkCenterDeleted@v1',
            domainId: 'PRODUCTION',
            traceToken: `TRC-MES-WC-${wid}`,
            subjectId: wid,
            idempotencyKey: `mes:workcenter:delete:${wid}`,
            decisionOutput: { workCenterId: wid },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED',
        });
    }

    async bootstrapWorkCentersFromMachines(params?: { actor?: string }): Promise<number> {
        const machines = this.useBackend()
            ? await this.listMachines()
            : await this.repo.findMachines();
        const lines = this.useBackend()
            ? await this.listLines()
            : await this.repo.findLines();
        const lineById = new Map(lines.map(l => [String(l.id), l]));

        const keyToWc: Map<string, { id: string; name: string; type: string; lineId: string | null; machineIds: string[] }> = new Map();
        for (const m of machines) {
            const mid = String(m.id || '').trim();
            if (!mid) continue;
            const upper = mid.toUpperCase();
            const inferredType =
                upper.includes('CUT') ? 'CUT' :
                upper.includes('SEW') ? 'SEW' :
                'OTHER';
            const lid = String(m.lineId || '').trim() || null;
            const lineName = lid ? (lineById.get(lid)?.name || lid) : 'UNASSIGNED';
            const key = `${lid || 'NONE'}:${inferredType}`;
            const cur = keyToWc.get(key);
            if (cur) {
                cur.machineIds.push(mid);
            } else {
                const id = `WC-${(lid || 'NONE').replace(/[^A-Z0-9\-]/gi, '').toUpperCase()}-${inferredType}`;
                keyToWc.set(key, {
                    id,
                    name: `${lineName} ${inferredType}`,
                    type: inferredType,
                    lineId: lid,
                    machineIds: [mid],
                });
            }
        }

        let created = 0;
        const existing = await this.listWorkCenters();
        const existingIds = new Set(existing.map(w => String(w.id)));
        for (const wc of keyToWc.values()) {
            if (existingIds.has(wc.id)) continue;
            // eslint-disable-next-line no-await-in-loop
            await this.upsertWorkCenter({
                id: wc.id,
                name: wc.name,
                type: wc.type,
                lineId: wc.lineId,
                machineIds: wc.machineIds,
                status: 'ACTIVE',
                actor: String(params?.actor || 'SYSTEM'),
            });
            created += 1;
        }
        return created;
    }

    async listLines(): Promise<Array<{ id: string; name: string; type: string }>> {
        if (this.useBackend()) {
            const rows = await listProductionLines();
            return rows.map(r => ({ id: String(r.id), name: String(r.name), type: String(r.type) }));
        }
        const lines = await this.repo.findLines();
        return lines.map(l => ({ id: String(l.id), name: String(l.name), type: String(l.type) }));
    }

    async listMachines(): Promise<Array<{ id: string; name: string; lineId: string; state: string; dailyCapacity: number }>> {
        if (this.useBackend()) {
            const rows = await listProductionMachines();
            return rows.map(m => ({
                id: String(m.id),
                name: String(m.name),
                lineId: m.lineId ? String(m.lineId) : '',
                state: String(m.state),
                dailyCapacity: Number(m.dailyCapacity || 0),
            }));
        }
        const machines = await this.repo.findMachines();
        return machines.map(m => ({
            id: String(m.id),
            name: String(m.name),
            lineId: String(m.lineId),
            state: String(m.state),
            dailyCapacity: Number(m.dailyCapacity || 0),
        }));
    }

    async assignWorkCenterToMo(params: { moId: string; workCenterId: string; actor?: string }): Promise<void> {
        const moId = String(params.moId || '').trim();
        const workCenterId = String(params.workCenterId || '').trim();
        if (!moId) throw new Error('moId is required.');
        if (!workCenterId) throw new Error('workCenterId is required.');

        const mo = await this.repo.findById(moId);
        if (!mo) throw new Error('MO not found.');

        const wcs = await this.repo.findWorkCenters();
        const wc = wcs.find(w => String(w.id) === workCenterId);
        if (!wc) throw new Error(`Work center not found: ${workCenterId}`);
        if (wc.status !== 'ACTIVE') throw new Error('Work center is not ACTIVE.');

        mo.assignedWorkCenterId = workCenterId;
        // Auto-align line and machine if possible (no navigation side-effects).
        if (wc.lineId) mo.assignedLineId = wc.lineId;
        if (!mo.assignedMachineId && Array.isArray(wc.machineIds) && wc.machineIds.length > 0) {
            mo.assignedMachineId = wc.machineIds[0];
        }
        await this.repo.save(mo);
        await this.persistMoSnapshot(mo);

        const traceToken = this.getTraceTokenForMo(moId);
        await causalEngine.publishState({
            id: `MES-MO-WC-${Date.now()}-${moId}`,
            eventType: 'WorkCenterAssignedToMo@v1',
            domainId: 'PRODUCTION',
            traceToken,
            subjectId: moId,
            idempotencyKey: `mes:mo:assign_workcenter:${moId}:${workCenterId}`,
            decisionOutput: {
                moId,
                workCenterId,
                lineId: wc.lineId || null,
                machineId: mo.assignedMachineId,
                actor: String(params.actor || 'SYSTEM'),
            },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED',
        });
    }

    private getTraceTokenForMo(moId: string): string {
        const history = causalEngine.getFullHistory();
        const seed = history.find(h => h.eventType === 'ProductionTaskCreated@v1' && h.subjectId === moId);
        return seed?.traceToken || `TRC-PROD-${moId}`;
    }

    /**
     * Ensure MASS MOs exist for a Sales Order.
     * Why: Sales "生成工单" should not depend on re-running pre-plan (which can legitimately create 0 MOs if no PRODUCT items).
     */
    async ensureMassMosForSalesOrder(params: {
        orderId: string;
        plannedScaleQty: number;
        dueDateIso: string;
        traceTokenOverride?: string;
        actor?: string;
    }): Promise<{ created: boolean; moIds: string[]; reason?: string }> {
        const orderId = String(params.orderId || '').trim();
        const plannedScaleQty = Math.max(1, Math.floor(Number(params.plannedScaleQty || 0)));
        const dueDateIso = String(params.dueDateIso || '').trim();
        if (!orderId) throw new Error('orderId is required.');
        if (!dueDateIso) throw new Error('dueDateIso is required.');
        const dueDate = new Date(dueDateIso);
        if (!Number.isFinite(dueDate.getTime())) throw new Error('Invalid dueDateIso.');

        const traceToken =
            typeof params.traceTokenOverride === 'string' && params.traceTokenOverride.trim()
                ? params.traceTokenOverride.trim()
                : `TRC-SALES-${orderId}`;

        const existing = this.useBackend()
            ? await listProductionMos({ traceToken, orderId, limit: 200 })
            : (await this.repo.findAll()).filter(m => String(m.master?.styleNo || '').trim() === orderId && m.master?.orderType === 'MASS');
        if (existing.length > 0) {
            const moIds = existing.map((x: any) => x.moId || x.id).filter(Boolean);
            return { created: false, moIds, reason: 'Already exists.' };
        }

        const order = await salesService.getOrderAggregate(orderId);
        if (!order) throw new Error('Order not found.');

        const inv = await inventoryRepo.findAll();
        const invById = new Map(inv.map(i => [i.id, i]));

        const productItems = order.items.filter(it => String(invById.get(it.skuId)?.master?.category || '').toUpperCase() === 'PRODUCT');
        if (productItems.length === 0) {
            return { created: false, moIds: [], reason: 'No PRODUCT items; production not required.' };
        }

        const actor = String(params.actor || 'SYSTEM');

        // Allocate plannedScaleQty across product lines proportionally to order quantities.
        const totalBaseQty = productItems.reduce((s, it) => s + Math.max(1, Math.floor(Number(it.quantity || 1))), 0);
        const moIds: string[] = [];

        for (const it of productItems) {
            const baseQty = Math.max(1, Math.floor(Number(it.quantity || 1)));
            const ratio = baseQty / Math.max(1, totalBaseQty);
            const plannedQty = Math.max(1, Math.ceil(plannedScaleQty * ratio));

            const moId = `MO-MASS-${orderId}-${String(it.skuId).toUpperCase()}-${Date.now().toString().slice(-5)}`.replace(/[^A-Z0-9\-]/g, '').toUpperCase();
            const master = new ProductionMaster(
                moId,
                `Mass plan for ${orderId}`,
                'MASS',
                it.skuId,
                plannedQty,
                0,
                'CREATED',
                'NORMAL',
                dueDate,
                orderId,
                order.master.customerName
            );
            // Seed simple operations so the UI is consistent.
            master.operations = [
                { id: `OP-CUT-${moId}`, name: 'CUT', targetQty: plannedQty, completedQty: 0, orderIndex: 1 },
                { id: `OP-SEW-${moId}`, name: 'SEW', targetQty: plannedQty, completedQty: 0, orderIndex: 2 },
                { id: `OP-QC-${moId}`, name: 'QC', targetQty: plannedQty, completedQty: 0, orderIndex: 3 },
                { id: `OP-PACK-${moId}`, name: 'PACK', targetQty: plannedQty, completedQty: 0, orderIndex: 4 },
            ];

            const agg = new ProductionAggregate(master, {
                accumulatedLaborCost: 0,
                accumulatedMaterialCost: 0,
                overheadAllocated: 0,
                lastAssetUpdate: new Date(),
            });
            await this.repo.save(agg);
            await this.persistMoSnapshot(agg, traceToken);
            moIds.push(moId);

            await causalEngine.publishState({
                id: `PROD-CREATE-${Date.now()}-${moId}`,
                eventType: 'ProductionTaskCreated@v1',
                domainId: 'PRODUCTION',
                traceToken,
                subjectId: moId,
                idempotencyKey: `production:mo:create:${moId}`,
                decisionOutput: { moId, orderId, skuId: it.skuId, plannedQty, dueDate: dueDate.toISOString(), actor },
                confidence: 1.0,
                occurredOn: new Date(),
                status: 'COMMITTED',
            });
        }

        return { created: true, moIds };
    }

    /**
     * Create a MASS MO explicitly from Production module.
     * This is the "production-side create" primitive (no Planning coupling).
     */
    async createMassMoManual(params: {
        orderId?: string;
        skuId: string;
        plannedQty: number;
        dueDateIso: string;
        traceTokenOverride?: string;
        actor?: string;
    }): Promise<{ moId: string }> {
        const orderId = String(params.orderId || '').trim();
        const skuId = String(params.skuId || '').trim();
        const plannedQty = Math.max(1, Math.floor(Number(params.plannedQty || 0)));
        const dueDateIso = String(params.dueDateIso || '').trim();
        if (!skuId) throw new Error('skuId is required.');
        if (!dueDateIso) throw new Error('dueDateIso is required.');
        const dueDate = new Date(dueDateIso);
        if (!Number.isFinite(dueDate.getTime())) throw new Error('Invalid dueDateIso.');

        const traceToken =
            typeof params.traceTokenOverride === 'string' && params.traceTokenOverride.trim()
                ? params.traceTokenOverride.trim()
                : orderId
                  ? `TRC-SALES-${orderId}`
                  : `TRC-PROD-${Date.now()}`;
        const actor = String(params.actor || 'SYSTEM');

        const moId = `MO-MASS-${orderId || 'ADHOC'}-${skuId}-${Date.now().toString().slice(-5)}`
            .toUpperCase()
            .replace(/[^A-Z0-9-]/g, '');

        const order = orderId ? await salesService.getOrderAggregate(orderId) : null;
        const customerName = order?.master?.customerName || '';
        const productName = order ? `Mass plan for ${orderId}` : `Manual MO for ${skuId}`;

        const master = new ProductionMaster(
            moId,
            productName,
            'MASS',
            skuId,
            plannedQty,
            0,
            'CREATED',
            'NORMAL',
            dueDate,
            orderId,
            customerName
        );
        master.operations = [
            { id: `OP-CUT-${moId}`, name: 'CUT', targetQty: plannedQty, completedQty: 0, orderIndex: 1 },
            { id: `OP-SEW-${moId}`, name: 'SEW', targetQty: plannedQty, completedQty: 0, orderIndex: 2 },
            { id: `OP-QC-${moId}`, name: 'QC', targetQty: plannedQty, completedQty: 0, orderIndex: 3 },
            { id: `OP-PACK-${moId}`, name: 'PACK', targetQty: plannedQty, completedQty: 0, orderIndex: 4 },
        ];
        const agg = new ProductionAggregate(master, {
            accumulatedLaborCost: 0,
            accumulatedMaterialCost: 0,
            overheadAllocated: 0,
            lastAssetUpdate: new Date(),
        });
        await this.repo.save(agg);
        await this.persistMoSnapshot(agg, traceToken);

        await causalEngine.publishState({
            id: `PROD-MANUAL-${Date.now()}-${moId}`,
            eventType: 'ProductionTaskCreated@v1',
            domainId: 'PRODUCTION',
            traceToken,
            subjectId: moId,
            idempotencyKey: `production:mo:create_manual:${moId}`,
            decisionOutput: { moId, orderId: orderId || null, skuId, plannedQty, dueDate: dueDate.toISOString(), actor },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED',
        });

        return { moId };
    }

    async issueMaterials(moId: string): Promise<void> {
        const order = await this.repo.findById(moId);
        if (!order) throw new Error('MO not found');

        const traceToken = this.getTraceTokenForMo(moId);
        await skuRegistryService.ensureSku(order.master.skuId);

        // Prefer explicit BOM recipe (MDM) over heuristic BOM selection.
        // Use the MO due date to pick the effective BOM version.
        const recipe = await recipeService.getEffectiveRecipe(
            order.master.skuId,
            (order.master.dueDate ? new Date(order.master.dueDate).toISOString() : new Date().toISOString())
        );
        if (recipe && (!order.bom || order.bom.length === 0)) {
            const inv = await inventoryRepo.findAll();
            const byId = new Map(inv.map(i => [i.id, i]));
            order.bom = recipe.components
                .map(c => {
                    const item = byId.get(c.componentSkuId);
                    const baseQty = Math.max(1, Number((recipe as any).baseQty || 1));
                    const perUnit = c.qtyPerUnit / baseQty;
                    const requiredQty = Math.max(1, Math.floor(perUnit * Math.max(1, Math.floor(order.master.plannedQty))));
                    const available = item?.totalAvailable ?? 0;
                    return {
                        skuId: c.componentSkuId,
                        materialName: item?.master?.name || c.componentSkuId,
                        requiredQty,
                        isReady: available >= requiredQty,
                    };
                });
        }

        // Build a minimal BOM if missing: choose real MATERIAL SKUs from the inventory repository.
        if (!order.bom || order.bom.length === 0) {
            const inv = await inventoryRepo.findAll();
            const materials = inv
                .filter(i => i.master.category === 'MATERIAL')
                .sort((a, b) => b.totalAvailable - a.totalAvailable)
                .slice(0, 2);

            order.bom = materials.map(m => ({
                skuId: m.id,
                materialName: m.master.name,
                requiredQty: Math.max(1, Math.min(Math.floor(order.master.plannedQty), Math.floor(m.totalAvailable))),
                isReady: m.totalAvailable >= Math.max(1, Math.min(Math.floor(order.master.plannedQty), Math.floor(m.totalAvailable))),
            }));
        }

        // Issue remaining quantity per BOM line (idempotent).
        let issuedValue = 0;

        for (const line of order.bom) {
            const invAgg = await inventoryRepo.findById(line.skuId);
            if (!invAgg) continue;
            const alreadyIssued = await inventoryService.getIssuedQtyForMo({ skuId: line.skuId, moId });

            const remaining = Math.max(0, Math.floor(line.requiredQty) - Math.floor(alreadyIssued));
            if (remaining <= 0) {
                line.isReady = true;
                continue;
            }

            await inventoryService.issueToProduction(line.skuId, remaining, moId, traceToken);
            const unitCost = Number(invAgg.master.movingAverageCost) || Number(invAgg.master.standardCost) || 0;
            issuedValue += remaining * unitCost;
            line.isReady = true;
        }

        order.finance.accumulatedMaterialCost += issuedValue;
        order.finance.lastAssetUpdate = new Date();
        if (order.master.status === 'CREATED' || order.master.status === 'SCHEDULED') {
            order.master.status = 'READY';
        }
        await this.repo.save(order);
        await this.persistMoSnapshot(order);

        await causalEngine.publishState({
            id: `PROD-MAT-${Date.now()}`,
            eventType: 'MaterialsIssuedToMo@v1',
            domainId: 'PRODUCTION',
            traceToken,
            subjectId: moId,
            idempotencyKey: `production:mo:issue_materials:${moId}`,
            decisionOutput: {
                moId,
                skuId: order.master.skuId,
                bom: order.bom.map(b => ({ skuId: b.skuId, requiredQty: b.requiredQty })),
                issuedValue,
            },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED',
        });
    }

    async issueMaterialsByLot(params: { moId: string; allocations: Array<{ skuId: string; lotId: string; qty: number }>; actor?: string }): Promise<void> {
        const moId = String(params.moId || '').trim();
        if (!moId) throw new Error('moId is required.');
        const allocations = Array.isArray(params.allocations) ? params.allocations : [];
        if (allocations.length === 0) throw new Error('allocations is required.');

        const order = await this.repo.findById(moId);
        if (!order) throw new Error('MO not found');
        const traceToken = this.getTraceTokenForMo(moId);

        // Ensure BOM exists (same rules as legacy issueMaterials).
        await skuRegistryService.ensureSku(order.master.skuId);
        const recipe = await recipeService.getEffectiveRecipe(
            order.master.skuId,
            (order.master.dueDate ? new Date(order.master.dueDate).toISOString() : new Date().toISOString())
        );
        if (recipe && (!order.bom || order.bom.length === 0)) {
            const inv = await inventoryRepo.findAll();
            const byId = new Map(inv.map(i => [i.id, i]));
            order.bom = recipe.components
                .map(c => {
                    const item = byId.get(c.componentSkuId);
                    const baseQty = Math.max(1, Number((recipe as any).baseQty || 1));
                    const perUnit = c.qtyPerUnit / baseQty;
                    const requiredQty = Math.max(1, Math.floor(perUnit * Math.max(1, Math.floor(order.master.plannedQty))));
                    const available = item?.totalAvailable ?? 0;
                    return {
                        skuId: c.componentSkuId,
                        materialName: item?.master?.name || c.componentSkuId,
                        requiredQty,
                        isReady: available >= requiredQty,
                    };
                });
        }
        if (!order.bom || order.bom.length === 0) {
            throw new Error('MO has no BOM. Maintain recipe/BOM first.');
        }

        // Validate allocations against remaining required qty (idempotent with inventory movements).
        const bomBySku = new Map(order.bom.map(b => [String(b.skuId), b]));
        const plannedBySku = new Map<string, number>();
        const normalizedAllocations = allocations.map(a => ({
            skuId: String(a.skuId || '').trim(),
            lotId: String(a.lotId || '').trim(),
            qty: Math.floor(Number(a.qty)),
        }));

        for (const a of normalizedAllocations) {
            if (!a.skuId) throw new Error('Allocation skuId is required.');
            if (!a.lotId) throw new Error('Allocation lotId is required.');
            if (!Number.isFinite(a.qty) || a.qty <= 0) throw new Error('Allocation qty must be a positive integer.');
            if (!bomBySku.has(a.skuId)) throw new Error(`SKU not in BOM: ${a.skuId}`);
            plannedBySku.set(a.skuId, (plannedBySku.get(a.skuId) || 0) + a.qty);
        }

        for (const [skuId, plannedQty] of plannedBySku.entries()) {
            const alreadyIssued = await inventoryService.getIssuedQtyForMo({ skuId, moId });
            const required = Math.max(0, Math.floor(Number(bomBySku.get(skuId)?.requiredQty || 0)));
            const remaining = Math.max(0, required - Math.floor(alreadyIssued));
            if (plannedQty > remaining) {
                throw new Error(`Planned issue exceeds remaining required. SKU=${skuId}, remaining=${remaining}, planned=${plannedQty}.`);
            }
        }

        // Execute lot issues.
        let issuedValue = 0;
        const lotEvidence: Array<{ skuId: string; lotId: string; locationId: string; qty: number; unitCostSnapshot: number }> = [];
        for (const a of normalizedAllocations) {
            // eslint-disable-next-line no-await-in-loop
            const res = await inventoryService.issueToProductionFromLot({
                skuId: a.skuId,
                qty: a.qty,
                moId,
                lotId: a.lotId,
                traceTokenOverride: traceToken,
            });
            issuedValue += a.qty * (Number(res.unitCostSnapshot) || 0);
            lotEvidence.push({ skuId: a.skuId, lotId: res.lotId, locationId: res.locationId, qty: a.qty, unitCostSnapshot: Number(res.unitCostSnapshot) || 0 });
        }

        // Update BOM readiness based on new issued totals.
        for (const line of order.bom) {
            const alreadyIssued = await inventoryService.getIssuedQtyForMo({ skuId: line.skuId, moId });
            line.isReady = Math.floor(alreadyIssued) >= Math.floor(Number(line.requiredQty) || 0);
        }

        order.finance.accumulatedMaterialCost += issuedValue;
        order.finance.lastAssetUpdate = new Date();
        if (order.master.status === 'CREATED' || order.master.status === 'SCHEDULED') {
            order.master.status = 'READY';
        }
        await this.repo.save(order);
        await this.persistMoSnapshot(order);

        const signature = lotEvidence
            .slice()
            .sort((a, b) => `${a.skuId}:${a.lotId}`.localeCompare(`${b.skuId}:${b.lotId}`))
            .map(x => `${x.skuId}:${x.lotId}:${x.qty}`)
            .join('|');

        await causalEngine.publishState({
            id: `PROD-MAT-${Date.now()}`,
            eventType: 'MaterialsIssuedToMo@v1',
            domainId: 'PRODUCTION',
            traceToken,
            subjectId: moId,
            idempotencyKey: `production:mo:issue_materials_by_lot:${moId}:${signature}`,
            decisionOutput: {
                moId,
                skuId: order.master.skuId,
                bom: order.bom.map(b => ({ skuId: b.skuId, requiredQty: b.requiredQty })),
                issuedValue,
                lotAllocations: lotEvidence,
                actor: String(params.actor || 'SYSTEM'),
            },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED',
        });
    }

    async completeOperation(moId: string, workerId: string, assetId: string, qty: number): Promise<void> {
        const order = await this.repo.findById(moId);
        if (!order) throw new Error("MO not found");

        const traceToken = this.getTraceTokenForMo(moId);
        const uniqueSuffix = Math.random().toString(36).substring(2, 8);

        // Update MO status (in-memory) and publish a causal pulse.
        const completedQty = Math.max(0, Math.floor(qty));
        order.master.completedQty += completedQty;
        order.master.status = order.master.completedQty >= order.master.plannedQty ? 'COMPLETED' : 'WIP';

        // Update operation progress (vector-state observable).
        // Rule: advance the earliest operation that still has remaining targetQty.
        if (Array.isArray(order.master.operations) && order.master.operations.length > 0) {
            const op = order.master.operations.find(o => Number(o.completedQty || 0) < Number(o.targetQty || 0)) || order.master.operations[order.master.operations.length - 1];
            if (op) {
                op.completedQty = Math.min(Number(op.targetQty || 0), Number(op.completedQty || 0) + completedQty);
            }
        }

        // WIP cost allocation: explainable labor + overhead absorption.
        const complexity = (order.method?.complexity || 'NORMAL') as WipComplexity;
        const policy = await wipAllocationPolicyService.getPolicy();
        const pieceRate = policy.pieceRateCny[complexity] ?? 2.45;
        const laborCost = completedQty * pieceRate;
        const asset = String(assetId || '').toUpperCase();
        const assetFactor =
            asset.includes('CUT') ? policy.assetFactor.CUT :
            asset.includes('SEW') ? policy.assetFactor.SEW :
            policy.assetFactor.OTHER;
        const overhead = this.getOverheadRate({
            complexity,
            assetId,
            baseRate: policy.overheadBaseRateOnLabor[complexity] ?? 0.35,
            assetFactor,
        });
        const overheadCost = laborCost * overhead.rate;
        order.finance.accumulatedLaborCost += laborCost;
        order.finance.overheadAllocated += overheadCost;
        order.finance.lastAssetUpdate = new Date();
        await this.repo.save(order);
        await this.persistMoSnapshot(order);

        await causalEngine.publishState({
            id: `PULSE-PROD-${Date.now()}-${uniqueSuffix}`,
            eventType: 'ProcessCompleted@v1',
            domainId: 'PRODUCTION',
            traceToken,
            subjectId: moId,
            idempotencyKey: `production:mo:complete:${moId}:${qty}:${workerId}:${assetId}`,
            decisionOutput: {
                moId,
                skuId: order.master.skuId,
                workerId,
                assetId,
                qty: completedQty,
                workDateIso: new Date().toISOString().slice(0, 10),
                fpy: 1.0,
                laborCost,
                overheadCost,
                allocation: {
                    policyVersion: policy.version,
                    labor: { pieceRate, basis: `PIECE_RATE(complexity=${complexity})` },
                    overhead: { rate: overhead.rate, baseRate: policy.overheadBaseRateOnLabor[complexity], assetFactor, basis: overhead.basis },
                },
            },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED',
            policyVersion: 'IE-STD-V1'
        });

        // Emit an explicit operation progress pulse for causal replay / state table vector step.
        if (Array.isArray(order.master.operations) && order.master.operations.length > 0) {
            const ops = order.master.operations.map(o => ({ id: o.id, name: o.name, targetQty: o.targetQty, completedQty: o.completedQty, orderIndex: o.orderIndex }));
            await causalEngine.publishState({
                id: `PROD-OP-${Date.now()}-${uniqueSuffix}`,
                eventType: 'ProductionOperationProgressed@v1',
                domainId: 'PRODUCTION',
                traceToken,
                subjectId: moId,
                idempotencyKey: `production:mo:op_progress:${moId}:${uniqueSuffix}`,
                decisionOutput: {
                    moId,
                    skuId: order.master.skuId,
                    completedQty,
                    operations: ops,
                    totalPlannedQty: order.master.plannedQty,
                    totalCompletedQty: order.master.completedQty,
                },
                confidence: 1.0,
                occurredOn: new Date(),
                status: 'COMMITTED',
            });
        }

        // IMPORTANT:
        // Do NOT auto-putaway here. Putaway must be explicitly confirmed after completion.
    }

    async confirmPutaway(moId: string): Promise<void> {
        const order = await this.repo.findById(moId);
        if (!order) throw new Error('MO not found');
        const traceToken = this.getTraceTokenForMo(moId);

        if (order.master.status !== 'COMPLETED' || order.master.completedQty < order.master.plannedQty) {
            throw new Error('Cannot put away: production is not confirmed complete.');
        }

        const alreadyPutaway = Number(order.putawayQty || 0);
        const remaining = Math.max(0, Math.floor(Number(order.master.completedQty) - alreadyPutaway));
        if (remaining <= 0) return;

        const totalWip =
            Number(order.finance.accumulatedMaterialCost) +
            Number(order.finance.accumulatedLaborCost) +
            Number(order.finance.overheadAllocated);
        const unitCost = totalWip > 0 ? totalWip / Math.max(1, Math.floor(order.master.completedQty)) : 0;

        await inventoryService.putawayFromProduction(order.master.skuId, remaining, unitCost, moId, traceToken);
        order.putawayQty = alreadyPutaway + remaining;
        await this.repo.save(order);
        await this.persistMoSnapshot(order);

        await causalEngine.publishState({
            id: `PROD-PUTAWAY-${Date.now()}`,
            eventType: 'FinishedGoodsPutawayConfirmed@v1',
            domainId: 'PRODUCTION',
            traceToken,
            subjectId: moId,
            idempotencyKey: `production:mo:putaway:${moId}:${order.putawayQty}`,
            decisionOutput: {
                moId,
                skuId: order.master.skuId,
                putawayQty: remaining,
                totalPutawayQty: order.putawayQty,
                unitCost,
            },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED',
        });
    }

    async outsourceMo(params: { moId: string; vendorId: string; etaIso: string; note?: string }): Promise<void> {
        const moId = String(params.moId || '').trim();
        const vendorId = String(params.vendorId || '').trim();
        if (!moId) throw new Error('moId is required.');
        if (!vendorId) throw new Error('vendorId is required.');

        const order = await this.repo.findById(moId);
        if (!order) throw new Error('MO not found');

        const vendor = await supplierRepo.findById(vendorId);
        const vendorName = vendor?.master?.name || vendorId;
        const eta = new Date(params.etaIso);
        const traceToken = this.getTraceTokenForMo(moId);

        order.outsourcing = {
            mode: 'OUTSOURCED',
            vendorId,
            vendorName,
            eta: Number.isFinite(eta.getTime()) ? eta : undefined,
            note: String(params.note || '').trim() || undefined,
            status: 'PLANNED',
        };
        if (order.master.status !== 'COMPLETED') order.master.status = 'PAUSED';
        await this.repo.save(order);
        await this.persistMoSnapshot(order);

        await causalEngine.publishState({
            id: `PROD-OUTSOURCE-${Date.now()}`,
            eventType: 'ProductionOutsourced@v1',
            domainId: 'PRODUCTION',
            traceToken,
            subjectId: moId,
            idempotencyKey: `production:mo:outsource:${moId}:${vendorId}`,
            decisionOutput: {
                moId,
                skuId: order.master.skuId,
                vendorId,
                vendorName,
                etaIso: Number.isFinite(eta.getTime()) ? eta.toISOString() : undefined,
                note: String(params.note || '').trim() || undefined,
            },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED',
        });
    }

    async confirmOutsourcedDelivery(params: { moId: string; deliveredQty: number; unitCost?: number }): Promise<void> {
        const moId = String(params.moId || '').trim();
        if (!moId) throw new Error('moId is required.');
        const order = await this.repo.findById(moId);
        if (!order) throw new Error('MO not found');

        if (!order.outsourcing || order.outsourcing.mode !== 'OUTSOURCED') {
            throw new Error('This MO is not outsourced.');
        }

        const traceToken = this.getTraceTokenForMo(moId);
        const deliveredQty = Math.max(0, Math.floor(Number(params.deliveredQty || 0)));
        if (deliveredQty <= 0) throw new Error('deliveredQty must be > 0.');

        order.master.completedQty = Math.min(order.master.plannedQty, order.master.completedQty + deliveredQty);
        if (order.master.completedQty >= order.master.plannedQty) {
            order.master.status = 'COMPLETED';
            order.outsourcing.status = 'DELIVERED';
        } else {
            order.outsourcing.status = 'IN_TRANSIT';
        }
        await this.repo.save(order);
        await this.persistMoSnapshot(order);

        await causalEngine.publishState({
            id: `PROD-OUT-DELIV-${Date.now()}`,
            eventType: 'OutsourcedProductionDelivered@v1',
            domainId: 'PRODUCTION',
            traceToken,
            subjectId: moId,
            idempotencyKey: `production:mo:outsource_delivery:${moId}:${deliveredQty}`,
            decisionOutput: {
                moId,
                skuId: order.master.skuId,
                deliveredQty,
                totalCompletedQty: order.master.completedQty,
                unitCost: Number.isFinite(Number(params.unitCost)) ? Number(params.unitCost) : undefined,
                vendorId: order.outsourcing.vendorId,
                vendorName: order.outsourcing.vendorName,
            },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED',
        });
    }

    // Fix: Added assignWorker method
    async assignWorker(orderId: string, workerId: string): Promise<void> {
        const order = await this.repo.findById(orderId);
        if (order) {
            order.assignedWorkerId = workerId;
            await this.repo.save(order);
            await this.persistMoSnapshot(order);
        }
    }

    // Fix: Added getQuadContext method
    async getQuadContext(): Promise<any> {
        const orders = await this.repo.findAll();
        return {
            domain: 'PRODUCTION',
            aggregates: orders.map(o => ({
                master: o.master,
                business: o.method,
                state: o.domainEvents,
                extension: { assignedMachine: o.assignedMachineId }
            }))
        };
    }

    async getAllOrdersRaw() { return await this.repo.findAll(); }
}

export const productionService = new ProductionService();
