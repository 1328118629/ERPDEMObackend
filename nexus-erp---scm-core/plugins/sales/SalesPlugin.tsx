
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Button, Badge, AIInsightBadge, SearchInput } from '../../ui/components/SharedUI';
import { salesService, OrderCockpitRow } from '../../application/SalesService';
import { causalEngine } from '../../core/CausalEngine';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';
import { customerService } from '../../application/CustomerService';
import { governanceNoteService } from '../../application/GovernanceNoteService';
import { orderPrePlanService, OrderPrePlanResult } from '../../application/OrderPrePlanService';
import { orderLifecycleService, OrderVectorState } from '../../application/OrderLifecycleService';
import { financeService } from '../../application/FinanceService';
import { procurementService } from '../../application/ProcurementService';
import { recipeService } from '../../application/RecipeService';
import { productionService } from '../../application/ProductionService';
import { setFocusContext } from '../../ui/interaction/FocusContext';
import { clearFocusContext, getFocusContext } from '../../ui/interaction/FocusContext';
import { useUiActionRunner } from '../../ui/interaction/useUiActionRunner';
import { inventoryService } from '../../application/InventoryService';
import { isInventoryBackendEnabled } from '../../application/services/InventoryApi';
import { rankQuickSearch } from '../../ui/search/quickSearch';
import { useModal } from '../../ui/modal/ModalContext';
import { listLedgerEntriesByTrace } from '../../application/services/ReadSideApi';
import { listProductionMos } from '../../application/services/ProductionApi';

type DrawerTab = 'OVERVIEW' | 'PRODUCTION' | 'MATERIALS' | 'FINANCE' | 'TRACE';
type CenterId = 'production' | 'procurement' | 'design' | 'planning';

function safeJsonParse<T>(s: string, fallback: T): T {
    try {
        return JSON.parse(s) as T;
    } catch {
        return fallback;
    }
}

function toIso(d: any): string {
    try {
        return new Date(d).toISOString();
    } catch {
        return new Date().toISOString();
    }
}

async function computeProcurementTargetsFromOrder(params: {
    orderAgg: any;
    dueDateIso: string;
    inventoryItems: any[];
}): Promise<Array<{ skuId: string; shortageQty: number; uom: string }>> {
    const invById = new Map<string, any>((params.inventoryItems || []).map((i: any) => [String(i.id), i]));
    const dueDateIso = String(params.dueDateIso || '').trim();
    const dueDate = new Date(dueDateIso);
    if (!Number.isFinite(dueDate.getTime())) throw new Error('Invalid dueDateIso.');

    const orderItems = Array.isArray(params.orderAgg?.items) ? params.orderAgg.items : [];
    const productItems = orderItems.filter((it: any) => String(invById.get(String(it.skuId))?.master?.category || '').toUpperCase() === 'PRODUCT');
    if (productItems.length === 0) return [];

    const componentRequired = new Map<string, { requiredQty: number; uom: string }>();
    for (const it of productItems) {
        const skuId = String(it.skuId || '').trim();
        const qty = Math.max(1, Math.floor(Number(it.quantity || 1)));
        const recipe = await recipeService.getEffectiveRecipe(skuId, dueDate.toISOString());
        if (!recipe) {
            throw new Error(`Missing BOM for product SKU: ${skuId}`);
        }
        const baseQty = Math.max(1, Number((recipe as any).baseQty || 1));
        for (const c of recipe.components) {
            const perUnit = Number(c.qtyPerUnit || 0) / baseQty;
            const req = perUnit * qty;
            if (!Number.isFinite(req) || req <= 0) continue;
            const inv = invById.get(c.componentSkuId);
            const uom = String(inv?.master?.uom || 'PCS');
            const prev = componentRequired.get(c.componentSkuId);
            componentRequired.set(c.componentSkuId, { requiredQty: (prev?.requiredQty || 0) + req, uom: prev?.uom || uom });
        }
    }

    const out: Array<{ skuId: string; shortageQty: number; uom: string }> = [];
    for (const [skuId, v] of componentRequired.entries()) {
        const inv = invById.get(skuId);
        const available = Number(inv?.totalAvailable) || 0;
        const shortage = Math.max(0, v.requiredQty - available);
        if (shortage > 0) out.push({ skuId, shortageQty: shortage, uom: v.uom });
    }
    return out.sort((a, b) => b.shortageQty - a.shortageQty);
}

const FinanceLedgerLines: React.FC<{ traceToken: string }> = ({ traceToken }) => {
    const [rows, setRows] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            if (!traceToken) {
                setRows([]);
                setLoading(false);
                return;
            }
            setLoading(true);
            try {
                const linked = await listLedgerEntriesByTrace(traceToken, 80);
                if (!cancelled) setRows(linked.slice(0, 60));
            } catch {
                if (!cancelled) setRows([]);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        load();
        return () => {
            cancelled = true;
        };
    }, [traceToken]);

    if (loading) return <div className="mt-3 text-sm font-bold text-slate-400">Loading ledger...</div>;
    if (rows.length === 0) return <div className="mt-3 text-sm font-bold text-slate-400">No ledger entries yet.</div>;

    return (
        <div className="mt-4 space-y-2">
            {rows.map((e) => (
                <div key={e.id} className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        <div className="text-[11px] font-mono text-slate-800 truncate">{e.account}</div>
                        <div className="text-[10px] font-mono text-slate-400 truncate">
                            {toIso(e.entryDate || Date.now()).slice(0, 19)} - {e.ruleVersionId} - trigger={e.triggerEventId}
                        </div>
                    </div>
                    <div className="shrink-0 text-right">
                        <div className="text-[10px] font-black text-slate-600">{e.direction}</div>
                        <div className="text-[11px] font-black text-slate-900">CNY {Number(e.amount || 0).toLocaleString()}</div>
                    </div>
                </div>
            ))}
        </div>
    );
};

