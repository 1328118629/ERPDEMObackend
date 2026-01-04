import { salesRepo } from '../../infrastructure/SalesRepo';
import { productionRepo } from '../../infrastructure/ProductionRepo';
import { procurementRepo } from '../../infrastructure/ProcurementRepo';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';
import { supplierRepo } from '../../infrastructure/SupplierRepo';
import { designService } from '../../application/DesignService';
import { customerService } from '../../application/CustomerService';
import { logisticsModuleService } from '../../application/LogisticsModuleService';
import { planningService } from '../../application/PlanningService';
import { financeRepo } from '../../infrastructure/FinanceRepo';
import { qualityService } from '../../application/QualityService';
import { GlobalSearchDoc, GlobalSearchLoadResult, GlobalSearchScopeId } from './globalSearchTypes';

function nowIso(): string {
    return new Date().toISOString();
}

function safeText(v: unknown): string {
    return String(v ?? '').replace(/\s+/g, ' ').trim();
}

function buildSearchText(parts: unknown[]): string {
    return parts.map(safeText).filter(Boolean).join(' • ');
}

export async function loadGlobalSearchScope(scopeId: GlobalSearchScopeId): Promise<GlobalSearchLoadResult> {
    if (scopeId === 'sales') {
        const orders = await salesRepo.findAll();
        const docs: GlobalSearchDoc[] = orders.map((o) => ({
            scopeId,
            kind: 'order',
            id: o.id,
            title: o.id,
            subtitle: `${safeText(o.master.customerName)} • ${safeText(o.master.platform)} • ¥${Number(o.master.totalAmount || 0).toLocaleString()}`,
            searchText: buildSearchText([o.id, o.master.platformOrderId, o.master.platform, o.master.storeName, o.master.customerName, o.master.status]),
            action: {
                moduleId: 'sales',
                focus: {
                    focusOrderId: o.id,
                    focusTraceToken: `TRC-SALES-${o.id}`,
                },
            },
        }));
        return { scopeId, docs, loadedAtIso: nowIso() };
    }

    if (scopeId === 'production') {
        const mos = await productionRepo.findAll();
        const docs: GlobalSearchDoc[] = mos.map((m) => ({
            scopeId,
            kind: 'mo',
            id: m.id,
            title: m.id,
            subtitle: `${safeText(m.master.productName)} • ${safeText(m.master.status)} • due ${String(m.master.dueDate || '').slice(0, 10)}`,
            searchText: buildSearchText([m.id, m.master.productName, m.master.skuId, m.master.styleNo, m.master.customerName, m.master.status]),
            action: {
                moduleId: 'production',
                focus: {
                    focusMoId: m.id,
                    focusOrderId: safeText(m.master.styleNo),
                },
            },
        }));
        return { scopeId, docs, loadedAtIso: nowIso() };
    }

    if (scopeId === 'procurement') {
        const pos = await procurementRepo.findAll();
        const reqs = await procurementRepo.findPendingRequirements();
        const poDocs: GlobalSearchDoc[] = pos.map((po) => ({
            scopeId,
            kind: 'po',
            id: po.id,
            title: po.id,
            subtitle: `${safeText(po.master.supplierName)} • ${safeText(po.master.status)} • ¥${Number(po.master.totalAmount || 0).toLocaleString()}`,
            searchText: buildSearchText([po.id, po.master.supplierId, po.master.supplierName, po.master.status, po.master.totalAmount]),
            action: {
                moduleId: 'procurement',
                focus: {
                    focusPoId: po.id,
                },
            },
        }));

        const reqDocs: GlobalSearchDoc[] = reqs.map((r: any) => ({
            scopeId,
            kind: 'sku',
            id: String(r.id || ''),
            title: `REQ ${String(r.id || '')}`,
            subtitle: `${safeText(r.skuName)} • ${safeText(r.skuId)} • qty ${Number(r.requiredQty || 0)}`,
            searchText: buildSearchText([r.id, r.skuId, r.skuName, r.sourceOrderId, r.traceToken, r.suggestedSupplierName, r.urgency]),
            action: {
                moduleId: 'procurement',
                focus: {
                    focusOrderId: safeText(r.sourceOrderId),
                    focusTraceToken: safeText(r.traceToken),
                },
            },
        }));

        return { scopeId, docs: [...poDocs, ...reqDocs], loadedAtIso: nowIso() };
    }

    if (scopeId === 'inventory') {
        const items = await inventoryRepo.findAll();
        const docs: GlobalSearchDoc[] = items.map((it) => ({
            scopeId,
            kind: 'sku',
            id: it.id,
            title: it.id,
            subtitle: `${safeText(it.master.name)} • ${safeText(it.master.category)} • ATP ${Number((it as any).totalAvailable ?? 0)}`,
            searchText: buildSearchText([it.id, it.master.name, it.master.category, it.master.subCategory, it.master.uom]),
            action: {
                moduleId: 'inventory',
                focus: {
                    focusSkuId: it.id,
                },
            },
        }));
        return { scopeId, docs, loadedAtIso: nowIso() };
    }

    if (scopeId === 'supplier') {
        const list = await supplierRepo.findAll();
        const docs: GlobalSearchDoc[] = list.map((s: any) => ({
            scopeId,
            kind: 'supplier',
            id: s.id,
            title: s.id,
            subtitle: `${safeText(s.master.name)} • ${safeText(s.master.category)} • ${safeText(s.master.contact)}`,
            searchText: buildSearchText([s.id, s.master.name, s.master.type, s.master.category, s.master.contact, s.master.phone]),
            action: {
                moduleId: 'supplier',
                focus: {
                    focusSupplierId: s.id,
                },
            },
        }));
        return { scopeId, docs, loadedAtIso: nowIso() };
    }

    if (scopeId === 'design') {
        const matrix = await designService.getMatrix();
        const docs: GlobalSearchDoc[] = (matrix || []).map((d: any) => ({
            scopeId,
            kind: 'design_style',
            id: String(d.id || ''),
            title: String(d.id || ''),
            subtitle: `${safeText(d.master?.name)} • ${safeText(d.master?.status || '')}`,
            searchText: buildSearchText([d.id, d.master?.name, d.master?.status, d.master?.customerName, d.master?.season]),
            action: {
                moduleId: 'design',
                focus: {
                    focusDesignId: String(d.id || '').trim(),
                },
            },
        }));
        return { scopeId, docs, loadedAtIso: nowIso() };
    }

    if (scopeId === 'customer') {
        const customers = await customerService.listCustomers();
        const docs: GlobalSearchDoc[] = (customers || []).map((c: any) => ({
            scopeId,
            kind: 'customer',
            id: String(c.id || ''),
            title: String(c.master?.name || c.id || ''),
            subtitle: `${safeText(c.id)} • tier ${safeText(c.biz?.tier)} • openAR ¥${Number(c.state?.openAr || 0).toLocaleString()}`,
            searchText: buildSearchText([c.id, c.master?.name, c.master?.status, c.biz?.tier, c.biz?.creditLimit, c.state?.openAr]),
            action: {
                moduleId: 'customer',
                focus: {
                    focusCustomerId: String(c.id || '').trim(),
                },
            },
        }));
        return { scopeId, docs, loadedAtIso: nowIso() };
    }

    if (scopeId === 'logistics') {
        const rows = await logisticsModuleService.getDashboardView();
        const docs: GlobalSearchDoc[] = (rows || []).map((d: any) => {
            const links = d?.contextLinks || {};
            return {
                scopeId,
                kind: 'shipment',
                id: String(d.id || ''),
                title: String(d.id || d.orderId || 'SHIPMENT'),
                subtitle: `${safeText(d.currentStatus || d.master?.status || '')} • ${safeText(d.origin)} → ${safeText(d.destination)}`,
                searchText: buildSearchText([
                    d.id,
                    d.orderId,
                    d.trackingId,
                    d.origin,
                    d.destination,
                    d.currentStatus,
                    links.procurementId,
                    links.supplierId,
                    links.financeVoucherId,
                    links.inventoryReason,
                ]),
                action: {
                    moduleId: 'logistics',
                    focus: {
                        focusOrderId: safeText(d.orderId),
                        focusPoId: safeText(links.procurementId),
                        focusSupplierId: safeText(links.supplierId),
                        focusTraceToken: safeText(links.traceToken),
                    },
                },
            } as GlobalSearchDoc;
        });
        return { scopeId, docs, loadedAtIso: nowIso() };
    }

    if (scopeId === 'planning') {
        const plan = await planningService.getActivePlan();
        if (!plan) return { scopeId, docs: [], loadedAtIso: nowIso() };
        const docs: GlobalSearchDoc[] = [
            {
                scopeId,
                kind: 'plan',
                id: String(plan.id || ''),
                title: String(plan.master?.code || plan.id || ''),
                subtitle: `${safeText(plan.master?.status)} • budget ¥${Number(plan.master?.totalBudget || 0).toLocaleString()}`,
                searchText: buildSearchText([plan.id, plan.master?.code, plan.master?.status, plan.master?.totalBudget]),
                action: { moduleId: 'planning', focus: {} },
            },
        ];
        return { scopeId, docs, loadedAtIso: nowIso() };
    }

    if (scopeId === 'finance') {
        const fin = await financeRepo.getFiscalPeriod('FY2024-LIVE');
        const tickets = Array.isArray((fin as any).tickets) ? (fin as any).tickets : [];
        const ledger = Array.isArray((fin as any).ledger) ? (fin as any).ledger : [];
        const ticketDocs: GlobalSearchDoc[] = tickets.map((t: any) => ({
            scopeId,
            kind: 'governance_ticket',
            id: String(t.id || ''),
            title: String(t.id || ''),
            subtitle: `${safeText(t.status)} • ${safeText(t.triggerLogId)}`,
            searchText: buildSearchText([t.id, t.status, t.triggerLogId, t.description]),
            action: { moduleId: 'finance', focus: {} },
        }));
        const ledgerDocs: GlobalSearchDoc[] = ledger.slice(0, 400).map((e: any) => ({
            scopeId,
            kind: 'ledger_entry',
            id: String(e.id || ''),
            title: String(e.account || e.id || ''),
            subtitle: `${safeText(e.direction)} ¥${Number(e.amount || 0).toLocaleString()} • ${safeText(e.traceToken)}`,
            searchText: buildSearchText([e.id, e.account, e.direction, e.amount, e.status, e.description, e.traceToken]),
            action: { moduleId: 'finance', focus: { focusTraceToken: safeText(e.traceToken) } },
        }));
        return { scopeId, docs: [...ticketDocs, ...ledgerDocs], loadedAtIso: nowIso() };
    }

    if (scopeId === 'quality') {
        const rows = await qualityService.getDashboard();
        const docs: GlobalSearchDoc[] = (rows || []).map((q: any) => ({
            scopeId,
            kind: 'quality_inspection',
            id: String(q.id || ''),
            title: String(q.id || ''),
            subtitle: `${safeText(q.master?.type)} • ${safeText(q.master?.status)} • ${safeText(q.master?.orderId)} • ${safeText(q.master?.skuId)}`,
            searchText: buildSearchText([q.id, q.master?.type, q.master?.status, q.master?.orderId, q.master?.skuId]),
            action: {
                moduleId: 'quality',
                focus: {
                    focusOrderId: safeText(q.master?.orderId),
                    focusSkuId: safeText(q.master?.skuId),
                },
            },
        }));
        return { scopeId, docs, loadedAtIso: nowIso() };
    }

    return { scopeId, docs: [], loadedAtIso: nowIso() };
}


