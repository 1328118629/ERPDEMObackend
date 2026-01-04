
import React, { useEffect, useMemo, useState } from 'react';
import { PluginDefinition, ViewSchema } from '../../types';
import { Card, Badge, Button, ReasoningBadge, AIInsightBadge, SearchInput } from '../../ui/components/SharedUI';
import { inventoryAclService, UnifiedInventoryView } from '../../application/InventoryAclService';
import { viewSchemaAssembler } from '../../application/ViewSchemaAssembler';
import { GenericFormEngine } from '../../ui/components/GenericFormEngine';
import { causalEngine } from '../../core/CausalEngine';
import { inventoryService } from '../../application/InventoryService';
import { UiActionBanner } from '../../ui/interaction/UiActionBanner';
import { useUiActionRunner } from '../../ui/interaction/useUiActionRunner';
import { rankQuickSearch } from '../../ui/search/quickSearch';
import { clearFocusContext, getFocusContext } from '../../ui/interaction/FocusContext';
import { StockLot } from '../../domains/wms/domain';

const UI_TEXT = {
    TITLE: '鍏ㄧ淮鎰熺煡搴撳瓨涓績',
    TAB_INVENTORY: 'Inventory',
    TAB_WMS: 'WMS',
    TAB_OPERATIONS: 'Operations',
    PROJECTION: 'PROJECTION',
    FORCE_REFRESH: '馃攧 寮哄埗鍒锋柊鎶曞奖',
    ADJUST: '馃Ь 璋冩暣搴撳瓨',
    ADJUST_TITLE: '搴撳瓨鎵嬪伐璋冩暣',
    ADJUST_SUBTITLE: 'Provide a remark; adjustments update inventory state and publish a causal pulse.',
    SKU: 'SKU',
    QTY_DELTA: '鏁伴噺璋冩暣 (鍙鍙礋)',
    REMARK: '澶囨敞 (蹇呭～)',
    CANCEL: '鍙栨秷',
    SUBMIT: '纭鎵ц',
    WMS_TITLE: 'Warehouse locations & lots',
    CREATE_LOCATION: 'Create location',
    LOCATION_NAME: 'Location name',
    LOCATION_ZONE: 'Zone',
    LOCATION_FROZEN: 'Frozen',
    SAVE: 'Save',
    LOTS: 'Lots',
    CYCLE_COUNT: 'Cycle count',
    CYCLE_COUNT_TITLE: 'Cycle count',
    LOCATION: 'Location',
    COUNTED_QTY: 'Counted qty',
    SYSTEM_QTY: 'System qty',
    VARIANCE: 'Variance',
    REASON: 'Reason',
    POST: 'Post',
    SEARCH: 'Search',
    SEARCH_PLACEHOLDER: 'Search by SKU id / name / category...',
    OPS_TITLE: 'Inventory operations',
    OPS_REFRESH: 'Refresh lots',
    OPS_SHIP_TITLE: 'Ship to sales',
    OPS_ISSUE_TITLE: 'Issue to production',
    OPS_SO_ID: 'Sales order',
    OPS_MO_ID: 'MO id',
    OPS_SKU: 'SKU',
    OPS_LOT: 'Lot',
    OPS_QTY: 'Qty',
    OPS_POST_SHIP: 'Post shipment',
    OPS_POST_ISSUE: 'Post issue',
    OPS_NO_LOTS: 'No lots available for selected SKU.',
} as const;