const SalesCockpitView: React.FC<{ onNavigate?: (moduleId: string) => void }> = ({ onNavigate }) => {
    const { openFormModal, openNodeModal } = useModal();
    const [orders, setOrders] = useState<OrderCockpitRow[]>([]);
    const [skus, setSkus] = useState<any[]>([]);
    const [customers, setCustomers] = useState<{ label: string; value: string }[]>([]);
    // BOM creation UI is hosted in the global modal (single-instance).
    const [bomDraftProductSkuId, setBomDraftProductSkuId] = useState<string>('');
    const [bomDraftBaseQty, setBomDraftBaseQty] = useState<number>(1);
    const [bomDraftEffectiveFromIso, setBomDraftEffectiveFromIso] = useState<string>(() => new Date().toISOString().slice(0, 10));
    const [bomDraftEffectiveToIso, setBomDraftEffectiveToIso] = useState<string>('');
    const [bomDraftComponents, setBomDraftComponents] = useState<Array<{ componentSkuId: string; qtyPerUnit: number }>>([
        { componentSkuId: '', qtyPerUnit: 1 },
    ]);
    const openBomBuilderModal = () => {
        openNodeModal(({ close }) => (
            <div className="fixed inset-0 z-[250] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4">
                <div className="bg-white rounded-[3.5rem] w-full max-w-2xl shadow-3xl overflow-hidden border border-slate-100">
                    <header className="px-10 py-10 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                        <div>
                            <h2 className="text-3xl font-black text-slate-900 tracking-tighter uppercase">Create BOM</h2>
                            <p className="text-[10px] font-black text-slate-400 mt-2 uppercase tracking-[0.2em] italic">
                                Create a versioned BOM for the missing PRODUCT SKU.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={close}
                            className="w-12 h-12 rounded-full hover:bg-slate-200 flex items-center justify-center text-slate-300 text-2xl transition-all"
                            aria-label="Close"
                        >
                            ✕
                        </button>
                    </header>
                    <div className="p-10 space-y-6 max-h-[60vh] overflow-y-auto custom-scrollbar">
                        <div>
                            <div className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-2">Product SKU *</div>
                            <select
                                value={bomDraftProductSkuId}
                                onChange={(e) => setBomDraftProductSkuId(e.target.value)}
                                className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all appearance-none cursor-pointer"
                            >
                                <option value="">Click to select…</option>
                                {designRecipeCheck.missingSkuIds.map((skuId) => (
                                    <option key={skuId} value={skuId}>
                                        {skuId}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <div className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-2">Base Qty *</div>
                                <input
                                    type="number"
                                    min="1"
                                    step="1"
                                    value={bomDraftBaseQty}
                                    onChange={(e) => setBomDraftBaseQty(Math.max(1, Math.floor(Number(e.target.value))))}
                                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                                />
                            </div>
                            <div>
                                <div className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-2">Effective From *</div>
                                <input
                                    type="date"
                                    value={bomDraftEffectiveFromIso}
                                    onChange={(e) => setBomDraftEffectiveFromIso(e.target.value)}
                                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                                />
                            </div>
                            <div>
                                <div className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-2">Effective To</div>
                                <input
                                    type="date"
                                    value={bomDraftEffectiveToIso}
                                    onChange={(e) => setBomDraftEffectiveToIso(e.target.value)}
                                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                                />
                            </div>
                        </div>
                        <div>
                            <div className="flex items-end justify-between">
                                <div className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-2">Components *</div>
                                <Button
                                    variant="outline"
                                    className="h-10 px-4 rounded-2xl font-black uppercase text-[10px]"
                                    onClick={() => setBomDraftComponents((prev) => [...prev, { componentSkuId: '', qtyPerUnit: 1 }])}
                                >
                                    + Add
                                </Button>
                            </div>
                            <div className="space-y-3">
                                {bomDraftComponents.map((row, idx) => (
                                    <div key={idx} className="grid grid-cols-12 gap-3 items-center">
                                        <div className="col-span-12 md:col-span-7">
                                            <select
                                                value={row.componentSkuId}
                                                onChange={(e) => {
                                                    const next = [...bomDraftComponents];
                                                    next[idx] = { ...next[idx], componentSkuId: e.target.value };
                                                    setBomDraftComponents(next);
                                                }}
                                                className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all appearance-none cursor-pointer"
                                            >
                                                <option value="">Click to select…</option>
                                                {inventoryItems
                                                    .filter((x: any) => ['MATERIAL', 'ACCESSORY'].includes(String(x?.master?.category || '').toUpperCase()))
                                                    .map((x: any) => (
                                                        <option key={x.id} value={x.id}>
                                                            {x.master.name} • {x.id}
                                                        </option>
                                                    ))}
                                            </select>
                                        </div>
                                        <div className="col-span-10 md:col-span-4">
                                            <input
                                                type="number"
                                                step="0.001"
                                                value={row.qtyPerUnit}
                                                onChange={(e) => {
                                                    const v = Number(e.target.value);
                                                    const next = [...bomDraftComponents];
                                                    next[idx] = { ...next[idx], qtyPerUnit: Number.isFinite(v) ? v : 0 };
                                                    setBomDraftComponents(next);
                                                }}
                                                className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                                            />
                                        </div>
                                        <div className="col-span-2 md:col-span-1 flex justify-end">
                                            <button
                                                type="button"
                                                onClick={() => setBomDraftComponents((prev) => prev.filter((_, i) => i !== idx))}
                                                className="w-10 h-10 rounded-2xl border border-slate-200 bg-white hover:border-slate-900 transition-colors text-slate-500"
                                                aria-label="Remove component"
                                            >
                                                ✕
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                    <footer className="px-10 py-8 border-t border-slate-100 bg-white flex items-center justify-between gap-4">
                        <button
                            type="button"
                            onClick={close}
                            className="flex-1 h-16 rounded-2xl font-black uppercase text-xs tracking-widest bg-white border border-slate-200 text-slate-400 hover:bg-slate-50 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={async () => {
                                try {
                                    const skuId = String(bomDraftProductSkuId || '').trim();
                                    if (!skuId) throw new Error('Product SKU is required.');
                                    const baseQty = Math.max(1, Math.floor(Number(bomDraftBaseQty || 1)));
                                    const components = bomDraftComponents
                                        .map((c) => ({ componentSkuId: String(c.componentSkuId || '').trim(), qtyPerUnit: Number(c.qtyPerUnit || 0) }))
                                        .filter((c) => c.componentSkuId && Number.isFinite(c.qtyPerUnit) && c.qtyPerUnit > 0);
                                    if (components.length === 0) throw new Error('At least one component is required.');

                                    await recipeService.upsertRecipe({
                                        productSkuId: skuId,
                                        baseQty,
                                        components,
                                        effectiveFromIso: bomDraftEffectiveFromIso,
                                        effectiveToIso: bomDraftEffectiveToIso ? bomDraftEffectiveToIso : null,
                                        actor: 'ADMIN',
                                        activate: true,
                                    });
                                    close();
                                    setActionInfo(`BOM created for ${skuId}`);
                                    if (selectedOrderId) await loadDrawerData(selectedOrderId);
                                } catch (e: any) {
                                    setActionError(e?.message || 'Failed to create BOM.');
                                }
                            }}
                            className="flex-[2] h-16 bg-slate-900 text-white rounded-2xl font-black uppercase text-xs tracking-[0.3em] shadow-2xl hover:scale-[1.02] active:scale-95 transition-all"
                        >
                            Confirm
                        </button>
                    </footer>
                </div>
            </div>
        ));
    };

    const [loading, setLoading] = useState(true);
    const [actionError, setActionError] = useState<string | null>(null);
    const [actionInfo, setActionInfo] = useState<string | null>(null);
    const [orderBlockNoteDraft, setOrderBlockNoteDraft] = useState<string>('');
    const [blockedOrderId, setBlockedOrderId] = useState<string | null>(null);
    const [blockedTraceToken, setBlockedTraceToken] = useState<string>('');
    const [prePlanDraftQty, setPrePlanDraftQty] = useState<number>(100);
    const [prePlanDraftDueDate, setPrePlanDraftDueDate] = useState<string>(() => {
        const d = new Date(Date.now() + 86400000 * 14);
        return d.toISOString().slice(0, 10);
    });
    const [prePlanResult, setPrePlanResult] = useState<OrderPrePlanResult | null>(null);
    const [orderVector, setOrderVector] = useState<OrderVectorState | null>(null);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [drawerTab, setDrawerTab] = useState<DrawerTab>('OVERVIEW');
    const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
    const [selectedOrderAgg, setSelectedOrderAgg] = useState<any | null>(null);
    const [relatedMos, setRelatedMos] = useState<any[]>([]);
    const [inventoryItems, setInventoryItems] = useState<any[]>([]);
    const [hasExistingPos, setHasExistingPos] = useState<boolean>(false);
    const [pendingProcReqCount, setPendingProcReqCount] = useState<number>(0);
    const [orderFinanceData, setOrderFinanceData] = useState<{ revenue: number; cogs: number; profit: number; entries: any[] } | null>(null);
    const [executionDetailStepId, setExecutionDetailStepId] = useState<'planning' | 'design' | 'procurement' | 'production' | 'finance' | null>(null);
    const [designRecipeCheck, setDesignRecipeCheck] = useState<{ checked: boolean; missingSkuIds: string[] }>({ checked: false, missingSkuIds: [] });
    const [showShipLots, setShowShipLots] = useState(false);
    const [shipLotsBySku, setShipLotsBySku] = useState<Record<string, Array<{ id: string; locationId: string; qtyOnHand: number; receivedAtIso: string }>>>({});
    const [shipDraft, setShipDraft] = useState<Array<{ skuId: string; lotId: string; qty: number }>>([]);
    const [orderQuery, setOrderQuery] = useState('');
    const [focusConsumed, setFocusConsumed] = useState(false);

    const UI_TEXT = {
        PREPLAN_TITLE: '打样 → 预估规模 → 物料/工期预案',
        PREPLAN_RUN: '生成预案',
        PREPLAN_QTY: '预估大货规模',
        PREPLAN_DUE: '目标交期',
        PREPLAN_PROC_SUGGEST: '采购建议',
        STATE_TITLE: '状态联动 (StateLog)',
        ACTION_APPROVE_SAMPLE: '样衣核准',
        ACTION_EVAL_KITTING: '评估齐套性',
        ACTION_START_MASS: '启动大货生产',
        DRAWER_TITLE: '订单详情',
        TAB_OVERVIEW: '概览',
        TAB_PRODUCTION: '生产',
        TAB_MATERIALS: '物料/采购',
        TAB_FINANCE: '财务',
        TAB_TRACE: 'Trace',
        CLOSE: '关闭',
        NEXT_STEPS: '下一步',
        GO_PRODUCTION: '去生产中心',
        GO_PROCUREMENT: '去采购中心',
        GO_DESIGN: '去设计中心',
        GO_PLANNING: '去计划中心',
        GO_TRACE: '去联动中枢',
        CENTER_PROGRESS: '五个中心进度',
        GENERATE_DOCS: '生成单据',
        VIEW_PROGRESS: '查看进度',
        VIEW_DETAIL: '查看详情',
        GO_TO_MODULE: '前往模块',
        EMPTY: '暂无数据',
        GENERATE_FINANCE_DOC: '生成财务单',
        SHIP_BY_LOT_TITLE: '按批次发货',
        SHIP_CONFIRM: '确认发货',
        SHIP_CANCEL: '取消',
        LOT: 'Lot',
        QTY: 'Qty',
        ADD_LOT: 'Add lot',
        STEP_PLANNING: '1. 计划',
        STEP_DESIGN: '2. 设计',
        STEP_PROCUREMENT: '3. 采购',
        STEP_PRODUCTION: '4. 生产',
        STEP_FINANCE: '5. 财务',
        SEARCH: 'Search',
        SEARCH_PLACEHOLDER: 'Search by order id / customer / platform…',
    } as const;

    const refresh = async () => {
        setLoading(true);
        const [data, invItems] = await Promise.all([
            salesService.getCockpitView(),
            isInventoryBackendEnabled() ? inventoryService.getAllItems() : inventoryRepo.findAll()
        ]);
        setOrders(data);
        setInventoryItems(invItems);
        // Sales orders should sell PRODUCT SKUs (not raw materials).
        setSkus(
            invItems
                .filter((i: any) => String(i?.master?.category || '').toUpperCase() === 'PRODUCT')
                .map((i: any) => ({ label: `${i.master.name} • ${i.id}`, value: i.id }))
        );
        const cs = await customerService.listCustomers();
        setCustomers(cs.map(c => ({ label: `${c.master.name} • ${c.id} (limit ¥${c.biz.creditLimit.toLocaleString()})`, value: c.id })));
        setLoading(false);
    };

    useEffect(() => { refresh(); const t = setInterval(refresh, 5000); return () => clearInterval(t); }, []);

    useEffect(() => {
        if (focusConsumed) return;
        if (orders.length === 0) return;
        const ctx = getFocusContext();
        const orderId = String((ctx as any).focusOrderId || '').trim();
        if (!orderId) return;
        const exists = orders.some((o) => o.id === orderId);
        setOrderQuery(orderId);
        if (exists) {
            openDrawerForOrder(orderId).catch(() => {});
        }
        clearFocusContext(['focusOrderId', 'focusTraceToken']);
        setFocusConsumed(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orders.length, focusConsumed]);

    const visibleOrders = useMemo(() => {
        const q = orderQuery.trim();
        if (!q) return orders;
        return rankQuickSearch(
            orders,
            q,
            (o) => `${o.id} ${o.customer?.name || ''} ${o.platform || ''} ${o.platformId || ''} ${o.fulfillment?.status || ''}`,
            { limit: orders.length }
        ).map((h) => h.item);
    }, [orders, orderQuery]);

    const loadDrawerData = React.useCallback(async (orderId: string) => {
        const agg = await salesService.getOrderAggregate(orderId);
        setSelectedOrderAgg(agg);

        const fromLocal = window.localStorage.getItem('nexus:focusTraceToken') || '';
        const orderTraceToken = fromLocal || `TRC-SALES-${orderId}`;

        try {
            const mos = await listProductionMos({ traceToken: orderTraceToken, orderId, limit: 50 });
            const rel = mos.map((mo) => ({
                id: mo.moId,
                master: {
                    status: mo.status || 'CREATED',
                    plannedQty: Number(mo.plannedQty || 0),
                    completedQty: Number(mo.completedQty || 0),
                    orderType: 'MASS',
                    skuId: mo.skuId || '',
                },
                assignedMachineId: null,
            })).sort((a, b) => {
                const ao = a.master.orderType === 'MASS' ? 0 : 1;
                const bo = b.master.orderType === 'MASS' ? 0 : 1;
                return ao - bo;
            });
            setRelatedMos(rel);
        } catch {
            setRelatedMos([]);
        }

        const vec = await orderLifecycleService.getOrderVectorState({ orderId });
        setOrderVector(vec);

        // Check if PO exists for this order
        try {
            const reqs = await procurementService.listPendingRequirements();
            const relatedReqs = reqs.filter(r =>
                String((r as any).sourceOrderId || '').trim() === orderId &&
                String((r as any).traceToken || '').trim() === orderTraceToken
            );
            const hasPo = relatedReqs.some(r => String((r as any).linkedPoId || '').trim());
            setHasExistingPos(hasPo);
            setPendingProcReqCount(relatedReqs.filter(r => !String((r as any).linkedPoId || '').trim()).length);
        } catch {
            setHasExistingPos(false);
            setPendingProcReqCount(0);
        }

        // Load finance data for this order
        try {
            const orderEntries = await listLedgerEntriesByTrace(orderTraceToken, 200);
            const revenue = orderEntries
                .filter(e => e.account === 'SALES_REVENUE' && e.direction === 'CR')
                .reduce((sum, e) => sum + e.amount, 0);
            const cogs = orderEntries
                .filter(e => e.account === 'COST_OF_GOODS_SOLD' && e.direction === 'DR')
                .reduce((sum, e) => sum + e.amount, 0);
            const profit = revenue - cogs;

            setOrderFinanceData({ revenue, cogs, profit, entries: orderEntries.slice(0, 50) });
        } catch (e) {
            console.error('Failed to load finance data:', e);
            setOrderFinanceData({ revenue: 0, cogs: 0, profit: 0, entries: [] });
        }
    }, []);

const selectedTraceToken = useMemo(() => {
        if (!selectedOrderId) return '';
        const fromLocal = window.localStorage.getItem('nexus:focusTraceToken') || '';
        return fromLocal || `TRC-SALES-${selectedOrderId}`;
    }, [selectedOrderId]);

    const goToModule = React.useCallback((moduleId: string) => {
        if (selectedOrderId) {
            setFocusContext({
                focusOrderId: selectedOrderId,
                focusTraceToken: selectedTraceToken || `TRC-SALES-${selectedOrderId}`,
            });
        }
        onNavigate?.(moduleId);
        setDrawerOpen(false);
    }, [selectedOrderId, selectedTraceToken, onNavigate]);

    const uiAction = useUiActionRunner();
    const openShipLots = async (orderId: string) => {
        const orderAgg = await salesService.getOrderAggregate(orderId);
        if (!orderAgg) throw new Error('Order not found.');
        const requiredBySku = new Map<string, number>();
        for (const line of orderAgg.items || []) {
            const skuId = String(line.skuId || '').trim();
            const qty = Math.max(1, Math.floor(Number(line.quantity || 0)));
            requiredBySku.set(skuId, (requiredBySku.get(skuId) || 0) + qty);
        }

        const lotsBySku: Record<string, Array<{ id: string; locationId: string; qtyOnHand: number; receivedAtIso: string }>> = {};
        for (const [skuId] of requiredBySku.entries()) {
            // eslint-disable-next-line no-await-in-loop
            const lots = await inventoryService.listLots({ skuId, limit: 200 });
            lotsBySku[skuId] = (lots || [])
                .filter((x: any) => Number(x.qtyOnHand || 0) > 0)
                .sort((a: any, b: any) => new Date(a.receivedAt).getTime() - new Date(b.receivedAt).getTime())
                .map((x: any) => ({
                    id: String(x.id),
                    locationId: String(x.locationId),
                    qtyOnHand: Number(x.qtyOnHand || 0),
                    receivedAtIso: new Date(x.receivedAt).toISOString(),
                }));
        }
        setShipLotsBySku(lotsBySku);

        const draft: Array<{ skuId: string; lotId: string; qty: number }> = [];
        for (const [skuId, req] of requiredBySku.entries()) {
            const options = lotsBySku[skuId] || [];
            if (options.length === 0) throw new Error(`No available lots for SKU ${skuId}.`);
            let remaining = req;
            for (const lot of options) {
                if (remaining <= 0) break;
                const take = Math.min(remaining, Math.floor(Number(lot.qtyOnHand || 0)));
                if (take <= 0) continue;
                draft.push({ skuId, lotId: lot.id, qty: take });
                remaining -= take;
            }
            if (remaining > 0) throw new Error(`Insufficient lot qty for SKU ${skuId}. Required=${req}.`);
        }
        setShipDraft(draft);
        setShowShipLots(true);
    };

    const savedPrePlanSnapshot = useMemo(() => {
        if (!selectedOrderAgg?.extension?.strategySnapshot) return null;
        const snap = safeJsonParse<any>(String(selectedOrderAgg.extension.strategySnapshot || '{}'), {});
        return snap.orderPrePlan || null;
    }, [selectedOrderAgg?.extension?.strategySnapshot]);

    const drawerProcurementSuggestions = useMemo(() => {
        const fromSnap = savedPrePlanSnapshot?.procurement?.suggestions;
        if (Array.isArray(fromSnap)) return fromSnap;
        const fromLastRun = prePlanResult?.procurement?.suggestions;
        if (Array.isArray(fromLastRun)) return fromLastRun;
        return [];
    }, [savedPrePlanSnapshot, prePlanResult]);

    const drawerMaterialLines = useMemo(() => {
        const fromSnap = savedPrePlanSnapshot?.materials?.lines;
        if (Array.isArray(fromSnap)) return fromSnap;
        const fromLastRun = prePlanResult?.materials?.lines;
        if (Array.isArray(fromLastRun)) return fromLastRun;
        return [];
    }, [savedPrePlanSnapshot, prePlanResult]);

    const drawerMissingRecipeSkuIds = useMemo(() => {
        const fromSnap = savedPrePlanSnapshot?.materials?.missingRecipeSkuIds;
        if (Array.isArray(fromSnap)) return fromSnap;
        const fromLastRun = prePlanResult?.materials?.missingRecipeSkuIds;
        if (Array.isArray(fromLastRun)) return fromLastRun;
        return [];
    }, [savedPrePlanSnapshot, prePlanResult]);

    const procurementMini = useMemo(() => {
        const orderId = String(selectedOrderId || '').trim();
        const traceToken = String(selectedTraceToken || '').trim();
        if (!orderId || !traceToken) {
            return { stage: 'NONE', req: 0, pending: 0, linked: 0, logs: [] as any[] };
        }

        const history = causalEngine.getFullHistory();
        const logs = history
            .filter(h => String(h.traceToken || '').trim() === traceToken)
            .filter(h => {
                const et = String(h.eventType || '');
                if (et === 'OrderProcurementStateUpdated@v1') return true;
                if (et.startsWith('PurchaseRequest')) return true;
                if (et === 'LogisticsBookingSuggested@v1') return true;
                if (et === 'ShipmentDelivered@v1') return true;
                return false;
            })
            .sort((a, b) => new Date(a.occurredOn).getTime() - new Date(b.occurredOn).getTime());

        const latestCoord = logs.filter(l => String(l.eventType || '') === 'OrderProcurementStateUpdated@v1').slice(-1)[0] as any;
        const req = Number(latestCoord?.decisionOutput?.requestCount || 0);
        const pending = Number(latestCoord?.decisionOutput?.pendingRequestCount || 0) || Number(pendingProcReqCount || 0);
        const linked = Number(latestCoord?.decisionOutput?.linkedRequestCount || 0) || (hasExistingPos ? 1 : 0);

        const hasReq = logs.some(l => String(l.eventType || '').startsWith('PurchaseRequestSubmitted'));
        const hasLinked = logs.some(l => String(l.eventType || '') === 'PurchaseRequestLinkedToPo@v1') || hasExistingPos;
        const hasLogistics = logs.some(l => String(l.eventType || '') === 'LogisticsBookingSuggested@v1');
        const hasDelivered = logs.some(l => String(l.eventType || '') === 'ShipmentDelivered@v1');

        const stage = hasDelivered ? 'DELIVERED' : hasLogistics ? 'LOGISTICS' : hasLinked ? 'PO_CREATED' : hasReq ? 'REQ_SENT' : 'NONE';
        return { stage, req, pending, linked, logs: logs.slice(-3).reverse() };
    }, [selectedOrderId, selectedTraceToken, pendingProcReqCount, hasExistingPos]);

    const drawerTraceRows = useMemo(() => {
        if (!selectedTraceToken) return [];
        return causalEngine.getTraceChain(selectedTraceToken).slice(-80);
    }, [selectedTraceToken]);

    // Status联动的 compact chips 已移除：详情统一放到“订单执行流程”里按步骤查看。

    const filteredMissingRecipeSkuIds = useMemo(() => {
        // Defensive: older snapshots might contain MATERIAL SKUs here.
        // We only surface missing recipe warnings for PRODUCT.
        const ids = drawerMissingRecipeSkuIds || [];
        if (ids.length === 0) return [];
        return ids.filter((skuId: string) => {
            const inv = inventoryItems.find(i => i.id === skuId);
            const cat = String(inv?.master?.category || '').toUpperCase();
            return cat === 'PRODUCT';
        });
    }, [drawerMissingRecipeSkuIds, inventoryItems]);

    // Design(BOM) readiness is evaluated directly from the versioned recipe registry,
    // independent from Planning(pre-plan). This prevents "planning => design auto-green".
    useEffect(() => {
        if (!drawerOpen || !selectedOrderAgg) {
            setDesignRecipeCheck({ checked: false, missingSkuIds: [] });
            return;
        }
        let cancelled = false;
        (async () => {
            try {
                const dueDateIso = String(prePlanDraftDueDate || '').trim() || new Date(Date.now() + 86400000 * 14).toISOString().slice(0, 10);
                const invById = new Map<string, any>(inventoryItems.map((i: any) => [i.id, i]));
                const productSkuIds = (selectedOrderAgg.items || [])
                    .map((it: any) => String(it.skuId || '').trim())
                    .filter((skuId: string) => skuId && String((invById.get(skuId) as any)?.master?.category || '').toUpperCase() === 'PRODUCT');
                if (productSkuIds.length === 0) {
                    if (!cancelled) setDesignRecipeCheck({ checked: true, missingSkuIds: [] });
                    return;
                }
                const results = await Promise.all(productSkuIds.map(async (skuId: string) => ({ skuId, r: await recipeService.getEffectiveRecipe(skuId, dueDateIso) })));
                const missing = results.filter(x => !x.r).map(x => x.skuId);
                if (!cancelled) setDesignRecipeCheck({ checked: true, missingSkuIds: missing });
            } catch {
                if (!cancelled) setDesignRecipeCheck({ checked: false, missingSkuIds: [] });
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [drawerOpen, selectedOrderAgg, inventoryItems, prePlanDraftDueDate]);

    // Memoize centers array to avoid React hooks inconsistency
    const centers = useMemo(() => {
        if (!selectedOrderId) return [];
        
        const hasPrePlan = Boolean(savedPrePlanSnapshot?.planId || savedPrePlanSnapshot?.createdAt);
        const recipeEvaluated = designRecipeCheck.checked;
        const hasMissingRecipe = recipeEvaluated ? designRecipeCheck.missingSkuIds.length > 0 : false;
        const hasMo = relatedMos.length > 0;
        const hasRecipe = recipeEvaluated ? !hasMissingRecipe : false;
        const procurementBlocked = recipeEvaluated && hasMissingRecipe;

        return [
            {
                id: 'design' as CenterId,
                title: UI_TEXT.GO_DESIGN,
                badge: !recipeEvaluated ? 'UNKNOWN' : (hasMissingRecipe ? 'TODO' : 'OK'),
                hint: !recipeEvaluated ? 'Recipe not checked yet' : (hasMissingRecipe ? `Missing recipes: ${designRecipeCheck.missingSkuIds.length}` : 'Recipe OK'),
                isCreated: hasRecipe,
                buttonText: hasRecipe ? UI_TEXT.VIEW_DETAIL : '生成配方',
                onAction: async () => {
                    // Create BOM in-place for missing PRODUCT SKUs (real action, not a placeholder).
                    setBomDraftProductSkuId(designRecipeCheck.missingSkuIds[0] || '');
                    setBomDraftBaseQty(1);
                    setBomDraftEffectiveFromIso(new Date().toISOString().slice(0, 10));
                    setBomDraftEffectiveToIso('');
                    setBomDraftComponents([{ componentSkuId: '', qtyPerUnit: 1 }]);
                    openBomBuilderModal();
                },
            },
            {
                id: 'planning' as CenterId,
                title: UI_TEXT.GO_PLANNING,
                badge: hasPrePlan ? 'OK' : 'TODO',
                hint: hasPrePlan ? '已生成预案' : '未生成预案',
                isCreated: hasPrePlan,
                buttonText: hasPrePlan ? UI_TEXT.VIEW_DETAIL : '生成预案',
                onAction: async () => {
                    if (hasPrePlan) return;
                    if (!selectedOrderId) return;
                    try {
                        const qty = prePlanDraftQty > 0 ? prePlanDraftQty : 100;
                        const dueDate = prePlanDraftDueDate || new Date(Date.now() + 86400000 * 14).toISOString().slice(0, 10);
                        const res = await orderPrePlanService.runPrePlan({
                            orderId: selectedOrderId,
                            plannedScaleQty: qty,
                            dueDateIso: dueDate,
                            traceTokenOverride: selectedTraceToken,
                            mode: 'PLAN_ONLY',
                        });
                        setPrePlanResult(res);
                        await loadDrawerData(selectedOrderId);
                        setActionInfo(`预案已生成：${res.planId} • MO=${res.productionScale.massMoIds.length} • 采购建议=${res.procurement.suggestions.length}`);
                    } catch (e: any) {
                        setActionError(e?.message || `生成预案失败: ${e?.message || '未知错误'}`);
                        console.error('Pre-plan error:', e);
                    }
                },
            },
            {
                id: 'procurement' as CenterId,
                title: UI_TEXT.GO_PROCUREMENT,
                badge: procurementBlocked
                    ? 'TODO'
                    : (pendingProcReqCount > 0 || hasExistingPos)
                        ? 'OK'
                        : (drawerProcurementSuggestions.length > 0 ? 'TODO' : (drawerMaterialLines.some((l: any) => Number(l.shortageQty) > 0) ? 'TODO' : 'OK')),
                hint: procurementBlocked
                    ? 'Blocked: missing BOM, cannot compute procurement'
                    : (pendingProcReqCount > 0)
                    ? `采购申请已送达（${pendingProcReqCount} 条）`
                    : (hasExistingPos ? '采购单已生成' : (drawerProcurementSuggestions.length > 0 ? `待发送采购申请：${drawerProcurementSuggestions.length} 条` : '暂无采购建议')),
                isCreated: !procurementBlocked && (pendingProcReqCount > 0 || hasExistingPos),
                buttonText: (pendingProcReqCount > 0 || hasExistingPos) ? UI_TEXT.VIEW_DETAIL : (procurementBlocked ? '去生成配方' : '发送采购申请'),
                onAction: async () => {
                    if (pendingProcReqCount > 0 || hasExistingPos) return;
                    if (procurementBlocked) {
                        setExecutionDetailStepId('design');
                        openBomBuilderModal();
                        return;
                    }
                        // 未创建：发送采购申请到采购中心，由采购人员补全并创建 PO
                        if (!selectedOrderId) return;
                        try {
                            const orderTraceToken = selectedTraceToken || `TRC-SALES-${selectedOrderId}`;
                            const existingReqs = await procurementService.listPendingRequirements();
                            const existingKeys = new Set<string>(
                                existingReqs
                                    .filter((r: any) => String(r.sourceOrderId || '').trim() === selectedOrderId && String(r.traceToken || '').trim() === orderTraceToken)
                                    .map((r: any) => `${r.skuId}:${String(r.suggestedSupplierId || '')}:${new Date(r.requiredDate).toISOString().slice(0, 10)}`)
                            );

                            let created = 0;
                            let skipped = 0;
                            const shortageLines = drawerMaterialLines.filter((l: any) => Number(l.shortageQty) > 0);
                            const orderAggForCompute = selectedOrderAgg;
                            let computedFromBom: Array<{ skuId: string; shortageQty: number; uom: string; note?: string }> = [];
                            if (drawerProcurementSuggestions.length === 0 && shortageLines.length === 0) {
                                // Compute directly from order BOM + inventory (no pre-plan dependency).
                                computedFromBom = await computeProcurementTargetsFromOrder({
                                    orderAgg: orderAggForCompute,
                                    dueDateIso: prePlanDraftDueDate || new Date(Date.now() + 86400000 * 14).toISOString().slice(0, 10),
                                    inventoryItems,
                                });
                                if (computedFromBom.length === 0) {
                                    const fallbackItems = Array.isArray(orderAggForCompute?.items) ? orderAggForCompute.items : [];
                                    computedFromBom = fallbackItems
                                        .filter((it: any) => String(it?.skuId || '').trim())
                                        .slice(0, 10)
                                        .map((it: any) => ({
                                            skuId: String(it.skuId || '').trim(),
                                            shortageQty: Math.max(1, Math.ceil(Number(it.quantity) || 1)),
                                            uom: 'Pcs',
                                            note: 'Manual review: BOM missing',
                                        }));
                                    if (computedFromBom.length === 0) {
                                        setActionInfo('Procurement request queued: no shortage/BOM, awaiting review.');
                                        return;
                                    }
                                }
                            }

                            // Prefer suggestions (with supplier/eta), fallback to shortage lines.
                            const targets = drawerProcurementSuggestions.length > 0
                                ? drawerProcurementSuggestions.slice(0, 10).map((s: any) => ({
                                    skuId: s.componentSkuId,
                                    qty: s.recommendedQty,
                                    requiredDateIso: s.etaIso,
                                    urgency: 'HIGH',
                                    supplierId: s.supplierId,
                                    supplierName: s.supplierName,
                                    note: s.reason,
                                  }))
                                : (shortageLines.length > 0 ? shortageLines.slice(0, 10).map((l: any) => ({
                                    skuId: l.componentSkuId,
                                    qty: Math.max(1, Math.ceil(Number(l.shortageQty) || 0)),
                                    requiredDateIso: new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10),
                                    urgency: 'NORMAL',
                                    supplierId: '',
                                    supplierName: '',
                                    note: `Shortage=${l.shortageQty} ${l.uom}`,
                                  })) : computedFromBom.slice(0, 10).map((x) => ({
                                    skuId: x.skuId,
                                    qty: Math.max(1, Math.ceil(Number(x.shortageQty) || 0)),
                                    requiredDateIso: new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10),
                                    urgency: 'NORMAL',
                                    supplierId: '',
                                    supplierName: '',
                                    note: x.note || `Shortage=${Math.round(x.shortageQty * 1000) / 1000} ${x.uom}`,
                                  })));

                            for (const t of targets) {
                                const key = `${t.skuId}:${String(t.supplierId || '')}:${String(t.requiredDateIso || '').slice(0, 10)}`;
                                if (existingKeys.has(key)) { skipped++; continue; }
                                await procurementService.submitRequirement({
                                    sourceOrderId: selectedOrderId,
                                    skuId: t.skuId,
                                    requiredQty: t.qty,
                                    requiredDateIso: t.requiredDateIso,
                                    urgency: t.urgency,
                                    suggestedSupplierId: t.supplierId,
                                    suggestedSupplierName: t.supplierName,
                                    traceTokenOverride: orderTraceToken,
                                    note: t.note,
                                } as any);
                                created++;
                                existingKeys.add(key);
                            }
                            await loadDrawerData(selectedOrderId);
                            if (created > 0) setActionInfo(`Procurement requests sent: ${created} (pending review)${skipped > 0 ? ` (skipped ${skipped} existing)` : ''}`);
                            else setActionInfo(`Procurement requests already exist (pending review).`);
                        } catch (e: any) {
                            setActionError(e?.message || '发送采购申请失败');
                        }
                },
            },
            {
                id: 'production' as CenterId,
                title: UI_TEXT.GO_PRODUCTION,
                badge: hasMo ? 'IN_PROGRESS' : 'TODO',
                hint: hasMo ? `关联工单：${relatedMos.length}` : '暂无工单',
                isCreated: hasMo,
                buttonText: hasMo ? UI_TEXT.VIEW_DETAIL : '生成工单',
                onAction: async () => {
                    if (hasMo) return;
                    // Create production MO inside Sales drawer (fast path), but the canonical view is still Production module.
                    if (!selectedOrderId) return;
                    openFormModal({
                        title: 'Create production MO (MASS)',
                        subtitle: `Order: ${selectedOrderId}`,
                        fields: [
                            {
                                name: 'skuId',
                                label: 'Product SKU',
                                type: 'select',
                                required: true,
                                options: (selectedOrderAgg?.items || [])
                                    .map((it: any) => String(it.skuId || '').trim())
                                    .filter(Boolean)
                                    .map((skuId: string) => ({ label: skuId, value: skuId })),
                                defaultValue: String((selectedOrderAgg?.items || [])[0]?.skuId || '').trim(),
                            },
                            { name: 'qty', label: 'Planned qty', type: 'number', required: true, defaultValue: prePlanDraftQty || 100 },
                            {
                                name: 'dueDate',
                                label: 'Due date',
                                type: 'date',
                                required: true,
                                defaultValue: prePlanDraftDueDate || new Date(Date.now() + 86400000 * 14).toISOString().slice(0, 10),
                            },
                        ],
                        submitLabel: 'Create',
                        onSubmit: async (val) => {
                            try {
                                const skuId = String(val.skuId || '').trim();
                                const qty = Math.max(1, Math.floor(Number(val.qty || 0)));
                                const dueDate = String(val.dueDate || '').trim();
                                if (!skuId) throw new Error('skuId is required.');
                                if (!dueDate) throw new Error('dueDate is required.');
                                const r = await productionService.createMassMoManual({
                                    orderId: selectedOrderId,
                                    skuId,
                                    plannedQty: qty,
                                    dueDateIso: dueDate,
                                    traceTokenOverride: selectedTraceToken || `TRC-SALES-${selectedOrderId}`,
                                    actor: 'SYSTEM',
                                });
                                await loadDrawerData(selectedOrderId);
                                setActionInfo(`MO created: ${r.moId}`);
                            } catch (e: any) {
                                setActionError(e?.message || 'Failed to create MO.');
                            }
                        },
                    });
                },
            },
        ];
    }, [
        selectedOrderId,
        savedPrePlanSnapshot,
        designRecipeCheck,
        relatedMos,
        drawerProcurementSuggestions,
        selectedTraceToken,
        prePlanDraftQty,
        prePlanDraftDueDate,
        hasExistingPos,
        pendingProcReqCount,
        goToModule,
        loadDrawerData,
        drawerMaterialLines,
    ]);

    useEffect(() => {
        if (!drawerOpen) return;
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setDrawerOpen(false);
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [drawerOpen]);

    // Keep the drawer status in sync with other modules (e.g., PO deleted in Procurement).
    useEffect(() => {
        if (!drawerOpen || !selectedOrderId) return;
        const t = setInterval(() => {
            loadDrawerData(selectedOrderId).catch(() => {});
        }, 2500);
        return () => clearInterval(t);
    }, [drawerOpen, selectedOrderId, loadDrawerData]);

    const openDrawerForOrder = async (orderId: string) => {
        setSelectedOrderId(orderId);
        setDrawerTab('OVERVIEW');
        setDrawerOpen(true);
        setActionError(null);
        setActionInfo(null);
        setPrePlanResult(null);
        await loadDrawerData(orderId);
    };

    // Do not auto-restore last tab from localStorage.
    // Why: it creates surprising jumps (e.g. after Finance posting users report landing in TRACE).

    return (
        <div className="space-y-12 animate-in fade-in pb-32">
            {actionInfo && (
                <Card className="p-6 bg-emerald-50 border border-emerald-200 rounded-[2rem]">
                    <div className="flex items-start justify-between gap-6">
                        <div>
                            <div className="text-[10px] font-black text-emerald-700 uppercase tracking-widest">已完成</div>
                            <div className="mt-2 text-xs font-mono text-emerald-800 break-words">{actionInfo}</div>
                        </div>
                        <Button variant="ghost" className="h-10 px-5 rounded-xl font-black text-[9px] uppercase" onClick={() => setActionInfo(null)}>
                            清除
                        </Button>
                    </div>
                </Card>
            )}
            {actionError && (
                <Card className="p-6 bg-rose-50 border border-rose-200 rounded-[2rem]">
                    <div className="flex items-start justify-between gap-6">
                        <div>
                            <div className="text-[10px] font-black text-rose-700 uppercase tracking-widest">操作失败</div>
                            <div className="mt-2 text-xs font-mono text-rose-800 break-words">{actionError}</div>
                            <div className="mt-2 text-[10px] font-bold text-rose-700">提示：这是运行时失败（不是编译）。请看上面的错误原因。</div>
                        </div>
                        <Button variant="ghost" className="h-10 px-5 rounded-xl font-black text-[9px] uppercase" onClick={() => setActionError(null)}>
                            清除
                        </Button>
                    </div>
                </Card>
            )}
            {/* BOM builder is hosted by ModalProvider via openNodeModal(). */}

            {/* Note: Sales forms open via global ModalProvider (single instance). */}

            {/* MO creation moved to Production module */}

            {blockedOrderId && actionError && actionError.toLowerCase().includes('blocked') && (
                <Card className="p-6 bg-amber-50 border border-amber-200 rounded-[2rem]">
                    <div className="flex items-start justify-between gap-6">
                        <div>
                            <div className="text-[10px] font-black text-amber-700 uppercase tracking-widest">Order blocked</div>
                            <div className="mt-2 text-xs font-mono text-amber-900 break-words">{actionError}</div>
                            <div className="mt-2 text-[10px] font-bold text-slate-600">
                                Write a debug note (Extension table) so the governance decision is traceable.
                            </div>
                        </div>
                        <div className="flex gap-2">
                            <Button variant="outline" className="h-10 px-5 rounded-xl text-[10px] font-black uppercase bg-white" onClick={() => { setBlockedOrderId(null); setOrderBlockNoteDraft(''); }}>
                                Dismiss
                            </Button>
                            <Button
                                className="h-10 px-5 rounded-xl text-[10px] font-black uppercase"
                                onClick={async () => {
                                    await governanceNoteService.addDebugNote({
                                        triggerEventId: `SALES-FULFILL-BLOCK-${blockedOrderId}`,
                                        subjectId: blockedOrderId,
                                        traceToken: blockedTraceToken || `TRC-SALES-${blockedOrderId}`,
                                        note: orderBlockNoteDraft,
                                    });
                                    setBlockedOrderId(null);
                                    setOrderBlockNoteDraft('');
                                }}
                            >
                                Save note
                            </Button>
                        </div>
                    </div>
                    <textarea
                        value={orderBlockNoteDraft}
                        onChange={(e) => setOrderBlockNoteDraft(e.target.value)}
                        className="mt-4 w-full min-h-[110px] rounded-2xl border border-amber-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                    />
                </Card>
            )}

            <header className="flex justify-between items-end px-4">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase leading-none italic underline decoration-indigo-600 decoration-8 underline-offset-[12px]">订单价值透析 (SD)</h1>
                    <p className="text-slate-400 mt-8 font-bold uppercase text-[10px] tracking-[0.4em] border-l-4 border-indigo-500 pl-6">
                        Order to Cash | Causal Linkage Active
                    </p>
                </div>
                <Button
                    className="bg-indigo-600 text-white rounded-2xl h-16 px-10 font-black uppercase text-xs shadow-2xl hover:scale-105 transition-all"
                    onClick={() => {
                        openFormModal({
                            title: 'Create sales order',
                            subtitle: 'Submitting triggers: production plan, material reservation, and finance pre-booking.',
                            fields: [
                                { name: 'customerId', label: 'Customer', type: 'select', required: true, options: customers },
                                { name: 'skuId', label: 'SKU', type: 'select', required: true, options: skus },
                                { name: 'qty', label: 'Qty', type: 'number', defaultValue: 1, required: true },
                                { name: 'amount', label: 'Paid amount (CNY)', type: 'number', defaultValue: 12800, required: true },
                            ],
                            submitLabel: 'Submit',
                            onSubmit: async (val) => {
                                try {
                                    await salesService.submitOrder(val);
                                    setBlockedOrderId(null);
                                    setOrderBlockNoteDraft('');
                                    await refresh();
                                } catch (e: any) {
                                    const msg = e?.message || 'Order submit failed.';
                                    setActionError(msg);
                                }
                            },
                        });
                    }}
                >
                    + 发起实绩订单
                </Button>
            </header>

            <Card className="mx-4 p-6 rounded-[2.5rem] bg-white border border-slate-100 shadow-sm">
                <div className="grid grid-cols-12 gap-4 items-end">
                    <div className="col-span-12 md:col-span-8">
                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.SEARCH}</div>
                        <SearchInput
                            value={orderQuery}
                            onChange={(e) => setOrderQuery(String((e.target as any).value || ''))}
                            className="mt-2"
                            placeholder={UI_TEXT.SEARCH_PLACEHOLDER}
                        />
                    </div>
                    <div className="col-span-12 md:col-span-4 flex items-center justify-end">
                        <div className="text-[10px] font-mono text-slate-500">Showing {visibleOrders.length}/{orders.length}</div>
                    </div>
                </div>
            </Card>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
                {visibleOrders.map(order => (
                    <Card
                        key={order.id}
                        className="p-8 bg-white border-2 border-slate-100 rounded-[3.5rem] shadow-xl hover:shadow-3xl hover:-translate-y-2 transition-all group overflow-hidden cursor-pointer"
                        onClick={() => openDrawerForOrder(order.id)}
                    >
                        <div className="flex justify-between items-start mb-8">
                            <div className="w-14 h-14 bg-slate-900 rounded-2xl flex items-center justify-center text-2xl shadow-xl group-hover:rotate-6 transition-transform">🛍️</div>
                            <div className="text-right">
                                <div className="font-black text-slate-900 text-xl tracking-tighter">{order.id}</div>
                                <Badge status={order.fulfillment.status} size="sm" />
                            </div>
                        </div>

                        <div className="bg-slate-50 p-6 rounded-3xl border border-slate-100 mb-8">
                            <div className="text-[9px] font-black text-slate-400 uppercase mb-2">客户与金额</div>
                            <div className="flex justify-between items-end">
                                <span className="text-sm font-black text-slate-800">{order.customer.name}</span>
                                <span className="text-2xl font-black text-slate-900 italic">¥{order.financials.totalAmount.toLocaleString()}</span>
                            </div>
                        </div>

                        <div className="mt-8 pt-6 border-t border-slate-50 flex justify-between items-center">
                            <span className="text-[9px] font-black text-indigo-600 uppercase tracking-widest underline decoration-2 underline-offset-4">查看实时生产轨迹 →</span>
                            <div className="text-[8px] font-mono text-slate-400">TRC: {order.id.split('-').pop()}</div>
                        </div>
                    </Card>
                ))}
            </div>

            <AIInsightBadge text="销售大脑提示：O2C 闭环已启用。‘确认发货’将自动触发 FICO 模块的收入确权与 COGS 结转；‘确认收款’将核销应收账款。所有操作均基于 4-Table 规则快照，确保历史可追溯。" />

            {/* Drawer (Option C: master-detail) */}
            {drawerOpen && selectedOrderId && (
                <div className="fixed inset-0 z-[220]">
                    <div className="absolute inset-0 bg-slate-950/30" onClick={() => setDrawerOpen(false)} />
                    <div className="absolute top-0 right-0 h-full w-full max-w-[720px] bg-white shadow-3xl border-l border-slate-200 flex flex-col">
                        <div className="p-6 border-b border-slate-100 flex items-start justify-between gap-4">
                            <div className="min-w-0">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.DRAWER_TITLE}</div>
                                <div className="mt-1 text-xl font-black text-slate-900 break-all">{selectedOrderId}</div>
                                <div className="mt-2 flex flex-wrap gap-2">
                                    <Badge status={selectedOrderAgg?.master?.status || 'PENDING'} size="sm" />
                                    {orderVector && <span className="px-3 py-1 rounded-full bg-slate-50 border border-slate-200 text-[10px] font-mono text-slate-600">齐套 {orderVector.kitCoveragePct}%</span>}
                                    {orderVector && <span className="px-3 py-1 rounded-full bg-slate-50 border border-slate-200 text-[10px] font-mono text-slate-600">进度 {orderVector.productionProgressPct}%</span>}
        </div>
                            </div>
                            <Button variant="outline" className="h-10 px-5 rounded-xl text-[10px] font-black uppercase bg-white" onClick={() => setDrawerOpen(false)}>
                                {UI_TEXT.CLOSE}
                            </Button>
                        </div>

                        <div className="px-6 pt-4">
                            <div className="flex gap-2 bg-slate-100 p-1 rounded-2xl">
                                <button onClick={() => setDrawerTab('OVERVIEW')} className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest ${drawerTab === 'OVERVIEW' ? 'bg-white text-slate-900 shadow' : 'text-slate-500 hover:text-slate-900'}`}>{UI_TEXT.TAB_OVERVIEW}</button>
                                <button onClick={() => setDrawerTab('PRODUCTION')} className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest ${drawerTab === 'PRODUCTION' ? 'bg-white text-slate-900 shadow' : 'text-slate-500 hover:text-slate-900'}`}>{UI_TEXT.TAB_PRODUCTION}</button>
                                <button onClick={() => setDrawerTab('MATERIALS')} className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest ${drawerTab === 'MATERIALS' ? 'bg-white text-slate-900 shadow' : 'text-slate-500 hover:text-slate-900'}`}>{UI_TEXT.TAB_MATERIALS}</button>
                                <button onClick={() => setDrawerTab('FINANCE')} className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest ${drawerTab === 'FINANCE' ? 'bg-white text-slate-900 shadow' : 'text-slate-500 hover:text-slate-900'}`}>{UI_TEXT.TAB_FINANCE}</button>
                                <button onClick={() => setDrawerTab('TRACE')} className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest ${drawerTab === 'TRACE' ? 'bg-white text-slate-900 shadow' : 'text-slate-500 hover:text-slate-900'}`}>{UI_TEXT.TAB_TRACE}</button>
                            </div>
                        </div>

                        <div className="flex-1 overflow-auto p-6 space-y-4 custom-scrollbar">
                            {drawerTab === 'OVERVIEW' && (
                                <div className="space-y-4">
                                    <Card className="p-6 rounded-[2rem] border-slate-100">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">基础信息</div>
                                        <div className="mt-3 grid grid-cols-2 gap-3">
                                            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                <div className="text-[9px] font-black text-slate-400 uppercase">客户</div>
                                                <div className="text-[11px] font-black text-slate-900">{selectedOrderAgg?.master?.customerName || UI_TEXT.EMPTY}</div>
                                            </div>
                                            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                <div className="text-[9px] font-black text-slate-400 uppercase">金额</div>
                                                <div className="text-[11px] font-black text-slate-900">¥{Number(selectedOrderAgg?.master?.totalAmount || 0).toLocaleString()}</div>
                                            </div>
                                            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                <div className="text-[9px] font-black text-slate-400 uppercase">创建</div>
                                                <div className="text-[11px] font-mono text-slate-700">{toIso(selectedOrderAgg?.master?.createdAt).slice(0, 19)}</div>
                                            </div>
                                            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                <div className="text-[9px] font-black text-slate-400 uppercase">TraceToken</div>
                                                <div className="text-[11px] font-mono text-slate-700 break-all">{selectedTraceToken}</div>
                                            </div>
                                        </div>
                                    </Card>

                                    {/* 状态联动（compact）已移除：详情统一在“订单执行流程”中按步骤查看 */}

                                    {/* 预案入口卡片已移除：预案/详情统一通过“订单执行流程”步骤查看 */}

                                    {/* 序列化流程 UI (12345) */}
                                    <Card className="p-6 rounded-[2rem] border-slate-100">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">订单执行流程</div>
                                        <div className="mt-2 text-[11px] font-mono text-slate-500">按顺序完成：计划 → 设计 → 采购 → 生产 → 财务（美学设计，不强制互锁）</div>
                                        
                                        <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-2">
                                            {[
                                                { id: 'planning', label: UI_TEXT.STEP_PLANNING, center: centers.find(c => c.id === 'planning') },
                                                { id: 'design', label: UI_TEXT.STEP_DESIGN, center: centers.find(c => c.id === 'design') },
                                                { id: 'procurement', label: UI_TEXT.STEP_PROCUREMENT, center: centers.find(c => c.id === 'procurement') },
                                                { id: 'production', label: UI_TEXT.STEP_PRODUCTION, center: centers.find(c => c.id === 'production') },
                                                // Finance is not a "center" action. It is rendered by the finance-specific block below.
                                                { id: 'finance', label: UI_TEXT.STEP_FINANCE, center: null },
                                            ].map((step, idx) => {
                                                const center = step.center;
                                                const isDone = center?.isCreated || (step.id === 'finance' && orderFinanceData && orderFinanceData.entries.length > 0);
                                                const stepHint =
                                                    step.id === 'planning'
                                                        ? (savedPrePlanSnapshot?.planId
                                                            ? `MO=${Array.isArray(savedPrePlanSnapshot?.productionScale?.massMoIds) ? savedPrePlanSnapshot.productionScale.massMoIds.length : 0} • Sug=${drawerProcurementSuggestions.length}`
                                                            : 'No pre-plan')
                                                        : step.id === 'design'
                                                          ? (designRecipeCheck.checked && designRecipeCheck.missingSkuIds.length > 0 ? `Missing recipes: ${designRecipeCheck.missingSkuIds.length}` : 'Recipe OK')
                                                          : step.id === 'procurement'
                                                            ? `REQ=${Number(pendingProcReqCount || 0)} • PO=${hasExistingPos ? 1 : 0} • ${String(procurementMini.stage)}`
                                                            : step.id === 'production'
                                                              ? (relatedMos.length > 0 ? `MO=${relatedMos.length} • ${String(relatedMos[0]?.master?.status || 'UNKNOWN')}` : 'No MO')
                                                              : step.id === 'finance'
                                                                ? `Entries=${orderFinanceData?.entries?.length || 0} • P=${Math.round(Number(orderFinanceData?.profit || 0)).toLocaleString()}`
                                                                : '';
                                                return (
                                                    <React.Fragment key={step.id}>
                                                        <div
                                                            className={`flex-shrink-0 flex flex-col items-center gap-2 p-3 rounded-xl border-2 transition-all ${
                                                                isDone
                                                                    ? 'bg-green-50 border-green-200'
                                                                    : 'bg-slate-50 border-slate-200'
                                                            }`}
                                                            style={{ minWidth: '100px' }}
                                                            onClick={() => setExecutionDetailStepId(step.id as any)}
                                                        >
                                                            <div className={`text-[10px] font-black uppercase ${isDone ? 'text-green-700' : 'text-slate-500'}`}>
                                                                {step.label}
                                                            </div>
                                                            {center && (
                                                                <>
                                                                    <Badge status={center.badge} size="sm" />
                                                                    <div className="w-full text-[10px] font-mono text-slate-500 text-center break-words">
                                                                        {stepHint}
                                                                    </div>
                                                                    <button
                                                                        type="button"
                                                                        className="text-[10px] font-black text-indigo-600 hover:text-indigo-800"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            setExecutionDetailStepId(step.id as any);
                                                                        }}
                                                                    >
                                                                        {UI_TEXT.VIEW_DETAIL}
                                                                    </button>
                                                                    {!isDone && (
                                                                        <Button
                                                                            variant="primary"
                                                                            className="h-8 w-full text-[9px] font-black uppercase bg-indigo-600 text-white"
                                                                            onClick={(e: any) => {
                                                                                e?.stopPropagation?.();
                                                                                if (typeof (center as any).onAction === 'function') (center as any).onAction();
                                                                            }}
                                                                        >
                                                                            {center.buttonText}
                                                                        </Button>
                                                                    )}
                                                                </>
                                                            )}
                                                            {step.id === 'finance' && (
                                                                <>
                                                                    <Badge status={isDone ? 'OK' : 'TODO'} size="sm" />
                                                                    <div className="w-full text-[10px] font-mono text-slate-500 text-center break-words">
                                                                        {stepHint}
                                                                    </div>
                                                                    <button
                                                                        type="button"
                                                                        className="text-[10px] font-black text-indigo-600 hover:text-indigo-800"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            setExecutionDetailStepId('finance');
                                                                        }}
                                                                    >
                                                                        {UI_TEXT.VIEW_DETAIL}
                                                                    </button>
                                                                    {!isDone && (
                                                                        <Button
                                                                            variant="primary"
                                                                            className="h-8 w-full text-[9px] font-black uppercase bg-indigo-600 text-white"
                                                                            onClick={async (e: any) => {
                                                                                e?.stopPropagation?.();
                                                                                if (!selectedOrderId) return;
                                                                                const traceToken = selectedTraceToken || `TRC-SALES-${selectedOrderId}`;
                                                                                const amount = Number((selectedOrderAgg as any)?.master?.totalAmount || 0);
                                                                                if (!Number.isFinite(amount) || amount <= 0) {
                                                                                    setActionError('Order totalAmount is missing; cannot post O2C revenue.');
                                                                                    return;
                                                                                }

                                                                                await uiAction.run({
                                                                                    label: 'POST_O2C_REVENUE',
                                                                                    traceToken,
                                                                                    subjectId: selectedOrderId,
                                                                                    action: async () => {
                                                                                        await financeService.postWithRule({
                                                                                            ruleCode: 'O2C_REVENUE',
                                                                                            amount,
                                                                                            traceToken,
                                                                                            triggerEventId: `manual:o2c:revenue:${selectedOrderId}`,
                                                                                            sourceId: selectedOrderId,
                                                                                            description: `[O2C] Manual invoice posting for order ${selectedOrderId}`,
                                                                                        });
                                                                                        await loadDrawerData(selectedOrderId);
                                                                                        return { amount };
                                                                                    },
                                                                                    onSuccess: async (res) => {
                                                                                        setActionInfo(`财务单已生成：AR/Revenue ¥${Math.round(Number(res.amount || 0)).toLocaleString()}`);
                                                                                    },
                                                                                    onError: async (message) => {
                                                                                        setActionError(message || '生成财务单失败');
                                                                                    },
                                                                                });
                                                                            }}
                                                                        >
                                                                            {UI_TEXT.GENERATE_FINANCE_DOC}
                                                                        </Button>
                                                                    )}
                                                                </>
                                                            )}
                                                        </div>
                                                        {idx < 4 && (
                                                            <div className={`flex-shrink-0 w-8 h-0.5 ${isDone ? 'bg-green-300' : 'bg-slate-300'}`} />
                                                        )}
                                                    </React.Fragment>
                                                );
                                            })}
                                        </div>

                                        {executionDetailStepId && (
                                            <div className="mt-4 p-4 rounded-2xl bg-white border border-slate-100">
                                                <div className="flex items-center justify-between gap-3">
                                                    <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                                                        {UI_TEXT.VIEW_DETAIL} • {executionDetailStepId}
                                                    </div>
                                                    <Button
                                                        variant="outline"
                                                        className="h-8 px-3 text-[9px] font-black uppercase bg-white"
                                                        onClick={() => setExecutionDetailStepId(null)}
                                                    >
                                                        关闭
                                                    </Button>
                                                </div>

                                                {executionDetailStepId === 'planning' && (
                                                    <div className="mt-3 space-y-3">
                                                        <div className="grid grid-cols-3 gap-3">
                                                            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                                <div className="text-[9px] font-black text-slate-400 uppercase">预案</div>
                                                                <div className="mt-1 text-[11px] font-mono text-slate-800 break-all">{savedPrePlanSnapshot?.planId || prePlanResult?.planId || UI_TEXT.EMPTY}</div>
                                                            </div>
                                                            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                                <div className="text-[9px] font-black text-slate-400 uppercase">工单</div>
                                                                <div className="mt-1 text-xl font-black text-slate-900">{Array.isArray(savedPrePlanSnapshot?.productionScale?.massMoIds) ? savedPrePlanSnapshot.productionScale.massMoIds.length : (prePlanResult?.productionScale?.massMoIds?.length || 0)}</div>
                                                            </div>
                                                            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                                <div className="text-[9px] font-black text-slate-400 uppercase">采购建议</div>
                                                                <div className="mt-1 text-xl font-black text-slate-900">{drawerProcurementSuggestions.length}</div>
                                                            </div>
                                                        </div>
                                                        <Button
                                                            variant="outline"
                                                            className="h-10 px-5 rounded-xl text-[10px] font-black uppercase bg-white"
                                                            onClick={() => goToModule('planning')}
                                                        >
                                                            {UI_TEXT.GO_TO_MODULE} - 计划中心
                                                        </Button>
                                                    </div>
                                                )}

                                                {executionDetailStepId === 'design' && (
                                                    <div className="mt-3 space-y-3">
                                                        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                            <div className="text-[9px] font-black text-slate-400 uppercase">缺配方</div>
                                                            <div className="mt-1 text-[11px] font-mono text-slate-800">
                                                                {filteredMissingRecipeSkuIds.length > 0 ? `缺配方（${filteredMissingRecipeSkuIds.length}）` : '配方齐全'}
                                                            </div>
                                                            {filteredMissingRecipeSkuIds.length > 0 && (
                                                                <div className="mt-2 text-[10px] font-mono text-slate-600 break-words">
                                                                    {filteredMissingRecipeSkuIds.slice(0, 12).join(', ')}
                                                                </div>
                                                            )}
                                                        </div>
                                                        <Button
                                                            variant="outline"
                                                            className="h-10 px-5 rounded-xl text-[10px] font-black uppercase bg-white"
                                                            onClick={() => goToModule('design')}
                                                        >
                                                            {UI_TEXT.GO_TO_MODULE} - 设计中心
                                                        </Button>
                                                    </div>
                                                )}

                                                {executionDetailStepId === 'procurement' && (
                                                    <div className="mt-3 space-y-3">
                                                        <div className="grid grid-cols-3 gap-3">
                                                        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                            <div className="text-[9px] font-black text-slate-400 uppercase">REQ</div>
                                                            <div className="mt-1 text-xl font-black text-slate-900">{Number(pendingProcReqCount || 0)}</div>
                                                        </div>
                                                        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                            <div className="text-[9px] font-black text-slate-400 uppercase">PO</div>
                                                            <div className="mt-1 text-xl font-black text-slate-900">{hasExistingPos ? 1 : 0}</div>
                                                        </div>
                                                        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                            <div className="text-[9px] font-black text-slate-400 uppercase">Stage</div>
                                                            <div className="mt-1 text-[11px] font-black text-slate-900">{procurementMini.stage}</div>
                                                        </div>
                                                        </div>
                                                        {procurementMini.logs.length > 0 && (
                                                            <div className="col-span-3 mt-1 space-y-2">
                                                                {procurementMini.logs.map((l: any) => (
                                                                    <div key={String(l.id)} className="p-3 rounded-2xl bg-white border border-slate-100">
                                                                        <div className="text-[10px] font-black text-slate-700 uppercase truncate">{String(l.domainId || '')} • {String(l.eventType || '')}</div>
                                                                        <div className="mt-1 text-[10px] font-mono text-slate-400">{toIso(l.occurredOn).slice(0, 19)}</div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                        <Button
                                                            variant="outline"
                                                            className="h-10 px-5 rounded-xl text-[10px] font-black uppercase bg-white"
                                                            onClick={() => goToModule('procurement')}
                                                        >
                                                            {UI_TEXT.GO_TO_MODULE} - 采购中心
                                                        </Button>
                                                    </div>
                                                )}

                                                {executionDetailStepId === 'production' && (
                                                    <div className="mt-3 space-y-3">
                                                        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                            <div className="text-[9px] font-black text-slate-400 uppercase">工单</div>
                                                            <div className="mt-1 text-[11px] font-mono text-slate-800">
                                                                {relatedMos.length > 0 ? `关联工单：${relatedMos.length}` : UI_TEXT.EMPTY}
                                                            </div>
                                                            {relatedMos.length > 0 && (
                                                                <div className="mt-2 space-y-1">
                                                                    {relatedMos.slice(0, 6).map((mo: any) => (
                                                                        <div key={String(mo.id)} className="text-[10px] font-mono text-slate-600">
                                                                            {mo.id} • {String(mo.master?.status || 'UNKNOWN')}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        <Button
                                                            variant="outline"
                                                            className="h-10 px-5 rounded-xl text-[10px] font-black uppercase bg-white"
                                                            onClick={() => goToModule('production')}
                                                        >
                                                            {UI_TEXT.GO_TO_MODULE} - 生产中心
                                                        </Button>
                                                    </div>
                                                )}

                                                {executionDetailStepId === 'finance' && (
                                                    <div className="mt-3 space-y-3">
                                                        <div className="grid grid-cols-3 gap-3">
                                                        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                            <div className="text-[9px] font-black text-slate-400 uppercase">收入</div>
                                                            <div className="mt-1 text-xl font-black text-green-700">¥{Number(orderFinanceData?.revenue || 0).toLocaleString()}</div>
                                                        </div>
                                                        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                            <div className="text-[9px] font-black text-slate-400 uppercase">成本</div>
                                                            <div className="mt-1 text-xl font-black text-red-700">¥{Number(orderFinanceData?.cogs || 0).toLocaleString()}</div>
                                                        </div>
                                                        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                            <div className="text-[9px] font-black text-slate-400 uppercase">利润</div>
                                                            <div className={`mt-1 text-xl font-black ${(Number(orderFinanceData?.profit || 0)) >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                                                                ¥{Number(orderFinanceData?.profit || 0).toLocaleString()}
                                                            </div>
                                                        </div>
                                                        <div className="col-span-3 p-3 rounded-2xl bg-white border border-slate-100">
                                                            <div className="text-[9px] font-black text-slate-400 uppercase">分录</div>
                                                            <div className="mt-1 text-[11px] font-mono text-slate-700">JE: {orderFinanceData?.entries?.length || 0}</div>
                                                        </div>
                                                        </div>
                                                        <Button
                                                            variant="outline"
                                                            className="h-10 px-5 rounded-xl text-[10px] font-black uppercase bg-white"
                                                            onClick={() => goToModule('finance')}
                                                        >
                                                            {UI_TEXT.GO_TO_MODULE} - 财务页签
                                                        </Button>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </Card>

                                    {/* Details panel removed: progress is rendered inline on each step card. */}

                                    {/* 各环节流动日志 */}
                                    <Card className="p-6 rounded-[2rem] border-slate-100">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">各环节流动日志</div>
                                        <div className="mt-2 text-[11px] font-mono text-slate-500">订单全生命周期事件流（按时间倒序）</div>
                                        
                                        <div className="mt-4 space-y-2 max-h-96 overflow-y-auto">
                                            {drawerTraceRows.length === 0 ? (
                                                <div className="text-sm font-bold text-slate-400">{UI_TEXT.EMPTY}</div>
                                            ) : (
                                                drawerTraceRows.slice(0, 50).map((log: any, idx: number) => {
                                                    const domainColors: Record<string, string> = {
                                                        'SALES': 'bg-blue-50 border-blue-200',
                                                        'PRODUCTION': 'bg-purple-50 border-purple-200',
                                                        'PROCUREMENT': 'bg-orange-50 border-orange-200',
                                                        'FINANCE': 'bg-green-50 border-green-200',
                                                        'INVENTORY': 'bg-yellow-50 border-yellow-200',
                                                        'LOGISTICS': 'bg-cyan-50 border-cyan-200',
                                                    };
                                                    const domainColor = domainColors[log.domainId] || 'bg-slate-50 border-slate-200';
                                                    return (
                                                        <div key={idx} className={`p-3 rounded-xl border ${domainColor}`}>
                                                            <div className="flex items-start justify-between gap-2">
                                                                <div className="min-w-0 flex-1">
                                                                    <div className="flex items-center gap-2">
                                                                        <span className="text-[9px] font-black text-slate-400 uppercase">{log.domainId}</span>
                                                                        <span className="text-[10px] font-mono text-slate-600">{log.eventType}</span>
                                                                    </div>
                                                                    <div className="mt-1 text-[10px] font-mono text-slate-500 break-all">
                                                                        {new Date(log.occurredOn || log.occurredOn === 0 ? log.occurredOn : Date.now()).toLocaleString('zh-CN')}
                                                                    </div>
                                                                    {log.decisionOutput && typeof log.decisionOutput === 'object' && (
                                                                        <div className="mt-1 text-[9px] font-mono text-slate-400 line-clamp-2">
                                                                            {JSON.stringify(log.decisionOutput).slice(0, 100)}...
                                                                        </div>
                                                                    )}
                                                                </div>
                                                                <div className="shrink-0 text-[9px] font-mono text-slate-400">
                                                                    {log.id.split('-').pop()?.slice(0, 8)}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })
                                            )}
                                        </div>
                                    </Card>
                                </div>
                            )}

                            {drawerTab === 'PRODUCTION' && (
                                <div className="space-y-4">
                                    <Card className="p-6 rounded-[2rem] border-slate-100">
                                        <div className="flex items-center justify-between">
                                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">关联工单</div>
                                            <Button variant="outline" className="h-9 px-4 rounded-xl text-[10px] font-black uppercase bg-white" onClick={() => goToModule('production')}>{UI_TEXT.GO_PRODUCTION}</Button>
                                        </div>
                                        <div className="mt-4 space-y-3">
                                            {relatedMos.length === 0 && <div className="text-sm font-bold text-slate-400">{UI_TEXT.EMPTY}</div>}
                                            {relatedMos.slice(0, 30).map(m => {
                                                const planned = Number(m.master?.plannedQty || 0);
                                                const done = Number(m.master?.completedQty || 0);
                                                const pct = planned > 0 ? Math.round((done / planned) * 100) : 0;
                                                return (
                                                    <div key={m.id} className="p-4 rounded-2xl border border-slate-100 bg-white">
                                                        <div className="flex items-start justify-between gap-4">
                                                            <div className="min-w-0">
                                                                <div className="text-[11px] font-black text-slate-900 break-all">{m.id}</div>
                                                                <div className="mt-1 text-[10px] font-mono text-slate-400">type={m.master?.orderType} • sku={m.master?.skuId} • machine={m.assignedMachineId || 'UNASSIGNED'}</div>
                                                            </div>
                                                            <div className="text-right shrink-0">
                                                                <Badge status={m.master?.status || 'CREATED'} size="sm" />
                                                                <div className="mt-1 text-[10px] font-black text-slate-900">{pct}%</div>
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </Card>
                                </div>
                            )}

                            {drawerTab === 'MATERIALS' && (
                                <div className="space-y-4">
                                    <Card className="p-6 rounded-[2rem] border-slate-100">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">缺 BOM（仅对 PRODUCT）</div>
                                        <div className="mt-3 text-[11px] font-mono text-slate-700 break-words">
                                            {designRecipeCheck.checked && designRecipeCheck.missingSkuIds.length === 0 ? UI_TEXT.EMPTY : (designRecipeCheck.missingSkuIds.join(', ') || UI_TEXT.EMPTY)}
                                        </div>
                                    </Card>
                                    <Card className="p-6 rounded-[2rem] border-slate-100">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">采购建议</div>
                                        <div className="mt-4 space-y-3">
                                            {drawerProcurementSuggestions.length === 0 && <div className="text-sm font-bold text-slate-400">{UI_TEXT.EMPTY}</div>}
                                            {drawerProcurementSuggestions.slice(0, 30).map((s: any) => (
                                                <div key={`${s.componentSkuId}-${s.supplierId}`} className="p-4 rounded-2xl bg-white border border-slate-100">
                                                    <div className="flex items-start justify-between gap-4">
                                                        <div className="min-w-0">
                                                            <div className="text-[11px] font-black text-slate-900">{s.componentSkuId}</div>
                                                            <div className="mt-1 text-[10px] font-mono text-slate-500 break-words">
                                                                supplier={s.supplierName}({s.supplierId}) • qty={s.recommendedQty} {s.uom} • eta={String(s.etaIso).slice(0, 10)}
                                                            </div>
                                                        </div>
                                                        <div className="text-right shrink-0 text-[11px] font-black text-slate-900">
                                                            ¥{Math.round(Number(s.estimatedAmount) || 0).toLocaleString()}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </Card>
                                    <Card className="p-6 rounded-[2rem] border-slate-100">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">物料需求（聚合行）</div>
                                        <div className="mt-4 space-y-2">
                                            {drawerMaterialLines.length === 0 && <div className="text-sm font-bold text-slate-400">{UI_TEXT.EMPTY}</div>}
                                            {drawerMaterialLines.slice(0, 30).map((l: any) => (
                                                <div key={l.componentSkuId} className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <div className="text-[11px] font-mono text-slate-800 truncate">{l.componentSkuId}</div>
                                                        <div className="text-[10px] font-bold text-slate-500 truncate">
                                                            req={l.requiredQty} • avail={l.availableQty} • short={l.shortageQty} • uom={l.uom}
                                                        </div>
                                                    </div>
                                                    <div className={`text-[11px] font-black ${Number(l.shortageQty) > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                                        {Number(l.shortageQty) > 0 ? '缺' : '齐'}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </Card>
                                </div>
                            )}

                            {drawerTab === 'TRACE' && (
                                <div className="space-y-4">
                                    <Card className="p-6 rounded-[2rem] border-slate-100">
                                        <div className="flex items-center justify-between">
                                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">TraceToken</div>
                                            <Button variant="outline" className="h-9 px-4 rounded-xl text-[10px] font-black uppercase bg-white" onClick={() => goToModule('integration_hub')}>{UI_TEXT.GO_TRACE}</Button>
                                        </div>
                                        <div className="mt-2 text-[11px] font-mono text-slate-800 break-all">{selectedTraceToken}</div>
                                    </Card>
                                    <Card className="p-6 rounded-[2rem] border-slate-100">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">最近事件</div>
                                        <div className="mt-4 space-y-3">
                                            {drawerTraceRows.length === 0 && <div className="text-sm font-bold text-slate-400">{UI_TEXT.EMPTY}</div>}
                                            {drawerTraceRows.map((r: any) => (
                                                <div key={r.id} className="p-4 rounded-2xl bg-white border border-slate-100">
                                                    <div className="flex items-start justify-between gap-4">
                                                        <div className="min-w-0">
                                                            <div className="text-[11px] font-black text-slate-900 break-all">{r.eventType}</div>
                                                            <div className="mt-1 text-[10px] font-mono text-slate-400 break-all">id={r.id} • domain={r.domainId} • subject={r.subjectId}</div>
                                                        </div>
                                                        <div className="text-[10px] font-mono text-slate-400 shrink-0">{toIso(r.occurredOn).slice(0, 19)}</div>
                                                    </div>
                                                    <pre className="mt-3 text-[11px] leading-relaxed font-mono bg-slate-950 text-slate-50 p-4 rounded-2xl overflow-auto">{JSON.stringify(r.decisionOutput, null, 2)}</pre>
                                                </div>
                                            ))}
                                        </div>
                                    </Card>
                                </div>
                            )}

                            {drawerTab === 'FINANCE' && (
                                <div className="space-y-4">
                                    <Card className="p-6 rounded-[2rem] border-slate-100">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">订单财务计划（自动生成）</div>
                                        <div className="mt-4 space-y-3">
                                            {drawerTraceRows.find((r: any) => r.eventType === 'OrderFinancialPlanGenerated@v1') ? (
                                                <pre className="text-[11px] leading-relaxed font-mono bg-slate-950 text-slate-50 p-4 rounded-2xl overflow-auto">
                                                    {JSON.stringify(drawerTraceRows.find((r: any) => r.eventType === 'OrderFinancialPlanGenerated@v1')?.decisionOutput, null, 2)}
                                                </pre>
                                            ) : (
                                                <div className="text-sm font-bold text-slate-400">暂无财务计划脉冲。新订单提交后会自动生成。</div>
                                            )}
                                        </div>
                                    </Card>

                                    <Card className="p-6 rounded-[2rem] border-slate-100">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">已入账分录（实时）</div>
                                        <FinanceLedgerLines traceToken={selectedTraceToken} />
                                    </Card>
                                </div>
                            )}
                        </div>

                        <div className="p-6 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
                            <div className="text-[10px] font-mono text-slate-400 truncate">Esc 关闭 • 点击遮罩关闭</div>
                            <div className="flex gap-2">
                                {selectedOrderAgg?.master?.status !== 'SHIPPED' && selectedOrderAgg?.master?.status !== 'COMPLETED' && (
                                    <Button className="h-10 px-5 rounded-xl text-[10px] font-black uppercase bg-emerald-600 text-white" onClick={async () => {
                                        try {
                                            await openShipLots(selectedOrderId);
                                            setShowShipLots(true);
                                        } catch (e: any) {
                                            const msg = e?.message || 'Unknown error';
                                            setActionError(msg);
                                        }
                                    }}>📦 确认发货</Button>
                                )}
                                {selectedOrderAgg?.master?.status === 'SHIPPED' && (
                                    <Button className="h-10 px-5 rounded-xl text-[10px] font-black uppercase bg-indigo-600 text-white" onClick={async () => {
                                        try {
                                            await salesService.receiveOrderPayment(selectedOrderId, Number(selectedOrderAgg?.master?.totalAmount || 0));
                                            await refresh();
                                            await loadDrawerData(selectedOrderId);
                                        } catch (e: any) {
                                            setActionError(e?.message || 'Unknown error');
                                        }
                                    }}>💰 确认收款</Button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {showShipLots && selectedOrderId && (
                <div className="fixed inset-0 z-[260] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-6 animate-in fade-in">
                    <div className="bg-white w-full max-w-4xl rounded-[3rem] shadow-3xl border border-slate-100 overflow-hidden">
                        <header className="px-10 py-8 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                            <div>
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.SHIP_BY_LOT_TITLE}</div>
                                <div className="mt-1 text-xl font-black text-slate-900 tracking-tighter uppercase">SO {selectedOrderId}</div>
                            </div>
                            <button onClick={() => setShowShipLots(false)} className="w-12 h-12 rounded-full hover:bg-slate-200 flex items-center justify-center text-slate-300 text-2xl transition-all">
                                ✕
                            </button>
                        </header>

                        <div className="p-10 space-y-6 max-h-[70vh] overflow-auto custom-scrollbar">
                            {shipDraft.map((row, idx) => {
                                const opts = shipLotsBySku[row.skuId] || [];
                                const selectedLot = opts.find(o => o.id === row.lotId) || opts[0];
                                const maxQty = selectedLot ? Math.max(0, Math.floor(Number(selectedLot.qtyOnHand || 0))) : 0;
                                return (
                                    <div key={`${row.skuId}-${idx}`} className="p-5 rounded-2xl border border-slate-100 bg-white">
                                        <div className="flex items-center justify-between gap-3">
                                            <div className="text-xs font-black text-slate-900">{row.skuId}</div>
                                            <Badge status="LOT" size="sm" />
                                        </div>
                                        <div className="mt-3 grid grid-cols-12 gap-3 items-end">
                                            <div className="col-span-7">
                                                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.LOT}</div>
                                                <select
                                                    value={row.lotId}
                                                    onChange={(e) => {
                                                        const lotId = e.target.value;
                                                        setShipDraft(prev => prev.map((x, j) => (j === idx ? { ...x, lotId } : x)));
                                                    }}
                                                    className="w-full h-11 rounded-xl border-2 border-slate-100 bg-slate-50 px-4 text-[11px] font-mono font-bold outline-none focus:border-indigo-500 focus:bg-white"
                                                >
                                                    {opts.map(o => (
                                                        <option key={o.id} value={o.id}>
                                                            {o.id} • {o.locationId} • onHand {o.qtyOnHand}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div className="col-span-5">
                                                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.QTY} (max {maxQty})</div>
                                                <input
                                                    type="number"
                                                    value={row.qty}
                                                    min={1}
                                                    max={maxQty}
                                                    onChange={(e) => {
                                                        const next = Math.max(1, Math.min(maxQty, Math.floor(Number(e.target.value || 1))));
                                                        setShipDraft(prev => prev.map((x, j) => (j === idx ? { ...x, qty: next } : x)));
                                                    }}
                                                    className="w-full h-11 rounded-xl border-2 border-slate-100 bg-slate-50 px-4 text-sm font-black outline-none focus:border-indigo-500 focus:bg-white"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <footer className="p-10 bg-slate-50 border-t border-slate-100 flex gap-4">
                            <button
                                type="button"
                                onClick={() => setShowShipLots(false)}
                                className="flex-1 h-14 rounded-2xl font-black uppercase text-xs tracking-widest bg-white border border-slate-200 text-slate-500 hover:bg-slate-50 transition-colors"
                            >
                                {UI_TEXT.SHIP_CANCEL}
                            </button>
                            <button
                                type="button"
                                onClick={async () => {
                                    await uiAction.run({
                                        label: UI_TEXT.SHIP_CONFIRM,
                                        traceToken: selectedTraceToken || `TRC-SALES-${selectedOrderId}`,
                                        subjectId: selectedOrderId,
                                        action: async () => {
                                            await salesService.fulfillOrderByLot({ orderId: selectedOrderId, allocations: shipDraft, traceTokenOverride: selectedTraceToken || undefined } as any);
                                            return true;
                                        },
                                        successMessage: 'Shipment confirmed.',
                                        onSuccess: async () => {
                                            setShowShipLots(false);
                                            await refresh();
                                            await loadDrawerData(selectedOrderId);
                                        },
                                    });
                                }}
                                className="flex-[2] h-14 bg-emerald-600 text-white rounded-2xl font-black uppercase text-xs tracking-[0.3em] shadow-2xl hover:scale-[1.02] active:scale-95 transition-all"
                            >
                                {UI_TEXT.SHIP_CONFIRM}
                            </button>
                        </footer>
                    </div>
                </div>
            )}
        </div>
    );
};

export const salesPlugin: PluginDefinition = {
    id: 'sales',
    name: '订单看板 (SD)',
    version: '25.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>,
    component: SalesCockpitView
};
