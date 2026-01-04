
import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Button, Badge, UniversalFormModal, FormField, SearchInput } from '../../ui/components/SharedUI';
import { assetService, AssetRow } from '../../application/AssetService';
import { skuRegistryService } from '../../application/SkuRegistryService';
import { SkuAssetAggregate } from '../../domains/sku/domain';
import { causalEngine } from '../../core/CausalEngine';

const AssetCard: React.FC<{ asset: AssetRow }> = ({ asset }) => (
    <Card className="p-6 flex flex-col justify-between h-52 hover:shadow-2xl transition-all border-slate-100 group relative rounded-[2rem] bg-white">
        <div className="absolute top-0 right-0 p-6 opacity-[0.05] text-6xl group-hover:scale-110 transition-transform font-black italic">AST</div>
        <div>
            <div className="flex justify-between items-start mb-4 relative z-10">
                <div className="w-12 h-12 bg-slate-100 rounded-2xl flex items-center justify-center text-2xl shadow-sm">
                    {asset.id.includes('CUT') ? '✂️' : asset.id.includes('AGV') ? '🤖' : '🧵'}
                </div>
                <Badge status={asset.status} size="sm" />
            </div>
            <h4 className="font-black text-slate-900 tracking-tight">{asset.name}</h4>
            <div className="text-[10px] text-slate-400 font-mono mt-1 uppercase font-bold">{asset.model} • {asset.id}</div>
        </div>
        
        <div className="space-y-3 relative z-10">
            <div>
                <div className="flex justify-between text-[8px] font-black text-slate-400 uppercase mb-1">
                    <span>生命周期健康度</span>
                    <span className={asset.health < 60 ? 'text-rose-500' : 'text-emerald-500'}>{asset.health}%</span>
                </div>
                <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                    <div className={`h-full ${asset.health < 60 ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${asset.health}%` }}></div>
                </div>
            </div>
            <div className="flex justify-between items-center text-[9px] bg-slate-50 p-2 rounded-xl border border-slate-100 font-bold">
                <span className="text-slate-400 uppercase">下次定检:</span>
                <span className={asset.nextMaint === 'TODAY' ? 'text-rose-600 animate-pulse' : 'text-slate-700'}>{asset.nextMaint}</span>
            </div>
        </div>
    </Card>
);

const UI_TEXT = {
    SKU_SNAPSHOT_TIMELINE: 'SKU SNAPSHOT TIMELINE',
    FILTER_EVENT_TYPE: 'Filter eventType...',
    FILTER_TRACE_TOKEN: 'Filter traceToken...',
    REPLAY_TRACE: 'Replay trace',
    CLOSE: 'Close',
    NO_SNAPSHOTS: 'No snapshots for this SKU yet.',
    TRACE_EVENTS: 'TRACE EVENTS',
    COMPONENT_GRAPH: 'COMPONENT GRAPH',
    TRACE_FOCUS: 'Trace focus',
    ALL: 'ALL',
    NO_COMPONENTS: 'No BOM/component edges found for this SKU yet.',
    OPEN_COMPONENT: 'Open component',
} as const;