const WmsPanel: React.FC = () => {
    const uiAction = useUiActionRunner();
    const [locations, setLocations] = useState<any[]>([]);
    const [lots, setLots] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [showCreate, setShowCreate] = useState(false);
    const [draft, setDraft] = useState({ id: '', name: '', zone: 'AVAILABLE', isFrozen: 'false' });
    const [showCycleCount, setShowCycleCount] = useState(false);
    const [ccLocationId, setCcLocationId] = useState<string>('LOC-WH-MAIN-A-01');
    const [ccReason, setCcReason] = useState<string>('');
    const [ccLines, setCcLines] = useState<Array<{ lotId: string; skuId: string; systemQty: number; countedQty: number }>>([]);

    const refresh = async () => {
        setLoading(true);
        try {
            const [locs, lotRows] = await Promise.all([
                inventoryService.listLocations(),
                inventoryService.listLots({ limit: 80 }),
            ]);
            setLocations(locs);
            setLots(lotRows);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { refresh(); }, []);

    return (
        <div className="space-y-8">
            <header className="flex items-end justify-between">
                <div>
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.WMS_TITLE}</div>
                    <div className="mt-1 text-sm font-bold text-slate-500">Locations are used by GR putaway to create traceable lots.</div>
                </div>
                <div className="flex gap-2">
                    <Button
                        variant="outline"
                        className="h-10 px-5 rounded-2xl bg-white text-[10px] font-black uppercase"
                        onClick={async () => {
                            await uiAction.run({
                                label: UI_TEXT.CYCLE_COUNT_TITLE,
                                traceToken: 'TRC-WMS-CC',
                                subjectId: ccLocationId || 'WMS',
                                action: async () => {
                                    const locId = ccLocationId || (locations[0]?.id || 'LOC-WH-MAIN-A-01');
                                    const rows = await inventoryService.listLots({ locationId: locId, limit: 500 });
                                    const next = (rows || []).map((l: any) => ({
                                        lotId: String(l.id),
                                        skuId: String(l.skuId),
                                        systemQty: Math.max(0, Math.floor(Number(l.qtyOnHand || 0))),
                                        countedQty: Math.max(0, Math.floor(Number(l.qtyOnHand || 0))),
                                    }));
                                    setCcLines(next);
                                    setShowCycleCount(true);
                                    return true;
                                },
                                successMessage: 'Cycle count sheet opened.',
                            });
                        }}
                    >
                        {UI_TEXT.CYCLE_COUNT}
                    </Button>
                    <Button variant="outline" className="h-10 px-5 rounded-2xl bg-white text-[10px] font-black uppercase" onClick={() => setShowCreate(true)}>
                        {UI_TEXT.CREATE_LOCATION}
                    </Button>
                </div>
            </header>

            <UiActionBanner status={uiAction.status} error={uiAction.error} info={uiAction.info} />

            {showCycleCount && (
                <div className="fixed inset-0 z-[260] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4">
                    <div className="bg-white rounded-[3.5rem] w-full max-w-4xl shadow-3xl overflow-hidden border border-slate-100">
                        <header className="px-10 py-8 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                            <div>
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.CYCLE_COUNT_TITLE}</div>
                                <div className="mt-1 text-xl font-black text-slate-900 tracking-tighter uppercase">{ccLocationId || 'LOCATION'}</div>
                            </div>
                            <button onClick={() => setShowCycleCount(false)} className="w-12 h-12 rounded-full hover:bg-slate-200 flex items-center justify-center text-slate-300 text-2xl transition-all">
                                鉁?                            </button>
                        </header>

                        <div className="p-10 space-y-5 max-h-[70vh] overflow-auto custom-scrollbar">
                            <div className="grid grid-cols-12 gap-4">
                                <div className="col-span-6">
                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.LOCATION}</div>
                                    <select
                                        value={ccLocationId}
                                        onChange={(e) => setCcLocationId(e.target.value)}
                                        className="w-full h-11 rounded-xl border border-slate-200 bg-white px-4 text-[10px] font-black uppercase tracking-widest outline-none focus:border-indigo-500"
                                    >
                                        {locations.map((l: any) => (
                                            <option key={l.id} value={l.id}>
                                                {l.name} 鈥?{l.id}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="col-span-6">
                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.REASON}</div>
                                    <input
                                        value={ccReason}
                                        onChange={(e) => setCcReason(e.target.value)}
                                        className="w-full h-11 rounded-xl border border-slate-200 bg-white px-4 text-[11px] font-mono outline-none focus:border-indigo-500"
                                    />
                                </div>
                            </div>

                            <Card className="p-0 overflow-hidden border border-slate-100 rounded-[2rem]">
                                <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-8 py-4 text-[9px] font-black uppercase tracking-widest italic">
                                    <div className="col-span-4">Lot</div>
                                    <div className="col-span-3">SKU</div>
                                    <div className="col-span-2 text-right">{UI_TEXT.SYSTEM_QTY}</div>
                                    <div className="col-span-2 text-right">{UI_TEXT.COUNTED_QTY}</div>
                                    <div className="col-span-1 text-right">{UI_TEXT.VARIANCE}</div>
                                </div>
                                <div className="divide-y divide-slate-100">
                                    {ccLines.length === 0 ? (
                                        <div className="p-8 text-sm font-bold text-slate-400">No lots in this location.</div>
                                    ) : (
                                        ccLines.map((l, idx) => {
                                            const variance = Math.floor(Number(l.countedQty || 0)) - Math.floor(Number(l.systemQty || 0));
                                            return (
                                                <div key={l.lotId} className="grid grid-cols-12 px-8 py-4 items-center">
                                                    <div className="col-span-4 text-[10px] font-mono text-slate-800 break-all">{l.lotId}</div>
                                                    <div className="col-span-3 text-[10px] font-mono text-slate-700">{l.skuId}</div>
                                                    <div className="col-span-2 text-right text-[10px] font-black text-slate-700">{l.systemQty}</div>
                                                    <div className="col-span-2 text-right">
                                                        <input
                                                            type="number"
                                                            value={l.countedQty}
                                                            min={0}
                                                            onChange={(e) => {
                                                                const next = Math.max(0, Math.floor(Number(e.target.value || 0)));
                                                                setCcLines(prev => prev.map((x, j) => (j === idx ? { ...x, countedQty: next } : x)));
                                                            }}
                                                            className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black text-right outline-none focus:border-indigo-500"
                                                        />
                                                    </div>
                                                    <div className={`col-span-1 text-right text-[10px] font-black ${variance === 0 ? 'text-slate-400' : variance > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                                        {variance}
                                                    </div>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </Card>
                        </div>

                        <footer className="p-10 bg-slate-50 border-t border-slate-100 flex gap-4">
                            <button
                                type="button"
                                onClick={() => setShowCycleCount(false)}
                                className="flex-1 h-14 rounded-2xl font-black uppercase text-xs tracking-widest bg-white border border-slate-200 text-slate-500 hover:bg-slate-50 transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={async () => {
                                    await uiAction.run({
                                        label: UI_TEXT.POST,
                                        traceToken: 'TRC-WMS-CC',
                                        subjectId: ccLocationId || 'WMS',
                                        action: async () => {
                                            const locId = String(ccLocationId || '').trim();
                                            const reason = String(ccReason || '').trim();
                                            if (!locId) throw new Error('Location is required.');
                                            if (!reason) throw new Error('Reason is required.');
                                            return await inventoryService.applyCycleCountByLot({
                                                locationId: locId,
                                                reason,
                                                lines: ccLines.map(l => ({ lotId: l.lotId, countedQty: l.countedQty })),
                                                actor: 'ADMIN',
                                            } as any);
                                        },
                                        successMessageFromValue: (res: any) => `Cycle count posted: ${res.cycleCountId} 鈥?adjustedLots=${res.adjustedLots} 鈥?totalDelta=${res.totalQtyDelta}`,
                                        onSuccess: async () => {
                                            setShowCycleCount(false);
                                            setCcReason('');
                                            await refresh();
                                        },
                                    });
                                }}
                                className="flex-[2] h-14 bg-slate-900 text-white rounded-2xl font-black uppercase text-xs tracking-[0.3em] shadow-2xl hover:scale-[1.02] active:scale-95 transition-all"
                            >
                                {UI_TEXT.POST}
                            </button>
                        </footer>
                    </div>
                </div>
            )}

            {showCreate && (
                <Card className="p-6 rounded-[2rem] border border-slate-200 bg-white">
                    <div className="flex items-center justify-between gap-3">
                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.CREATE_LOCATION}</div>
                        <div className="flex gap-2">
                            <Button variant="outline" className="h-9 px-4 rounded-xl text-[10px] font-black uppercase bg-white" onClick={() => setShowCreate(false)}>Cancel</Button>
                            <Button
                                className="h-9 px-4 rounded-xl text-[10px] font-black uppercase"
                                onClick={async () => {
                                    await uiAction.run({
                                        label: 'Create location',
                                        traceToken: 'TRC-WMS-LOC',
                                        subjectId: String(draft.id || draft.name || 'LOC').trim(),
                                        action: async () => {
                                            await inventoryService.upsertLocation({
                                                id: String(draft.id || '').trim(),
                                                name: String(draft.name || '').trim(),
                                                zone: String(draft.zone || 'AVAILABLE'),
                                                isFrozen: String(draft.isFrozen) === 'true',
                                            });
                                            return true;
                                        },
                                        successMessage: 'Location saved.',
                                        onSuccess: async () => {
                                            setDraft({ id: '', name: '', zone: 'AVAILABLE', isFrozen: 'false' });
                                            setShowCreate(false);
                                            await refresh();
                                        },
                                    });
                                }}
                            >
                                {UI_TEXT.SAVE}
                            </Button>
                        </div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-4">
                        <div>
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">ID (optional)</div>
                            <input value={draft.id} onChange={(e) => setDraft(d => ({ ...d, id: e.target.value }))} className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono outline-none focus:border-indigo-500" />
                        </div>
                        <div>
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.LOCATION_NAME}</div>
                            <input value={draft.name} onChange={(e) => setDraft(d => ({ ...d, name: e.target.value }))} className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono outline-none focus:border-indigo-500" />
                        </div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-4">
                        <div>
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.LOCATION_ZONE}</div>
                            <select value={draft.zone} onChange={(e) => setDraft(d => ({ ...d, zone: e.target.value }))} className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest outline-none focus:border-indigo-500">
                                <option value="AVAILABLE">AVAILABLE</option>
                                <option value="QA">QA</option>
                                <option value="BLOCKED">BLOCKED</option>
                            </select>
                        </div>
                        <div>
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.LOCATION_FROZEN}</div>
                            <select value={draft.isFrozen} onChange={(e) => setDraft(d => ({ ...d, isFrozen: e.target.value }))} className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest outline-none focus:border-indigo-500">
                                <option value="false">false</option>
                                <option value="true">true</option>
                            </select>
                        </div>
                    </div>
                </Card>
            )}

            <Card className="p-0 overflow-hidden border-none shadow-2xl rounded-[3rem] bg-white">
                <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-10 py-6 text-[9px] font-black uppercase tracking-widest italic">
                    <div className="col-span-5">Location</div>
                    <div className="col-span-3">Zone</div>
                    <div className="col-span-2">Frozen</div>
                    <div className="col-span-2 text-right">Action</div>
                </div>
                <div className="divide-y divide-slate-100">
                    {loading ? (
                        <div className="p-10 text-sm font-bold text-slate-400">Loading...</div>
                    ) : (
                        locations.map((l) => (
                            <div key={l.id} className="grid grid-cols-12 px-10 py-5 items-center">
                                <div className="col-span-5">
                                    <div className="text-xs font-black text-slate-900">{l.name}</div>
                                    <div className="text-[9px] font-mono text-slate-400">{l.id}</div>
                                </div>
                                <div className="col-span-3 text-[10px] font-mono text-slate-700">{l.zone}</div>
                                <div className="col-span-2 text-[10px] font-mono text-slate-700">{String(l.isFrozen)}</div>
                                <div className="col-span-2 text-right">
                                    <Button
                                        variant="outline"
                                        className="h-8 px-3 rounded-xl text-[10px] font-black uppercase bg-white"
                                        onClick={async () => {
                                            await uiAction.run({
                                                label: Boolean(l.isFrozen) ? 'Unfreeze location' : 'Freeze location',
                                                traceToken: 'TRC-WMS-LOC',
                                                subjectId: l.id,
                                                action: async () => {
                                                    await inventoryService.setLocationFrozen({ locationId: l.id, isFrozen: !Boolean(l.isFrozen) });
                                                    return true;
                                                },
                                                successMessage: 'Location updated.',
                                                onSuccess: async () => {
                                                    await refresh();
                                                },
                                            });
                                        }}
                                    >
                                        {Boolean(l.isFrozen) ? 'Unfreeze' : 'Freeze'}
                                    </Button>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </Card>

            <Card className="p-0 overflow-hidden border-none shadow-2xl rounded-[3rem] bg-white">
                <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-10 py-6 text-[9px] font-black uppercase tracking-widest italic">
                    <div className="col-span-4">{UI_TEXT.LOTS}</div>
                    <div className="col-span-3">SKU</div>
                    <div className="col-span-2">Qty</div>
                    <div className="col-span-3">Location</div>
                </div>
                <div className="divide-y divide-slate-100">
                    {loading ? (
                        <div className="p-10 text-sm font-bold text-slate-400">Loading...</div>
                    ) : lots.length === 0 ? (
                        <div className="p-10 text-sm font-bold text-slate-400">No lots yet.</div>
                    ) : (
                        lots.map((lot) => (
                            <div key={lot.id} className="grid grid-cols-12 px-10 py-5 items-center">
                                <div className="col-span-4">
                                    <div className="text-xs font-black text-slate-900">{lot.id}</div>
                                    <div className="text-[9px] font-mono text-slate-400">{new Date(lot.receivedAt).toISOString().slice(0, 19)}</div>
                                </div>
                                <div className="col-span-3 text-[10px] font-mono text-slate-700">{lot.skuId}</div>
                                <div className="col-span-2 text-[10px] font-mono text-slate-700">{Number(lot.qtyOnHand || 0)}</div>
                                <div className="col-span-3 text-[10px] font-mono text-slate-700">{lot.locationId}</div>
                            </div>
                        ))
                    )}
                </div>
            </Card>
        </div>
    );
};

const InventoryAdjustmentModal: React.FC<{
    skuOptions: { label: string; value: string }[];
    onClose: () => void;
    onSuccess: () => Promise<void>;
}> = ({ skuOptions, onClose, onSuccess }) => {
    const uiAction = useUiActionRunner();
    const [skuId, setSkuId] = useState(skuOptions[0]?.value || '');
    const [qtyDeltaRaw, setQtyDeltaRaw] = useState('0');
    const [remark, setRemark] = useState('');

    const submit = async () => {
        await uiAction.run({
            label: 'Adjust stock',
            traceToken: `TRC-INV-ADJ-${skuId}`,
            subjectId: skuId,
            action: async () => {
                const qtyDelta = Number(qtyDeltaRaw);
                await inventoryService.manualAdjustStock({ skuId, qtyDelta, remark });
                return true;
            },
            successMessage: 'Stock adjusted.',
            onSuccess: async () => {
                await onSuccess();
                onClose();
            },
        });
    };

    return (
        <div className="fixed inset-0 z-[260] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4">
            <div className="bg-white rounded-[3.5rem] w-full max-w-2xl shadow-3xl overflow-hidden animate-in zoom-in-95 duration-300 border border-slate-100">
                <header className="px-10 py-10 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                    <div>
                        <h2 className="text-3xl font-black text-slate-900 tracking-tighter uppercase">{UI_TEXT.ADJUST_TITLE}</h2>
                        <p className="text-[10px] font-black text-slate-400 mt-2 uppercase tracking-[0.2em] italic">{UI_TEXT.ADJUST_SUBTITLE}</p>
                    </div>
                    <button onClick={onClose} className="w-12 h-12 rounded-full hover:bg-slate-200 flex items-center justify-center text-slate-300 text-2xl transition-all">
                        鉁?                    </button>
                </header>

                <div className="p-10 space-y-8">
                    <UiActionBanner status={uiAction.status} error={uiAction.error} info={uiAction.info} />

                    <div className="grid grid-cols-2 gap-6">
                        <div>
                            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-2">{UI_TEXT.SKU}</label>
                            <select
                                value={skuId}
                                onChange={e => setSkuId(e.target.value)}
                                className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all appearance-none cursor-pointer"
                            >
                                {skuOptions.map(opt => (
                                    <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-2">{UI_TEXT.QTY_DELTA}</label>
                            <input
                                type="number"
                                value={qtyDeltaRaw}
                                onChange={e => setQtyDeltaRaw(e.target.value)}
                                className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-2">{UI_TEXT.REMARK}</label>
                        <textarea
                            value={remark}
                            onChange={e => setRemark(e.target.value)}
                            rows={5}
                            className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all resize-none"
                        />
                    </div>
                </div>

                <footer className="p-10 bg-slate-50 border-t border-slate-100 flex gap-4">
                    <button
                        type="button"
                        onClick={onClose}
                        className="flex-1 h-16 rounded-2xl font-black uppercase text-xs tracking-widest bg-white border border-slate-200 text-slate-400 hover:bg-slate-50 transition-colors"
                    >
                        {UI_TEXT.CANCEL}
                    </button>
                    <button
                        type="button"
                        disabled={uiAction.status === 'RUNNING'}
                        onClick={submit}
                        className="flex-[2] h-16 bg-slate-900 text-white rounded-2xl font-black uppercase text-xs tracking-[0.3em] shadow-2xl hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-50"
                    >
                        {uiAction.status === 'RUNNING' ? '...' : UI_TEXT.SUBMIT}
                    </button>
                </footer>
            </div>
        </div>
    );
};

const OperationsPanel: React.FC = () => {
    const uiAction = useUiActionRunner();
    const [lots, setLots] = useState<StockLot[]>([]);
    const [loading, setLoading] = useState(true);
    const [shipOrderId, setShipOrderId] = useState('');
    const [shipSkuId, setShipSkuId] = useState('');
    const [shipLotId, setShipLotId] = useState('');
    const [shipQty, setShipQty] = useState(1);
    const [issueMoId, setIssueMoId] = useState('');
    const [issueSkuId, setIssueSkuId] = useState('');
    const [issueLotId, setIssueLotId] = useState('');
    const [issueQty, setIssueQty] = useState(1);

    const refreshLots = async () => {
        setLoading(true);
        try {
            const rows = await inventoryService.listLots({ limit: 200 });
            setLots(rows);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        refreshLots();
    }, []);

    useEffect(() => {
        const ctx = getFocusContext();
        const orderId = String(ctx.focusOrderId || '').trim();
        const moId = String(ctx.focusMoId || '').trim();
        if (orderId) setShipOrderId(orderId);
        if (moId) setIssueMoId(moId);
        if (orderId || moId) clearFocusContext(['focusOrderId', 'focusMoId']);
    }, []);

    const skuOptions = useMemo(() => {
        const unique = new Set<string>();
        lots.forEach((l) => {
            const sku = String((l as any).skuId || '').trim();
            if (sku) unique.add(sku);
        });
        return Array.from(unique.values()).sort();
    }, [lots]);

    useEffect(() => {
        if (!shipSkuId && skuOptions.length > 0) setShipSkuId(skuOptions[0]);
        if (!issueSkuId && skuOptions.length > 0) setIssueSkuId(skuOptions[0]);
    }, [skuOptions, shipSkuId, issueSkuId]);

    const shipLots = useMemo(() => {
        return lots.filter((l) => String((l as any).skuId || '').trim() === shipSkuId && Number((l as any).qtyOnHand || 0) > 0);
    }, [lots, shipSkuId]);

    const issueLots = useMemo(() => {
        return lots.filter((l) => String((l as any).skuId || '').trim() === issueSkuId && Number((l as any).qtyOnHand || 0) > 0);
    }, [lots, issueSkuId]);

    useEffect(() => {
        if (!shipLotId || !shipLots.some((l) => String((l as any).id) === shipLotId)) {
            setShipLotId(shipLots[0] ? String((shipLots[0] as any).id) : '');
        }
    }, [shipLotId, shipLots]);

    useEffect(() => {
        if (!issueLotId || !issueLots.some((l) => String((l as any).id) === issueLotId)) {
            setIssueLotId(issueLots[0] ? String((issueLots[0] as any).id) : '');
        }
    }, [issueLotId, issueLots]);

    const shipSelectedLot = shipLots.find((l) => String((l as any).id) === shipLotId) || shipLots[0];
    const issueSelectedLot = issueLots.find((l) => String((l as any).id) === issueLotId) || issueLots[0];
    const shipMaxQty = shipSelectedLot ? Math.max(0, Math.floor(Number((shipSelectedLot as any).qtyOnHand || 0))) : 0;
    const issueMaxQty = issueSelectedLot ? Math.max(0, Math.floor(Number((issueSelectedLot as any).qtyOnHand || 0))) : 0;

    useEffect(() => {
        if (shipMaxQty > 0) setShipQty((prev) => Math.min(Math.max(1, prev), shipMaxQty));
    }, [shipMaxQty]);

    useEffect(() => {
        if (issueMaxQty > 0) setIssueQty((prev) => Math.min(Math.max(1, prev), issueMaxQty));
    }, [issueMaxQty]);

    return (
        <div className="space-y-6">
            <header className="flex items-end justify-between">
                <div>
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.OPS_TITLE}</div>
                    <div className="mt-1 text-sm font-bold text-slate-500">Post outbound shipments or production issues by lot.</div>
                </div>
                <Button variant="outline" className="h-10 px-5 rounded-2xl bg-white text-[10px] font-black uppercase" onClick={refreshLots}>
                    {UI_TEXT.OPS_REFRESH}
                </Button>
            </header>

            <UiActionBanner status={uiAction.status} error={uiAction.error} info={uiAction.info} />

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <Card className="p-6 rounded-[2rem] border border-slate-100">
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.OPS_SHIP_TITLE}</div>
                    <div className="mt-4 grid grid-cols-12 gap-3 items-end">
                        <div className="col-span-12 md:col-span-6">
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.OPS_SO_ID}</div>
                            <input
                                value={shipOrderId}
                                onChange={(e) => setShipOrderId(String(e.target.value || '').trim())}
                                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-4 text-[11px] font-mono outline-none focus:border-indigo-500"
                                placeholder="SO-2024-001"
                            />
                        </div>
                        <div className="col-span-12 md:col-span-6">
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.OPS_SKU}</div>
                            <select
                                value={shipSkuId}
                                onChange={(e) => setShipSkuId(String(e.target.value || ''))}
                                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-4 text-[11px] font-mono outline-none focus:border-indigo-500"
                            >
                                {skuOptions.map((sku) => (
                                    <option key={sku} value={sku}>
                                        {sku}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="col-span-12 md:col-span-8">
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.OPS_LOT}</div>
                            <select
                                value={shipLotId}
                                onChange={(e) => setShipLotId(String(e.target.value || ''))}
                                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-4 text-[11px] font-mono outline-none focus:border-indigo-500"
                            >
                                {shipLots.map((l: any) => (
                                    <option key={l.id} value={l.id}>
                                        {l.id} | {l.locationId} | onHand {Math.floor(Number(l.qtyOnHand || 0))}
                                    </option>
                                ))}
                            </select>
                            {shipSkuId && shipLots.length === 0 && (
                                <div className="mt-2 text-[10px] font-bold text-rose-600">{UI_TEXT.OPS_NO_LOTS}</div>
                            )}
                        </div>
                        <div className="col-span-12 md:col-span-4">
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.OPS_QTY} (max {shipMaxQty})</div>
                            <input
                                type="number"
                                min={1}
                                max={shipMaxQty}
                                value={shipQty}
                                onChange={(e) => {
                                    const next = Math.max(1, Math.min(shipMaxQty || 1, Math.floor(Number(e.target.value || 1))));
                                    setShipQty(next);
                                }}
                                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-4 text-[11px] font-black outline-none focus:border-indigo-500"
                            />
                        </div>
                    </div>
                    <div className="mt-4 flex justify-end">
                        <Button
                            className="h-11 px-6 rounded-xl bg-emerald-600 text-white text-[10px] font-black uppercase"
                            disabled={loading}
                            onClick={async () => {
                                await uiAction.run({
                                    label: UI_TEXT.OPS_POST_SHIP,
                                    traceToken: shipOrderId ? `TRC-SALES-${shipOrderId}` : 'TRC-SALES-UNKNOWN',
                                    subjectId: shipOrderId || 'SALES',
                                    action: async () => {
                                        const soId = String(shipOrderId || '').trim();
                                        const skuId = String(shipSkuId || '').trim();
                                        const lotId = String(shipLotId || '').trim();
                                        const qty = Math.max(1, Math.floor(Number(shipQty || 0)));
                                        if (!soId) throw new Error('Sales order is required.');
                                        if (!skuId) throw new Error('SKU is required.');
                                        if (!lotId) throw new Error('Lot is required.');
                                        await inventoryService.shipToSalesFromLot({
                                            soId,
                                            skuId,
                                            lotId,
                                            qty,
                                            traceTokenOverride: `TRC-SALES-${soId}`,
                                        });
                                        return true;
                                    },
                                    successMessage: `Shipment posted for ${shipOrderId}.`,
                                    onSuccess: async () => {
                                        await refreshLots();
                                    },
                                });
                            }}
                        >
                            {UI_TEXT.OPS_POST_SHIP}
                        </Button>
                    </div>
                </Card>

                <Card className="p-6 rounded-[2rem] border border-slate-100">
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.OPS_ISSUE_TITLE}</div>
                    <div className="mt-4 grid grid-cols-12 gap-3 items-end">
                        <div className="col-span-12 md:col-span-6">
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.OPS_MO_ID}</div>
                            <input
                                value={issueMoId}
                                onChange={(e) => setIssueMoId(String(e.target.value || '').trim())}
                                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-4 text-[11px] font-mono outline-none focus:border-indigo-500"
                                placeholder="MO-2024-001"
                            />
                        </div>
                        <div className="col-span-12 md:col-span-6">
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.OPS_SKU}</div>
                            <select
                                value={issueSkuId}
                                onChange={(e) => setIssueSkuId(String(e.target.value || ''))}
                                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-4 text-[11px] font-mono outline-none focus:border-indigo-500"
                            >
                                {skuOptions.map((sku) => (
                                    <option key={sku} value={sku}>
                                        {sku}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="col-span-12 md:col-span-8">
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.OPS_LOT}</div>
                            <select
                                value={issueLotId}
                                onChange={(e) => setIssueLotId(String(e.target.value || ''))}
                                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-4 text-[11px] font-mono outline-none focus:border-indigo-500"
                            >
                                {issueLots.map((l: any) => (
                                    <option key={l.id} value={l.id}>
                                        {l.id} | {l.locationId} | onHand {Math.floor(Number(l.qtyOnHand || 0))}
                                    </option>
                                ))}
                            </select>
                            {issueSkuId && issueLots.length === 0 && (
                                <div className="mt-2 text-[10px] font-bold text-rose-600">{UI_TEXT.OPS_NO_LOTS}</div>
                            )}
                        </div>
                        <div className="col-span-12 md:col-span-4">
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.OPS_QTY} (max {issueMaxQty})</div>
                            <input
                                type="number"
                                min={1}
                                max={issueMaxQty}
                                value={issueQty}
                                onChange={(e) => {
                                    const next = Math.max(1, Math.min(issueMaxQty || 1, Math.floor(Number(e.target.value || 1))));
                                    setIssueQty(next);
                                }}
                                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-4 text-[11px] font-black outline-none focus:border-indigo-500"
                            />
                        </div>
                    </div>
                    <div className="mt-4 flex justify-end">
                        <Button
                            className="h-11 px-6 rounded-xl bg-indigo-600 text-white text-[10px] font-black uppercase"
                            disabled={loading}
                            onClick={async () => {
                                await uiAction.run({
                                    label: UI_TEXT.OPS_POST_ISSUE,
                                    traceToken: issueMoId ? `TRC-PROD-${issueMoId}` : 'TRC-PROD-UNKNOWN',
                                    subjectId: issueMoId || 'PROD',
                                    action: async () => {
                                        const moId = String(issueMoId || '').trim();
                                        const skuId = String(issueSkuId || '').trim();
                                        const lotId = String(issueLotId || '').trim();
                                        const qty = Math.max(1, Math.floor(Number(issueQty || 0)));
                                        if (!moId) throw new Error('MO id is required.');
                                        if (!skuId) throw new Error('SKU is required.');
                                        if (!lotId) throw new Error('Lot is required.');
                                        await inventoryService.issueToProductionFromLot({
                                            moId,
                                            skuId,
                                            lotId,
                                            qty,
                                            traceTokenOverride: `TRC-PROD-${moId}`,
                                        });
                                        return true;
                                    },
                                    successMessage: `Material issue posted for ${issueMoId}.`,
                                    onSuccess: async () => {
                                        await refreshLots();
                                    },
                                });
                            }}
                        >
                            {UI_TEXT.OPS_POST_ISSUE}
                        </Button>
                    </div>
                </Card>
            </div>
        </div>
    );
};

const InventoryRow: React.FC<{ item: UnifiedInventoryView; onOpen: () => void }> = ({ item, onOpen }) => (
    <div className="grid grid-cols-12 py-10 px-12 items-center hover:bg-slate-50/80 transition-all group border-b border-slate-100 relative cursor-pointer" onClick={onOpen}>
        <div className="col-span-3 flex items-center gap-6">
            <div className="w-16 h-16 rounded-[1.8rem] bg-slate-900 text-white flex items-center justify-center text-3xl shadow-xl group-hover:rotate-6 transition-transform">
                {item.category === 'MATERIAL' ? '馃У' : '馃摝'}
            </div>
            <div className="min-w-0">
                <div className="text-base font-black text-slate-900 truncate uppercase tracking-tighter">{item.name}</div>
                <div className="flex items-center gap-3 mt-1.5">
                    <Badge status={item.category} size="sm" />
                    <span className="text-[9px] font-mono text-slate-400">ID: {item.id}</span>
                </div>
            </div>
        </div>

        <div className="col-span-1.5 text-center border-r border-slate-50">
            <div className="text-xl font-black text-slate-900 italic">{item.physicalOnHand}</div>
            <div className="text-[8px] font-black text-slate-400 uppercase mt-1">浠撳偍瀹炵墿</div>
        </div>

        <div className="col-span-1.5 text-center border-r border-slate-50">
            <div className={`text-xl font-black italic transition-all duration-500 ${item.inTransitQty > 0 ? 'text-blue-600 scale-110' : 'text-slate-300'}`}>
                {item.inTransitQty}
            </div>
            <div className="text-[8px] font-black text-slate-400 uppercase mt-1">In transit</div>
        </div>

        <div className="col-span-1.5 text-center border-r border-slate-50">
            <div className={`text-xl font-black italic transition-all duration-500 ${item.lockedQty > 0 ? 'text-amber-600' : 'text-slate-300'}`}>
                {item.lockedQty}
            </div>
            <div className="text-[8px] font-black text-slate-400 uppercase mt-1">鎴樼暐閿佸畾</div>
        </div>

        <div className="col-span-1.5 text-center">
            <div className={`text-3xl font-black italic tracking-tighter transition-colors ${item.availableToPromise < 0 ? 'text-rose-600 animate-pulse' : 'text-emerald-600'}`}>
                {item.availableToPromise}
            </div>
            <div className="text-[8px] font-black text-indigo-600 uppercase mt-1">浼肩劧鍙敤 (ATP)</div>
        </div>

        <div className="col-span-3 text-right">
             <ReasoningBadge surprise={item.surpriseScore} reasoning={item.surpriseScore > 0.5 ? 'Supply risk detected' : 'Causal chain stable'} />
        </div>
    </div>
);

export const InventoryView: React.FC = () => {
    const [data, setData] = useState<UnifiedInventoryView[]>([]);
    const [loading, setLoading] = useState(true);
    const [activeSchema, setActiveSchema] = useState<ViewSchema | null>(null);
    const [isAdjustOpen, setIsAdjustOpen] = useState(false);
    const [tab, setTab] = useState<'INVENTORY' | 'WMS' | 'OPS'>('INVENTORY');
    const [inventoryQuery, setInventoryQuery] = useState('');

    const refresh = async () => {
        setLoading(true);
        const snapshot = await inventoryAclService.getStableInventorySnapshot();
        setData(snapshot);
        setLoading(false);
    };

    useEffect(() => { 
        refresh(); 
        // 馃К 鏍稿績鍝嶅簲锛氬綋瀹為獙瀹ゅ垏鎹㈢増鏈垨鏂紑鎬荤嚎鏃讹紝绔嬪埢瑙﹀彂鏈湴鏁版嵁鎶曞奖閲嶇畻
        causalEngine.onConfigChange(refresh);
    }, []);

    useEffect(() => {
        const ctx = getFocusContext();
        const focusOrderId = String((ctx as any).focusOrderId || '').trim();
        const focusMoId = String((ctx as any).focusMoId || '').trim();
        if (focusOrderId || focusMoId) {
            setTab('OPS');
            return;
        }
        const skuId = String((ctx as any).focusSkuId || '').trim();
        if (!skuId) return;
        setTab('INVENTORY');
        setInventoryQuery(skuId);
        clearFocusContext(['focusSkuId']);
    }, []);

    const openEdit = async (id: string) => {
        const schema = await viewSchemaAssembler.assembleInventorySchema(id);
        setActiveSchema(schema);
    };

    const visibleData = React.useMemo(() => {
        const q = inventoryQuery.trim();
        if (!q) return data;
        return rankQuickSearch(
            data,
            q,
            (it) => `${it.id} ${it.name} ${String((it as any).category || '')} ${String((it as any).uom || '')}`,
            { limit: data.length }
        ).map((h) => h.item);
    }, [data, inventoryQuery]);

    return (
        <div className="space-y-12 animate-in fade-in pb-32 h-full flex flex-col">
            {activeSchema && (
                <GenericFormEngine 
                    schema={activeSchema} 
                    onClose={() => setActiveSchema(null)} 
                    onSuccess={refresh}
                />
            )}
            {isAdjustOpen && (
                <InventoryAdjustmentModal
                    skuOptions={data.map(d => ({ value: d.id, label: `${d.name} (${d.id})` }))}
                    onClose={() => setIsAdjustOpen(false)}
                    onSuccess={refresh}
                />
            )}

            <header className="flex justify-between items-end px-4">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase leading-none italic">{UI_TEXT.TITLE}</h1>
                    <p className="text-slate-400 mt-4 font-bold uppercase text-[10px] tracking-[0.4em] border-l-4 border-indigo-600 pl-6">
                        {`${causalEngine.activeVersion.toUpperCase()} PROJECTION | ${causalEngine.isBusAlive ? 'BUS_ONLINE' : 'BUS_OFFLINE'}`}
                    </p>
                    <div className="mt-4 flex gap-2">
                        <button onClick={() => setTab('INVENTORY')} className={`px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest ${tab === 'INVENTORY' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{UI_TEXT.TAB_INVENTORY}</button>
                        <button onClick={() => setTab('WMS')} className={`px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest ${tab === 'WMS' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{UI_TEXT.TAB_WMS}</button>
                        <button onClick={() => setTab('OPS')} className={`px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest ${tab === 'OPS' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{UI_TEXT.TAB_OPERATIONS}</button>
                    </div>
                </div>
                <div className="flex gap-4">
                    <Button variant="outline" className="h-16 px-10 rounded-2xl bg-white font-black text-xs" onClick={() => setIsAdjustOpen(true)}>{UI_TEXT.ADJUST}</Button>
                    <Button variant="outline" className="h-16 px-10 rounded-2xl bg-white font-black text-xs" onClick={refresh}>{UI_TEXT.FORCE_REFRESH}</Button>
                </div>
            </header>

            {tab === 'INVENTORY' ? (
                <Card className="flex-1 p-0 overflow-hidden border-none shadow-3xl rounded-[4rem] bg-white flex flex-col">
                    <div className="px-12 py-6 border-b border-slate-100">
                        <div className="grid grid-cols-12 gap-4 items-end">
                            <div className="col-span-12 md:col-span-7">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.SEARCH}</div>
                                <SearchInput
                                    value={inventoryQuery}
                                    onChange={(e) => setInventoryQuery(String((e.target as any).value || ''))}
                                    className="mt-2"
                                    placeholder={UI_TEXT.SEARCH_PLACEHOLDER}
                                />
                            </div>
                            <div className="col-span-12 md:col-span-5 flex items-center justify-end">
                                <div className="text-[10px] font-mono text-slate-500">Showing {visibleData.length}/{data.length}</div>
                            </div>
                        </div>
                    </div>
                    <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-12 py-6 text-[9px] font-black uppercase tracking-[0.4em] italic border-b border-white/5">
                        <div className="col-span-3">SKU 韬唤</div>
                        <div className="col-span-1.5 text-center">瀹炵墿</div>
                        <div className="col-span-1.5 text-center">In transit</div>
                        <div className="col-span-1.5 text-center">閿佸畾</div>
                        <div className="col-span-1.5 text-center">浼肩劧鍙敤 (ATP)</div>
                        <div className="col-span-3 text-right">鍥犳灉褰掑洜 (AI)</div>
                    </div>
                    <div className="flex-1 overflow-y-auto custom-scrollbar">
                        {loading ? (
                            <div className="p-60 text-center flex flex-col items-center gap-6 animate-pulse font-black text-slate-300">杞藉叆鐘舵€佹姇褰变腑...</div>
                        ) : (
                            visibleData.map(item => <InventoryRow key={item.id} item={item} onOpen={() => openEdit(item.id)} />)
                        )}
                    </div>
                </Card>
            ) : tab === 'WMS' ? (
                <WmsPanel />
            ) : (
                <OperationsPanel />
            )}
            <AIInsightBadge text={`Projection active: ${causalEngine.activeVersion.toUpperCase()}. Switching versions recalculates causal state from the matching events.`} />
        </div>
    );
};

export const inventoryPlugin: PluginDefinition = {
    id: 'inventory',
    name: '搴撳瓨涓績 (WMS)',
    version: '41.1.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>,
    component: InventoryView
};








