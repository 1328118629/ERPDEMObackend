
import React, { useEffect, useState } from 'react';
import { Card, Badge, AIInsightBadge, Button } from '../../ui/components/SharedUI';
import { PluginDefinition, GateTrace } from '../../types';
import { metaSchemaService, DomainContextMeta } from '../../application/MetaSchemaService';
import { GlobalTopologyGraph } from '../../ui/components/GlobalTopologyGraph';
import { gateService } from '../../application/GateService';

const GateTraceRow: React.FC<{ trace: GateTrace }> = ({ trace }) => (
    <div className="grid grid-cols-12 py-6 px-8 items-center hover:bg-slate-50 transition-all border-b border-slate-100 group">
        <div className="col-span-3">
            <div className="text-[10px] font-black text-indigo-600 uppercase tracking-widest mb-1">Decision ID</div>
            <div className="text-sm font-black text-slate-900 truncate">{trace.decisionId}</div>
            <div className="text-[9px] font-mono text-slate-400 mt-1">Audit: {trace.id}</div>
        </div>
        <div className="col-span-2 px-4">
             <div className="text-[9px] font-black text-slate-400 uppercase mb-2">门控筛选比</div>
             <div className="flex items-center gap-3">
                <span className="text-lg font-black text-slate-800">{trace.selectedIds.length} / {trace.candidates.length}</span>
                <div className="w-12 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="bg-indigo-500 h-full" style={{ width: `${(trace.selectedIds.length / trace.candidates.length) * 100}%` }}></div>
                </div>
             </div>
        </div>
        <div className="col-span-4 px-6">
            <div className="text-[9px] font-black text-slate-400 uppercase mb-2">拦截原因 (Top Blockers)</div>
            <div className="flex flex-wrap gap-2">
                {Object.values(trace.rejectionReasons).slice(0, 2).map((reason, i) => (
                    <span key={i} className="px-2 py-0.5 bg-rose-50 text-rose-600 text-[8px] font-black rounded-lg border border-rose-100 uppercase">{reason}</span>
                ))}
                {trace.rejectedIds.length === 0 && <span className="text-[9px] text-emerald-500 font-bold italic">No logical blockages detected.</span>}
            </div>
        </div>
        <div className="col-span-3 text-right">
             <div className="text-[9px] font-black text-slate-400 uppercase mb-1">因果锚点</div>
             <div className="text-[10px] font-mono font-bold text-indigo-400 bg-indigo-50 inline-block px-2 py-1 rounded-lg">
                EVT: {trace.triggerEventId.split('-').pop()}
             </div>
        </div>
    </div>
);

const GovernanceView: React.FC = () => {
    const [tab, setTab] = useState<'TOPOLOGY' | 'GATES'>('TOPOLOGY');
    const [mesh, setMesh] = useState<DomainContextMeta[]>([]);
    const [gateTraces, setGateTraces] = useState<GateTrace[]>([]);

    useEffect(() => {
        setMesh(metaSchemaService.getGlobalMesh());
        setGateTraces(gateService.getAllTraces().reverse());
        const timer = setInterval(() => {
            setGateTraces(gateService.getAllTraces().reverse());
        }, 2000);
        return () => clearInterval(timer);
    }, []);

    return (
        <div className="flex flex-col gap-10 animate-in fade-in select-none pb-40">
            <header className="flex justify-between items-end bg-slate-900 p-12 rounded-[4.5rem] shadow-3xl relative overflow-hidden border border-white/10">
                <div className="absolute right-0 top-0 p-12 opacity-[0.03] text-[200px] font-black italic select-none pointer-events-none uppercase text-white">GCG</div>
                
                <div className="relative z-10">
                    <div className="flex items-center gap-6 mb-6">
                        <h1 className="text-5xl font-black text-white tracking-tighter uppercase leading-none italic">全域门控治理 (GCG)</h1>
                        <Badge status="CAUSAL_INTEGRITY_SAFE" size="sm" />
                    </div>
                    <div className="flex gap-4 mt-8 bg-white/5 p-2 rounded-[2rem] border border-white/10 w-fit backdrop-blur-xl">
                        <button onClick={() => setTab('TOPOLOGY')} className={`px-8 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${tab === 'TOPOLOGY' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>架构物理拓扑</button>
                        <button onClick={() => setTab('GATES')} className={`px-8 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${tab === 'GATES' ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-white'}`}>逻辑门控审计流</button>
                    </div>
                </div>
                
                <div className="flex flex-col items-end gap-3 relative z-10">
                    <div className="px-8 py-4 bg-white/5 rounded-[2.5rem] border border-white/10 text-right">
                        <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">全域逻辑熵值</div>
                        <div className="text-4xl font-black text-indigo-400 italic">0.024 RMS</div>
                    </div>
                </div>
            </header>

            <main className="min-h-[800px]">
                {tab === 'TOPOLOGY' ? (
                    <section className="space-y-10">
                        <div className="flex items-center gap-6 px-10">
                            <span className="w-16 h-1.5 bg-slate-900 rounded-full"></span>
                            <h3 className="text-xs font-black text-slate-900 uppercase tracking-[0.6em]">
                                4-Table 跨域因果图谱 (Physical View)
                            </h3>
                        </div>
                        <GlobalTopologyGraph mesh={mesh} />
                        <AIInsightBadge text="Titans 架构观测：通过 sigma 门控逻辑，系统已在 [PLANNING] -> [R&D] 链路建立了高置信度隔离区，有效拦截了 23% 的冗余派生请求。" />
                    </section>
                ) : (
                    <section className="space-y-8">
                         <div className="flex justify-between items-center px-10">
                            <div className="flex items-center gap-4">
                                <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>
                                <h3 className="text-xs font-black text-slate-900 uppercase tracking-[0.6em]">决策逻辑门控流 (The Gating Journal)</h3>
                            </div>
                            <Button variant="outline" className="h-10 px-6 rounded-xl text-[9px] font-black uppercase">导出因果链审计包</Button>
                         </div>
                         
                         <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[3.5rem] bg-white">
                            <div className="bg-slate-950 text-white/40 px-10 py-5 grid grid-cols-12 text-[9px] font-black uppercase tracking-widest italic border-b border-white/5">
                                <div className="col-span-3">决策标识 / 会话 ID</div>
                                <div className="col-span-2 px-4">放行率 (Pass Rate)</div>
                                <div className="col-span-4 px-6">拦截逻辑分布</div>
                                <div className="col-span-3 text-right">因果始发锚点</div>
                            </div>
                            <div className="divide-y divide-slate-100 max-h-[800px] overflow-y-auto custom-scrollbar">
                                {gateTraces.length === 0 ? (
                                    <div className="p-32 text-center text-slate-300 font-black italic uppercase">等待门控脉冲触发...</div>
                                ) : gateTraces.map(t => <GateTraceRow key={t.id} trace={t} />)}
                            </div>
                         </Card>
                    </section>
                )}
            </main>
        </div>
    );
};

export const governancePlugin: PluginDefinition = {
    id: 'governance',
    name: '架构治理 (GCG)',
    version: '29.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>,
    component: GovernanceView
};
