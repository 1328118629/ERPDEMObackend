
import React, { useEffect, useState } from 'react';
import { PluginDefinition, ViewSchema } from '../../types';
import { Card, Badge, Button, AIInsightBadge, SearchInput } from '../../ui/components/SharedUI';
import { planningService } from '../../application/PlanningService';
import { mrpService, MrpRunResult, MrpRecommendation } from '../../application/MrpService';
import { governanceNoteService } from '../../application/GovernanceNoteService';
import { viewSchemaAssembler } from '../../application/ViewSchemaAssembler';
import { GenericFormEngine } from '../../ui/components/GenericFormEngine';
import { OrderProcurementStatusPanel } from '../../ui/components/OrderProcurementStatusPanel';
import { rankQuickSearch } from '../../ui/search/quickSearch';

const PlanningHub: React.FC<{ onNavigate?: (moduleId: string) => void }> = ({ onNavigate }) => {
    const [plan, setPlan] = useState<any>(null);
    const [activeSchema, setActiveSchema] = useState<ViewSchema | null>(null);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState<'STRATEGY' | 'MRP'>('MRP');
    const [mrpRun, setMrpRun] = useState<MrpRunResult | null>(null);
    const [mrpRunning, setMrpRunning] = useState(false);
    const [mrpError, setMrpError] = useState<string | null>(null);
    const [mrpQuery, setMrpQuery] = useState('');
    const [showMrpNote, setShowMrpNote] = useState(false);
    const [mrpNoteDraft, setMrpNoteDraft] = useState('');
    const [focusOrderIdDraft, setFocusOrderIdDraft] = useState<string>(() => String(window.localStorage.getItem('nexus:focusOrderId') || '').trim());
    const [focusTraceDraft, setFocusTraceDraft] = useState<string>(() => String(window.localStorage.getItem('nexus:focusTraceToken') || '').trim());
    const [focusAppliedAt, setFocusAppliedAt] = useState<number>(0);

    const refresh = async () => {
        setLoading(true);
        const activePlan = await planningService.getActivePlan();
        if (activePlan) {
            setPlan(activePlan);
        }
        setLoading(false);
    };

    useEffect(() => { refresh(); }, []);

    const focusedOrderId = String(window.localStorage.getItem('nexus:focusOrderId') || '').trim();
    const focusedTraceToken = String(window.localStorage.getItem('nexus:focusTraceToken') || '').trim();

    const openEdit = async () => {
        if (!plan) return;
        const schema = await viewSchemaAssembler.assemblePlanningSchema(plan.id);
        setActiveSchema(schema);
    };

    if (loading) return <div className="p-40 text-center animate-pulse text-slate-300 font-black uppercase tracking-widest">Connecting planning kernel...</div>;

    if (!plan) return (
        <div className="h-full flex items-center justify-center">
            <Card className="p-20 text-center rounded-[4rem]">
                <div className="text-6xl mb-8">🔭</div>
                <h2 className="text-2xl font-black text-slate-900 mb-4">暂无活跃企划</h2>
                <Button variant="primary">创建 2025 战略总纲</Button>
            </Card>
        </div>
    );

    const visibleRecs = (() => {
        const recs = mrpRun?.recommendations || [];
        const q = mrpQuery.trim();
        if (!q) return recs;
        return rankQuickSearch(
            recs,
            q,
            (r) => `${r.id} ${r.action} ${r.skuId} ${r.skuName} ${r.category} ${r.requiredQty} ${r.uom}`,
            { limit: recs.length }
        ).map((h) => h.item);
    })();

    return (
        <div className="space-y-12 animate-in fade-in pb-40">
            {activeSchema && (
                <GenericFormEngine 
                    schema={activeSchema} 
                    onClose={() => setActiveSchema(null)} 
                    onSuccess={refresh}
                />
            )}

            <header className="flex justify-between items-end px-4">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase leading-none italic">{plan.master.code}</h1>
                    <p className="text-slate-400 mt-4 font-bold uppercase text-[10px] tracking-[0.4em] border-l-4 border-indigo-600 pl-6">
                        Strategic Planning Hub | ViewSchema Controlled
                    </p>
                </div>
                <div className="flex gap-4">
                    <div className="flex gap-1 p-1.5 bg-slate-100 rounded-2xl shadow-inner h-16 items-center">
                        <button
                            onClick={() => setActiveTab('MRP')}
                            className={`px-6 py-2 text-[10px] font-black rounded-xl transition-all ${
                                activeTab === 'MRP' ? 'bg-white text-slate-900 shadow' : 'text-slate-500'
                            }`}
                        >
                            MRP
                        </button>
                        <button
                            onClick={() => setActiveTab('STRATEGY')}
                            className={`px-6 py-2 text-[10px] font-black rounded-xl transition-all ${
                                activeTab === 'STRATEGY' ? 'bg-white text-slate-900 shadow' : 'text-slate-500'
                            }`}
                        >
                            Strategy
                        </button>
                    </div>
                    <Button variant="outline" className="h-16 px-10 rounded-2xl bg-white font-black text-xs uppercase" onClick={openEdit}>🖊️ 编辑预算策略</Button>
                    <Button 
                        disabled={plan.master.status === 'PUBLISHED'}
                        className={`h-16 px-12 rounded-2xl font-black uppercase text-xs shadow-3xl transition-all ${plan.master.status === 'PUBLISHED' ? 'bg-emerald-500 text-white' : 'bg-slate-900 text-white'}`}
                        onClick={() => planningService.publishAndDerive(plan.id).then(refresh)}
                    >
                        {plan.master.status === 'PUBLISHED' ? '✓ 企划已发布并锁定' : '🚀 发布战略指令'}
                    </Button>
                </div>
            </header>

            <Card className="p-8 rounded-[3rem] bg-white border border-slate-100 shadow-sm">
                <div className="flex items-start justify-between gap-6">
                    <div>
                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-[0.35em]">Focused order (handoff)</div>
                        <div className="mt-2 text-xs font-bold text-slate-600">Set once, then Planning/Production/Finance can render the same procurement state.</div>
                    </div>
                    <div className="flex gap-2">
                        <Button
                            variant="outline"
                            className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                            onClick={() => {
                                window.localStorage.removeItem('nexus:focusOrderId');
                                window.localStorage.removeItem('nexus:focusTraceToken');
                                setFocusOrderIdDraft('');
                                setFocusTraceDraft('');
                                setFocusAppliedAt(Date.now());
                            }}
                        >
                            Clear
                        </Button>
                        <Button
                            className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase"
                            onClick={() => {
                                const oid = String(focusOrderIdDraft || '').trim();
                                const tt = String(focusTraceDraft || '').trim();
                                if (oid) window.localStorage.setItem('nexus:focusOrderId', oid);
                                if (tt) window.localStorage.setItem('nexus:focusTraceToken', tt);
                                if (oid && !tt) window.localStorage.setItem('nexus:focusTraceToken', `TRC-SALES-${oid}`);
                                setFocusAppliedAt(Date.now());
                            }}
                        >
                            Apply
                        </Button>
                    </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                        <div className="text-[9px] font-black text-slate-400 uppercase">OrderId</div>
                        <input
                            value={focusOrderIdDraft}
                            onChange={(e) => setFocusOrderIdDraft(e.target.value)}
                            className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                        />
                    </div>
                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                        <div className="text-[9px] font-black text-slate-400 uppercase">TraceToken</div>
                        <input
                            value={focusTraceDraft}
                            onChange={(e) => setFocusTraceDraft(e.target.value)}
                            className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                        />
                    </div>
                </div>
                <div className="mt-2 text-[10px] font-mono text-slate-400">
                    Tip: Sales will set these automatically when you click “Go to module”.
                </div>
                {focusedOrderId && focusedTraceToken && (
                    <div className="mt-6" key={String(focusAppliedAt)}>
                        <OrderProcurementStatusPanel orderId={focusedOrderId} traceToken={focusedTraceToken} onNavigate={onNavigate} />
                    </div>
                )}
            </Card>

            {activeTab === 'MRP' ? (
                <div className="space-y-8">
                    {mrpError && (
                        <Card className="p-6 bg-rose-50 border border-rose-200 rounded-[2rem]">
                            <div className="text-[10px] font-black text-rose-700 uppercase tracking-widest">MRP failed</div>
                            <div className="mt-2 text-xs font-mono text-rose-800 break-words">{mrpError}</div>
                            <div className="mt-4">
                                <Button
                                    variant="outline"
                                    className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase bg-white"
                                    onClick={() => {
                                        setMrpNoteDraft(mrpError ? `MRP error: ${mrpError}\n\nNext action:` : '');
                                        setShowMrpNote(v => !v);
                                    }}
                                >
                                    Add note
                                </Button>
                            </div>
                        </Card>
                    )}
                    {mrpError && showMrpNote && (
                        <Card className="p-6 bg-white border border-slate-200 rounded-[2rem]">
                            <div className="flex items-start justify-between gap-6">
                                <div>
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Debug note (Extension)</div>
                                    <div className="mt-1 text-xs text-slate-500 font-bold">Saved into `FinanceAggregate.acceptanceSuite` + replayable pulse.</div>
                                </div>
                                <div className="flex gap-2">
                                    <Button
                                        variant="outline"
                                        className="h-9 px-4 rounded-xl text-[10px] font-black uppercase bg-white"
                                        onClick={() => setShowMrpNote(false)}
                                    >
                                        Hide
                                    </Button>
                                    <Button
                                        className="h-9 px-4 rounded-xl text-[10px] font-black uppercase"
                                        onClick={async () => {
                                            const traceToken = mrpRun?.traceToken || `TRC-MRP-ERROR-${Date.now()}`;
                                            const triggerEventId = mrpRun?.runId ? `MRP-${mrpRun.runId}` : `MRP-UNKNOWN-${Date.now()}`;
                                            await governanceNoteService.addDebugNote({
                                                triggerEventId,
                                                subjectId: 'MRP',
                                                traceToken,
                                                note: mrpNoteDraft,
                                            });
                                            setShowMrpNote(false);
                                            setMrpNoteDraft('');
                                        }}
                                    >
                                        Save
                                    </Button>
                                </div>
                            </div>
                            <textarea
                                value={mrpNoteDraft}
                                onChange={(e) => setMrpNoteDraft(e.target.value)}
                                className="mt-4 w-full min-h-[120px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                            />
                        </Card>
                    )}

                    <Card className="p-10 rounded-[3rem] bg-white border-slate-100 shadow-xl">
                        <div className="flex items-start justify-between gap-6">
                            <div>
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Net requirements (real repo state)</div>
                                <div className="mt-2 text-sm font-bold text-slate-700">
                                    Demand from Sales (open orders) vs Supply (available stock + open MOs).
                                </div>
                                {mrpRun && (
                                    <div className="mt-3 text-[10px] font-mono text-slate-400">
                                        trace={mrpRun.traceToken} • recs={mrpRun.recommendations.length} • at={mrpRun.createdAt}
                                    </div>
                                )}
                            </div>
                            <Button
                                className="h-14 px-8 rounded-2xl font-black uppercase text-xs tracking-widest"
                                disabled={mrpRunning}
                                onClick={async () => {
                                    setMrpError(null);
                                    setMrpRunning(true);
                                    try {
                                        const res = await mrpService.runMrp();
                                        setMrpRun(res);
                                    } catch (e: any) {
                                        setMrpError(e?.message || 'Unknown error');
                                    } finally {
                                        setMrpRunning(false);
                                    }
                                }}
                            >
                                {mrpRunning ? 'Running...' : 'Run MRP'}
                            </Button>
                        </div>
                    </Card>

                    <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[4rem] bg-white">
                        <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-10 py-6 text-[9px] font-black uppercase tracking-widest italic">
                            <div className="col-span-2">Action</div>
                            <div className="col-span-4">SKU</div>
                            <div className="col-span-2 text-right">Req Qty</div>
                            <div className="col-span-3">Evidence</div>
                            <div className="col-span-1 text-right">Exec</div>
                        </div>
                        <div className="px-10 py-6 border-b border-slate-100">
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Search recommendations</div>
                            <SearchInput
                                value={mrpQuery}
                                onChange={(e) => setMrpQuery(String((e.target as any).value || ''))}
                                className="mt-2"
                                placeholder="Search SKU / action / category…"
                            />
                            <div className="mt-2 text-[10px] font-mono text-slate-500">
                                Showing {visibleRecs.length}/{(mrpRun?.recommendations || []).length}
                            </div>
                        </div>
                        <div className="divide-y divide-slate-100">
                            {visibleRecs.map((r: MrpRecommendation) => (
                                <div key={r.id} className="grid grid-cols-12 px-10 py-6 items-center hover:bg-slate-50 transition-colors">
                                    <div className="col-span-2">
                                        <Badge status={r.action} size="sm" />
                                    </div>
                                    <div className="col-span-4">
                                        <div className="text-sm font-black text-slate-900">{r.skuId}</div>
                                        <div className="text-[10px] font-bold text-slate-400">{r.skuName} • {r.category}</div>
                                    </div>
                                    <div className="col-span-2 text-right">
                                        <div className="text-sm font-black text-slate-900">{r.requiredQty} {r.uom}</div>
                                    </div>
                                    <div className="col-span-3 text-[10px] font-mono text-slate-500">
                                        dmd={r.evidence.demandQty} • avl={r.evidence.available} • mo={r.evidence.openMoQty}
                                    </div>
                                    <div className="col-span-1 text-right">
                                        <Button
                                            variant="outline"
                                            className="h-9 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                            onClick={async () => {
                                                if (!mrpRun) return;
                                                await mrpService.executeRecommendation({ traceToken: mrpRun.traceToken, rec: r });
                                                const res = await mrpService.runMrp();
                                                setMrpRun(res);
                                            }}
                                        >
                                            Go
                                        </Button>
                                    </div>
                                </div>
                            ))}
                            {(mrpRun?.recommendations || []).length === 0 && (
                                <div className="px-10 py-10 text-sm font-bold text-slate-400">No shortages detected.</div>
                            )}
                            {(mrpRun?.recommendations || []).length > 0 && visibleRecs.length === 0 && (
                                <div className="px-10 py-10 text-sm font-bold text-slate-400">No recommendations match.</div>
                            )}
                        </div>
                    </Card>
                </div>
            ) : (
                <div className="grid grid-cols-12 gap-10">
                    <div className="col-span-12 lg:col-span-8">
                         <Card className="p-12 rounded-[4rem] bg-white shadow-xl relative overflow-hidden">
                            <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.4em] mb-10">波段预算分配 (Wave Quota)</h3>
                            <div className="space-y-8">
                                {plan.waves[0].quotas.map((q: any) => (
                                    <div key={q.id} className="flex justify-between items-center bg-slate-50 p-8 rounded-3xl border border-transparent hover:border-indigo-200 transition-all">
                                        <div className="flex items-center gap-6">
                                            <div className="w-16 h-16 bg-white rounded-2xl flex items-center justify-center font-black text-2xl shadow-sm">{q.category.charAt(0)}</div>
                                            <div>
                                                <div className="text-lg font-black text-slate-900 uppercase">{q.category}</div>
                                                <div className="text-xs text-slate-400 font-bold">目标毛利: {(q.targetMargin*100).toFixed(0)}%</div>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <div className="text-2xl font-black text-slate-900 italic">¥{(q.budgetLimit/10000).toFixed(0)}w</div>
                                            <div className="text-[9px] font-black text-slate-400 uppercase">品类限额 (OTB)</div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                         </Card>
                    </div>

                    <div className="col-span-12 lg:col-span-4 space-y-8">
                         <Card className="p-10 bg-slate-900 text-white rounded-[3rem] shadow-2xl relative overflow-hidden">
                            <div className="absolute right-0 top-0 p-8 opacity-10 text-6xl">💰</div>
                            <h4 className="text-[10px] font-black uppercase tracking-[0.3em] mb-8 opacity-60">OTB 实时水位</h4>
                            <div className="text-5xl font-black italic tracking-tighter">¥{(plan.snapshot.availableAmount / 10000).toFixed(0)}w</div>
                            <div className="text-[9px] font-bold mt-2 opacity-50 uppercase">剩余可用余额</div>
                         </Card>
                         <AIInsightBadge text="Planning kernel: budget is aligned to Finance via 4-table state; MRP converts demand into executable intents." />
                    </div>
                </div>
            )}
        </div>
    );
};

export const planningPlugin: PluginDefinition = {
    id: 'planning',
    name: '商品企划 (Plan)',
    version: '1.5.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" /></svg>,
    component: PlanningHub
};