const short = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n)}…`);

const TraceReplayModal: React.FC<{ traceToken: string; onClose: () => void }> = ({ traceToken, onClose }) => {
    const events = causalEngine.getTraceChain(traceToken);
    return (
        <div className="fixed inset-0 z-[280] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-6 animate-in fade-in duration-200">
            <Card className="max-w-4xl w-full bg-white rounded-[3rem] shadow-3xl p-0 overflow-hidden border-none">
                <div className="px-10 py-8 bg-slate-950 text-white flex items-start justify-between">
                    <div>
                        <div className="text-[10px] font-black uppercase tracking-[0.3em] text-white/60">{UI_TEXT.TRACE_EVENTS}</div>
                        <div className="mt-2 text-xl font-black tracking-tight">{short(traceToken, 56)}</div>
                        <div className="mt-2 text-[10px] font-mono text-white/50">{events.length} events</div>
                    </div>
                    <Button variant="ghost" className="text-white/70 hover:text-white hover:bg-white/10 rounded-2xl" onClick={onClose}>
                        {UI_TEXT.CLOSE}
                    </Button>
                </div>
                <div className="p-8 max-h-[70vh] overflow-auto custom-scrollbar space-y-3">
                    {events.map((e, idx) => (
                        <div key={`${e.id}-${idx}`} className="p-5 rounded-2xl border border-slate-100 bg-white hover:bg-slate-50 transition-colors">
                            <div className="flex items-center justify-between gap-4">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-[10px] font-black text-slate-500 shrink-0">
                                        {idx + 1}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="text-xs font-black text-slate-900 truncate">{e.eventType}</div>
                                        <div className="mt-1 text-[10px] font-mono text-slate-400 truncate">
                                            id={short(String(e.id), 20)} • subject={short(String(e.subjectId || '-'), 20)}
                                        </div>
                                    </div>
                                </div>
                                <div className="text-[10px] font-mono text-slate-400 shrink-0">
                                    {new Date(e.occurredOn).toISOString()}
                                </div>
                            </div>
                            {e.decisionOutput && (
                                <div className="mt-3 text-[11px] font-mono text-slate-700 break-words bg-slate-50 border border-slate-100 rounded-2xl p-4">
                                    {short(JSON.stringify(e.decisionOutput), 420)}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </Card>
        </div>
    );
};

export const AssetView: React.FC = () => {
    const [assets, setAssets] = useState<AssetRow[]>([]);
    const [skuAssets, setSkuAssets] = useState<SkuAssetAggregate[]>([]);
    const [assetMode, setAssetMode] = useState<'EAM' | 'SKU'>('SKU');
    const [skuQuery, setSkuQuery] = useState('');
    const [selectedSkuId, setSelectedSkuId] = useState<string | null>(null);
    const [showCreate, setShowCreate] = useState(false);
    const [loading, setLoading] = useState(true);
    const [snapshotEventFilter, setSnapshotEventFilter] = useState('');
    const [snapshotTraceFilter, setSnapshotTraceFilter] = useState('');
    const [replayTraceToken, setReplayTraceToken] = useState<string | null>(null);
    const [snapshotHighOnly, setSnapshotHighOnly] = useState(false);
    const [snapshotSortByAnomaly, setSnapshotSortByAnomaly] = useState(true);
    const [graphTraceFocus, setGraphTraceFocus] = useState<string>('ALL');

    const refresh = async () => {
        setLoading(true);
        const [data, skuData] = await Promise.all([
            assetService.getAssets(),
            skuRegistryService.listAssets()
        ]);
        setAssets(data);
        setSkuAssets(skuData);
        setLoading(false);
    };

    useEffect(() => { refresh(); }, []);

    const filteredSkuAssets = skuAssets.filter(a => {
        const q = skuQuery.trim().toLowerCase();
        if (!q) return true;
        return a.id.toLowerCase().includes(q) || a.master.displayName.toLowerCase().includes(q);
    });

    const selectedSku = selectedSkuId ? skuAssets.find(a => a.id === selectedSkuId) : null;
    const snapshots = selectedSku?.extension?.eventSnapshots || [];
    const getSnapshotAnomalyScore = (s: any): number => {
        const surprise = Number(s?.evidence?.surpriseValue);
        const gate = Number(s?.evidence?.gateScore);
        const score = Number.isFinite(surprise) ? surprise : Number.isFinite(gate) ? gate : 0;
        return Number.isFinite(score) ? score : 0;
    };

    const filteredSnapshots = snapshots.filter(s => {
        const eventOk = !snapshotEventFilter.trim() || String(s.eventType).toLowerCase().includes(snapshotEventFilter.trim().toLowerCase());
        const traceOk = !snapshotTraceFilter.trim() || String(s.traceToken).toLowerCase().includes(snapshotTraceFilter.trim().toLowerCase());
        const anomalyScore = getSnapshotAnomalyScore(s);
        const anomalyOk = !snapshotHighOnly || anomalyScore >= 0.5;
        return eventOk && traceOk && anomalyOk;
    });

    const orderedSnapshots = [...filteredSnapshots].sort((a: any, b: any) => {
        if (snapshotSortByAnomaly) return getSnapshotAnomalyScore(b) - getSnapshotAnomalyScore(a);
        return new Date(b.at).getTime() - new Date(a.at).getTime();
    });

    // --- Component graph (product -> components), derived from SKU snapshot evidence ---
    const componentEdges = selectedSku
        ? skuAssets.flatMap(a => {
              const snaps = (a as any)?.extension?.eventSnapshots || [];
              return snaps
                  .filter((s: any) => s?.role === 'COMPONENT' && String(s?.evidence?.parentSkuId || '') === selectedSku.id)
                  .map((s: any) => ({
                      componentSkuId: a.id,
                      componentName: a.master?.displayName || a.id,
                      at: s.at,
                      traceToken: String(s.traceToken || ''),
                      triggerEventId: String(s.triggerEventId || ''),
                      bomRequiredQty: Number(s?.evidence?.bomRequiredQty) || 0,
                      itemQty: Number(s?.evidence?.itemQty) || 0,
                      anomaly: getSnapshotAnomalyScore(s),
                  }));
          })
        : [];

    const graphTraces = Array.from(new Set(componentEdges.map(e => String(e.traceToken || '')).filter((t): t is string => Boolean(t)))).slice(0, 12);
    const focusedEdges = componentEdges.filter(e => graphTraceFocus === 'ALL' || e.traceToken === graphTraceFocus);

    const componentSummary = (() => {
        const map = new Map<
            string,
            {
                componentSkuId: string;
                componentName: string;
                totalBomRequiredQty: number;
                totalItemQty: number;
                uses: number;
                lastAt: Date;
                traces: Set<string>;
                maxAnomaly: number;
                lastTriggerEventId: string;
            }
        >();
        for (const e of focusedEdges) {
            const prev = map.get(e.componentSkuId);
            const at = new Date(e.at);
            if (!prev) {
                map.set(e.componentSkuId, {
                    componentSkuId: e.componentSkuId,
                    componentName: e.componentName,
                    totalBomRequiredQty: e.bomRequiredQty,
                    totalItemQty: e.itemQty,
                    uses: 1,
                    lastAt: at,
                    traces: new Set([e.traceToken]),
                    maxAnomaly: e.anomaly,
                    lastTriggerEventId: e.triggerEventId,
                });
            } else {
                prev.totalBomRequiredQty += e.bomRequiredQty;
                prev.totalItemQty += e.itemQty;
                prev.uses += 1;
                prev.maxAnomaly = Math.max(prev.maxAnomaly, e.anomaly);
                prev.traces.add(e.traceToken);
                if (at.getTime() >= prev.lastAt.getTime()) {
                    prev.lastAt = at;
                    prev.lastTriggerEventId = e.triggerEventId;
                }
            }
        }
        return [...map.values()].sort((a, b) => b.totalBomRequiredQty - a.totalBomRequiredQty || b.uses - a.uses);
    })();

    const createFields: FormField[] = [
        { name: 'name', label: '资产名称', type: 'text', placeholder: '例如: 自动化铺布机 #3', required: true },
        { name: 'model', label: '设备型号', type: 'text', placeholder: '输入制造商型号', required: true },
        { name: 'purchasePrice', label: '预计采购单价 (¥)', type: 'number', placeholder: '0.00', required: true },
        { name: 'reason', label: '申购技术理由', type: 'textarea', placeholder: '说明扩充产能的需求背景...' }
    ];

    return (
        <div className="space-y-8 animate-in fade-in pb-12">
            {replayTraceToken && <TraceReplayModal traceToken={replayTraceToken} onClose={() => setReplayTraceToken(null)} />}
            {showCreate && (
                <UniversalFormModal 
                    title="固定资产采购申请" 
                    subtitle="CAPEX 流程：申请将推送至财务中心审计" 
                    fields={createFields} 
                    onClose={() => setShowCreate(false)} 
                    onSubmit={async (val) => {
                        await assetService.registerNewAsset(val);
                        setShowCreate(false);
                        refresh();
                    }} 
                />
            )}

            <header className="flex justify-between items-center">
                <div>
                    <h2 className="text-3xl font-black text-slate-900 tracking-tighter uppercase italic">核心生产资产 (EAM)</h2>
                    <p className="text-slate-400 text-xs font-bold mt-1">资产全生命周期管理：从采购申领到报废核销</p>
                </div>
                <div className="flex items-center gap-3">
                    <div className="flex gap-1 p-1.5 bg-slate-100 rounded-2xl shadow-inner">
                        <button
                            onClick={() => setAssetMode('SKU')}
                            className={`px-5 py-2 text-[10px] font-black rounded-xl transition-all ${assetMode === 'SKU' ? 'bg-white text-slate-900 shadow' : 'text-slate-500'}`}
                        >
                            SKU Registry
                        </button>
                        <button
                            onClick={() => setAssetMode('EAM')}
                            className={`px-5 py-2 text-[10px] font-black rounded-xl transition-all ${assetMode === 'EAM' ? 'bg-white text-slate-900 shadow' : 'text-slate-500'}`}
                        >
                            Equipment (EAM)
                        </button>
                    </div>
                    {assetMode === 'EAM' && (
                        <Button variant="primary" className="bg-slate-900 rounded-2xl h-14 px-8 font-black uppercase text-xs shadow-2xl tracking-widest" onClick={() => setShowCreate(true)}>
                            + 申购新设备/资产
                        </Button>
                    )}
                </div>
            </header>

            {assetMode === 'EAM' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                    {assets.map(a => <AssetCard key={a.id} asset={a} />)}
                </div>
            ) : (
                <div className="grid grid-cols-12 gap-6">
                    <div className="col-span-12 xl:col-span-5 space-y-4">
                        <div className="flex items-center justify-between gap-3">
                            <SearchInput
                                placeholder="Search skuId or name..."
                                className="flex-1"
                                value={skuQuery}
                                onChange={(e: any) => setSkuQuery(e.target.value)}
                            />
                            <Button
                                variant="outline"
                                className="h-12 px-6 rounded-2xl font-black text-[10px] uppercase bg-white"
                                onClick={async () => {
                                    setLoading(true);
                                    try {
                                        const refreshed = await skuRegistryService.listAssets();
                                        setSkuAssets(refreshed);
                                    } finally {
                                        setLoading(false);
                                    }
                                }}
                            >
                                刷新
                            </Button>
                        </div>

                        <Card className="p-0 overflow-hidden rounded-[2.5rem] border-slate-100 bg-white shadow-xl">
                            <div className="px-6 py-5 bg-slate-950 text-white/60 text-[9px] font-black uppercase tracking-widest grid grid-cols-12">
                                <div className="col-span-5">SKU</div>
                                <div className="col-span-4">Name</div>
                                <div className="col-span-3 text-right">On Hand</div>
                            </div>
                            <div className="divide-y divide-slate-100 max-h-[520px] overflow-auto custom-scrollbar">
                                {filteredSkuAssets.map(a => (
                                    <button
                                        key={a.id}
                                        onClick={async () => {
                                            setSelectedSkuId(a.id);
                                            const refreshed = await skuRegistryService.refreshSku(a.id);
                                            setSkuAssets(prev => prev.map(x => (x.id === a.id ? refreshed : x)));
                                        }}
                                        className={`w-full text-left px-6 py-5 grid grid-cols-12 items-center hover:bg-indigo-50/30 transition-all ${
                                            selectedSkuId === a.id ? 'bg-indigo-50/60' : ''
                                        }`}
                                    >
                                        <div className="col-span-5">
                                            <div className="text-xs font-black text-slate-900">{a.id}</div>
                                            <div className="text-[10px] font-mono text-slate-400 uppercase mt-1">{a.master.category}</div>
                                        </div>
                                        <div className="col-span-4">
                                            <div className="text-[11px] font-bold text-slate-700 truncate">{a.master.displayName}</div>
                                        </div>
                                        <div className="col-span-3 text-right">
                                            <div className="text-sm font-black text-slate-900">{a.business.contexts.inventory.onHand}</div>
                                            <div className="text-[9px] font-mono text-slate-400">AVL {a.business.contexts.inventory.available}</div>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </Card>
                    </div>

                    <div className="col-span-12 xl:col-span-7 space-y-6">
                        {!selectedSku ? (
                            <Card className="p-12 rounded-[2.5rem] bg-white border-slate-100 shadow-xl">
                                <div className="text-sm font-black text-slate-900">Select a SKU to inspect its assetization state.</div>
                                <div className="text-xs text-slate-400 font-bold mt-2">
                                    This panel shows 4-table aligned data (Master/Business/Extension/State Vector).
                                </div>
                            </Card>
                        ) : (
                            <>
                                <Card className="p-10 rounded-[2.5rem] bg-white border-slate-100 shadow-xl">
                                    <div className="flex items-start justify-between gap-6">
                                        <div>
                                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">SKU ASSET MASTER</div>
                                            <div className="mt-2 text-2xl font-black text-slate-900">{selectedSku.master.displayName}</div>
                                            <div className="mt-2 text-xs font-mono text-slate-500">{selectedSku.id}</div>
                                        </div>
                                        <div className="text-right">
                                            <Badge status={selectedSku.master.category} size="sm" />
                                            <div className="mt-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">UOM</div>
                                            <div className="text-sm font-black text-slate-900">{selectedSku.business.uom}</div>
                                        </div>
                                    </div>
                                </Card>

                                <div className="grid grid-cols-3 gap-6">
                                    <Card className="p-8 rounded-[2.5rem] bg-white border-slate-100 shadow-xl">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">INVENTORY</div>
                                        <div className="mt-4 text-3xl font-black text-slate-900">{selectedSku.business.contexts.inventory.onHand}</div>
                                        <div className="mt-2 text-[10px] font-mono text-slate-400">AVL {selectedSku.business.contexts.inventory.available}</div>
                                    </Card>
                                    <Card className="p-8 rounded-[2.5rem] bg-white border-slate-100 shadow-xl">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">PRODUCTION</div>
                                        <div className="mt-4 text-3xl font-black text-slate-900">{selectedSku.business.contexts.production.openMoCount}</div>
                                        <div className="mt-2 text-[10px] font-mono text-slate-400">OPEN_QTY {selectedSku.business.contexts.production.openQty}</div>
                                    </Card>
                                    <Card className="p-8 rounded-[2.5rem] bg-white border-slate-100 shadow-xl">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">GATING</div>
                                        <div className="mt-4 text-3xl font-black text-slate-900">{Math.round((selectedSku.business.gating.lastGateScore || 0) * 100)}%</div>
                                        <div className="mt-2 text-[10px] font-mono text-slate-400">SURPRISE {Math.round((selectedSku.business.gating.lastSurpriseValue || 0) * 100)}%</div>
                                    </Card>
                                </div>

                                <Card className="p-8 rounded-[2.5rem] bg-white border-slate-100 shadow-xl">
                                    <div className="flex items-center justify-between mb-4">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">STATE VECTOR</div>
                                        <Badge status={`DIM_${selectedSku.state.vector.length}`} size="sm" />
                                    </div>
                                    <div className="text-xs font-mono text-slate-700 break-words">
                                        {JSON.stringify({ vector: selectedSku.state.vector }, null, 0)}
                                    </div>
                                </Card>

                                <Card className="p-8 rounded-[2.5rem] bg-white border-slate-100 shadow-xl">
                                    <div className="flex items-center justify-between gap-4 mb-4">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.SKU_SNAPSHOT_TIMELINE}</div>
                                        <Badge status={`N_${orderedSnapshots.length}`} size="sm" />
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <SearchInput
                                            placeholder={UI_TEXT.FILTER_EVENT_TYPE}
                                            value={snapshotEventFilter}
                                            onChange={(e: any) => setSnapshotEventFilter(e.target.value)}
                                        />
                                        <SearchInput
                                            placeholder={UI_TEXT.FILTER_TRACE_TOKEN}
                                            value={snapshotTraceFilter}
                                            onChange={(e: any) => setSnapshotTraceFilter(e.target.value)}
                                        />
                                    </div>

                                    <div className="mt-4 flex flex-wrap items-center gap-3">
                                        <button
                                            onClick={() => setSnapshotSortByAnomaly(v => !v)}
                                            className={`px-4 py-2 rounded-2xl text-[10px] font-black uppercase border transition-colors ${
                                                snapshotSortByAnomaly ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                                            }`}
                                        >
                                            {snapshotSortByAnomaly ? 'Sort: ANOMALY' : 'Sort: TIME'}
                                        </button>
                                        <button
                                            onClick={() => setSnapshotHighOnly(v => !v)}
                                            className={`px-4 py-2 rounded-2xl text-[10px] font-black uppercase border transition-colors ${
                                                snapshotHighOnly ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-600 border-slate-200'
                                            }`}
                                        >
                                            {snapshotHighOnly ? 'High-only: ON' : 'High-only: OFF'}
                                        </button>
                                        <div className="text-[10px] font-mono text-slate-400">
                                            threshold=0.50
                                        </div>
                                    </div>

                                    <div className="mt-5 max-h-[360px] overflow-auto custom-scrollbar space-y-3">
                                        {orderedSnapshots.length === 0 ? (
                                            <div className="text-xs font-bold text-slate-400">{UI_TEXT.NO_SNAPSHOTS}</div>
                                        ) : (
                                            orderedSnapshots.map((s, idx) => (
                                                <div key={`${s.triggerEventId}-${idx}`} className="p-5 rounded-2xl border border-slate-100 bg-white hover:bg-slate-50 transition-colors">
                                                    <div className="flex items-start justify-between gap-4">
                                                        <div className="min-w-0">
                                                            <div className="text-xs font-black text-slate-900 truncate">{s.eventType}</div>
                                                            <div className="mt-1 text-[10px] font-mono text-slate-400 truncate">
                                                                role={s.role} • trigger={short(String(s.triggerEventId), 18)} • trace={short(String(s.traceToken), 18)}
                                                            </div>
                                                            <div className="mt-2 flex flex-wrap items-center gap-2">
                                                                <Badge status={`ANOM_${Math.round(getSnapshotAnomalyScore(s) * 100)}%`} size="sm" />
                                                                {typeof s?.evidence?.ruleCode === 'string' && s.evidence.ruleCode && (
                                                                    <Badge status={String(s.evidence.ruleCode)} size="sm" />
                                                                )}
                                                                {typeof s?.evidence?.sourceId === 'string' && s.evidence.sourceId && (
                                                                    <Badge status={`SRC_${String(s.evidence.sourceId)}`} size="sm" />
                                                                )}
                                                            </div>
                                                            <div className="mt-2 text-[10px] font-mono text-slate-600 bg-slate-50 border border-slate-100 rounded-xl p-3 break-words">
                                                                vec={short(JSON.stringify(s.contextVector), 140)}
                                                            </div>
                                                        </div>
                                                        <div className="shrink-0 flex flex-col items-end gap-2">
                                                            <div className="text-[10px] font-mono text-slate-400">{new Date(s.at).toISOString()}</div>
                                                            <Button
                                                                variant="outline"
                                                                className="h-9 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                                                onClick={() => setReplayTraceToken(String(s.traceToken))}
                                                            >
                                                                {UI_TEXT.REPLAY_TRACE}
                                                            </Button>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </Card>

                                <Card className="p-8 rounded-[2.5rem] bg-white border-slate-100 shadow-xl">
                                    <div className="flex items-center justify-between gap-4 mb-4">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.COMPONENT_GRAPH}</div>
                                        <Badge status={`EDGES_${focusedEdges.length}`} size="sm" />
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-2">{UI_TEXT.TRACE_FOCUS}</div>
                                        <button
                                            onClick={() => setGraphTraceFocus('ALL')}
                                            className={`px-3 py-2 rounded-2xl text-[10px] font-black uppercase border transition-colors ${
                                                graphTraceFocus === 'ALL' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                                            }`}
                                        >
                                            {UI_TEXT.ALL}
                                        </button>
                                        {graphTraces.map(t => (
                                            <button
                                                key={t}
                                                onClick={() => setGraphTraceFocus(t)}
                                                className={`px-3 py-2 rounded-2xl text-[10px] font-black uppercase border transition-colors ${
                                                    graphTraceFocus === t ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200'
                                                }`}
                                                title={t}
                                            >
                                                {short(t, 14)}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="mt-5 grid grid-cols-12 gap-4 items-start">
                                        <div className="col-span-12 lg:col-span-5">
                                            <div className="p-6 rounded-[2rem] bg-slate-950 text-white shadow-2xl border border-slate-900">
                                                <div className="text-[10px] font-black text-white/60 uppercase tracking-widest">PRODUCT</div>
                                                <div className="mt-2 text-xl font-black tracking-tight">{selectedSku.id}</div>
                                                <div className="mt-2 text-[10px] font-mono text-white/50">{selectedSku.master.displayName}</div>
                                                <div className="mt-4 grid grid-cols-2 gap-3">
                                                    <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
                                                        <div className="text-[9px] font-black uppercase tracking-widest text-white/50">ON_HAND</div>
                                                        <div className="mt-1 text-lg font-black">{selectedSku.business.contexts.inventory.onHand}</div>
                                                    </div>
                                                    <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
                                                        <div className="text-[9px] font-black uppercase tracking-widest text-white/50">AVL</div>
                                                        <div className="mt-1 text-lg font-black">{selectedSku.business.contexts.inventory.available}</div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="col-span-12 lg:col-span-7">
                                            {componentSummary.length === 0 ? (
                                                <div className="text-xs font-bold text-slate-400">{UI_TEXT.NO_COMPONENTS}</div>
                                            ) : (
                                                <div className="space-y-3">
                                                    {componentSummary.slice(0, 12).map(c => (
                                                        <div
                                                            key={c.componentSkuId}
                                                            className="p-5 rounded-[2rem] border border-slate-100 bg-white hover:bg-slate-50 transition-colors"
                                                        >
                                                            <div className="flex items-start justify-between gap-4">
                                                                <div className="min-w-0">
                                                                    <div className="text-xs font-black text-slate-900 truncate">{c.componentSkuId}</div>
                                                                    <div className="mt-1 text-[10px] font-mono text-slate-400 truncate">{c.componentName}</div>
                                                                    <div className="mt-3 flex flex-wrap items-center gap-2">
                                                                        <Badge status={`REQ_${Math.round(c.totalBomRequiredQty)}`} size="sm" />
                                                                        <Badge status={`USES_${c.uses}`} size="sm" />
                                                                        <Badge status={`MAX_ANOM_${Math.round(c.maxAnomaly * 100)}%`} size="sm" />
                                                                    </div>
                                                                    <div className="mt-2 text-[10px] font-mono text-slate-400">
                                                                        last={c.lastAt.toISOString()} • traces={c.traces.size}
                                                                    </div>
                                                                </div>
                                                                <div className="shrink-0 flex flex-col items-end gap-2">
                                                                    <Button
                                                                        variant="outline"
                                                                        className="h-9 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                                                        onClick={async () => {
                                                                            setSelectedSkuId(c.componentSkuId);
                                                                            const refreshed = await skuRegistryService.refreshSku(c.componentSkuId);
                                                                            setSkuAssets(prev => prev.map(x => (x.id === c.componentSkuId ? refreshed : x)));
                                                                        }}
                                                                    >
                                                                        {UI_TEXT.OPEN_COMPONENT}
                                                                    </Button>
                                                                    <Button
                                                                        variant="outline"
                                                                        className="h-9 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                                                        onClick={() => {
                                                                            const pick = focusedEdges.find(e => e.componentSkuId === c.componentSkuId);
                                                                            if (pick?.traceToken) setReplayTraceToken(pick.traceToken);
                                                                        }}
                                                                    >
                                                                        {UI_TEXT.REPLAY_TRACE}
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </Card>
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export const assetPlugin: PluginDefinition = {
    id: 'asset',
    name: '设备资产 (EAM)',
    version: '2.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>,
    component: AssetView
};
