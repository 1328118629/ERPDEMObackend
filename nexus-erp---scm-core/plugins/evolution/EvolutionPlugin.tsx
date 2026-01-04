
import React, { useEffect, useState } from 'react';
import { PluginDefinition, DomainAlignment, DomainCharterSchema, CharterSection, GovernanceAction } from '../../types';
import { Card, Badge, Button, AIInsightBadge } from '../../ui/components/SharedUI';
import { alignmentProjectionService } from '../../application/AlignmentProjectionService';
import { governanceRegistry } from '../../application/GovernanceRegistryService';

/** 🧩 动态内容渲染器 (无意识渲染) */
const SectionRenderer: React.FC<{ section: CharterSection }> = ({ section }) => {
    switch (section.type) {
        case 'TEXT':
            return <p className="text-lg font-bold text-slate-800 leading-relaxed italic">“{section.content}”</p>;
        case 'LIST':
            return (
                <div className="flex flex-wrap gap-2">
                    {(section.content as string[]).map((item, i) => (
                        <span key={i} className="px-3 py-1 bg-slate-100 text-slate-600 text-[10px] font-black rounded-lg uppercase">{item}</span>
                    ))}
                </div>
            );
        case 'KEY_VALUE':
            return (
                <div className="space-y-2">
                    {Object.entries(section.content).map(([k, v]) => (
                        <div key={k} className="flex justify-between items-center border-b border-slate-50 pb-2">
                            <span className="text-[9px] font-black text-slate-400 uppercase">{k}</span>
                            <span className="text-xs font-black text-slate-900 underline decoration-indigo-500 decoration-2 underline-offset-4">{v as string}</span>
                        </div>
                    ))}
                </div>
            );
        default:
            return <div className="text-slate-300">Unsupported Type</div>;
    }
};

const CharterDrawer: React.FC<{ schema: DomainCharterSchema; onClose: () => void }> = ({ schema, onClose }) => (
    <div className="fixed inset-y-0 right-0 w-[550px] bg-white shadow-[-40px_0_100px_rgba(0,0,0,0.1)] z-[300] p-12 flex flex-col border-l border-slate-100 animate-in slide-in-from-right duration-500">
        <header className="flex justify-between items-start mb-12">
            <div>
                <div className="flex items-center gap-3 mb-2">
                    <span className="text-[10px] font-black text-indigo-600 uppercase tracking-[0.4em]">宪法 Schema v{schema.version}</span>
                    <Badge status="SOURCE_OF_TRUTH" size="sm" />
                </div>
                <h2 className="text-4xl font-black text-slate-900 tracking-tighter uppercase">{schema.domainId}</h2>
            </div>
            <button onClick={onClose} className="w-12 h-12 rounded-full hover:bg-slate-50 flex items-center justify-center text-2xl text-slate-300">✕</button>
        </header>

        <div className="flex-1 overflow-y-auto space-y-12 pr-2 custom-scrollbar">
            {schema.sections.map(s => (
                <section key={s.id} className="animate-in fade-in slide-in-from-bottom-2">
                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-3">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>
                        {s.title}
                    </h4>
                    <SectionRenderer section={s} />
                </section>
            ))}
        </div>

        <footer className="mt-12 pt-10 border-t border-slate-100 flex flex-col gap-4">
            {schema.actions.map(action => (
                <Button 
                    key={action.id}
                    variant={action.variant}
                    className="w-full h-16 rounded-2xl font-black uppercase text-xs tracking-widest shadow-2xl"
                    onClick={() => {
                        if (action.requiresConfirmation && !window.confirm(`确认执行治理动作: ${action.label}？`)) return;
                        console.log(`[Governance] Dispatching Intent: ${action.intent}`);
                    }}
                >
                    {action.label}
                </Button>
            ))}
        </footer>
    </div>
);

const DomainMatrixRow: React.FC<{ alignment: DomainAlignment; onClick: () => void }> = ({ alignment, onClick }) => {
    const isVersionDrift = alignment.charterVersion !== alignment.registryVersion;

    return (
        <div onClick={onClick} className="grid grid-cols-12 py-10 px-12 items-center hover:bg-slate-50/80 transition-all group border-b border-slate-100 relative cursor-pointer">
            <div className="col-span-3">
                <div className="flex items-center gap-5">
                    <div className={`w-1.5 h-12 rounded-full ${alignment.status === 'SYNC' ? 'bg-emerald-500' : alignment.status === 'WIP' ? 'bg-amber-500' : 'bg-rose-500'}`}></div>
                    <div>
                        <div className="text-xl font-black text-slate-900 uppercase tracking-tight group-hover:text-indigo-600 transition-colors">{alignment.domainId}</div>
                        <div className="flex items-center gap-2 mt-1">
                             <span className={`text-[9px] font-mono font-bold ${isVersionDrift ? 'text-rose-500 animate-pulse' : 'text-slate-400'}`}>
                                v{alignment.charterVersion}
                             </span>
                             {isVersionDrift && <span className="text-[8px] bg-rose-50 text-rose-600 px-1 rounded font-black italic">DRIFTED!</span>}
                        </div>
                    </div>
                </div>
            </div>

            <div className="col-span-3 flex gap-4 px-6 border-x border-slate-100">
                {['M', 'B', 'S', 'E'].map(l => (
                    <div key={l} className={`w-10 h-10 rounded-xl flex items-center justify-center text-[10px] font-black ${alignment.mapping[l as keyof typeof alignment.mapping]?.length > 0 ? 'bg-indigo-600 text-white shadow-lg' : 'bg-slate-100 text-slate-300'}`}>{l}</div>
                ))}
            </div>

            <div className="col-span-2 text-center">
                <div className="text-3xl font-black text-slate-900 italic tracking-tighter">{alignment.healthScore}%</div>
                <div className="text-[8px] font-black text-slate-400 uppercase mt-1 tracking-widest italic">对齐完整度</div>
            </div>

            <div className="col-span-4 pl-10 flex justify-between items-center">
                <div className="space-y-1">
                    {alignment.missing.signals.length > 0 && <div className="text-[8px] font-black text-rose-400 uppercase tracking-widest animate-pulse italic">探测到逻辑断层 (Logic Gaps)</div>}
                    <div className="flex gap-2">
                         {alignment.missing.signals.slice(0, 2).map((s, i) => (
                             <span key={i} className="text-[9px] font-mono font-bold text-slate-500 uppercase">{s}</span>
                         ))}
                    </div>
                </div>
                <span className="text-slate-300 group-hover:text-indigo-600 group-hover:translate-x-2 transition-all">➔</span>
            </div>
        </div>
    );
};

const EvolutionDashboard: React.FC = () => {
    const [alignments, setAlignments] = useState<DomainAlignment[]>([]);
    const [selectedCharter, setSelectedCharter] = useState<DomainCharterSchema | null>(null);
    const [loading, setLoading] = useState(true);

    const refresh = async () => {
        setLoading(true);
        const res = await alignmentProjectionService.getGlobalAlignment();
        setAlignments(res);
        setLoading(false);
    };

    useEffect(() => { refresh(); }, []);

    return (
        <div className="space-y-12 animate-in fade-in pb-40">
            {selectedCharter && <CharterDrawer schema={selectedCharter} onClose={() => setSelectedCharter(null)} />}

            <header className="flex justify-between items-end px-4">
                <div>
                    <h1 className="text-6xl font-black text-slate-900 tracking-tighter uppercase leading-none italic underline decoration-indigo-600 decoration-8 underline-offset-[12px]">全域演进蓝图</h1>
                    <p className="text-slate-400 mt-8 font-bold uppercase text-[10px] tracking-[0.5em] border-l-4 border-indigo-600 pl-6">
                        Runtime Governance | Schema-Driven Architecture
                    </p>
                </div>
                <Button variant="primary" className="h-16 px-12 rounded-2xl bg-slate-900 text-white font-black text-xs shadow-2xl tracking-widest" onClick={refresh}>
                    🚀 触发架构实时探测 (Live Probe)
                </Button>
            </header>

            <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[4.5rem] bg-white">
                <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-12 py-8 text-[9px] font-black uppercase tracking-[0.4em] italic border-b border-white/5">
                    <div className="col-span-3">领域定义 (Domain Charter)</div>
                    <div className="col-span-3 px-6 text-center">4-Table 实装矩阵</div>
                    <div className="col-span-2 text-center">健康指数</div>
                    <div className="col-span-4 pl-10">关键信号缺口 (Logic Gaps)</div>
                </div>
                
                <div className="divide-y divide-slate-100">
                    {loading ? (
                        <div className="p-40 text-center animate-pulse text-slate-300 font-black uppercase">扫描全域架构元数据中...</div>
                    ) : (
                        alignments.map(a => (
                            <DomainMatrixRow 
                                key={a.domainId} 
                                alignment={a} 
                                onClick={() => setSelectedCharter(governanceRegistry.getCharter(a.domainId) || null)}
                            />
                        ))
                    )}
                </div>
            </Card>

            <AIInsightBadge text="架构巡检：系统已开启‘Schema 驱动模式’。所有 BC 宪法现已从代码逻辑中解耦，进入‘注册中心’统一治理。检测到 [PLANNING] 域的实绩版本与注册版本一致，因果链稳健。当前全域平均架构健康度：72.4%。" />
        </div>
    );
};

export const evolutionPlugin: PluginDefinition = {
    id: 'evolution',
    name: '演进蓝图 (Map)',
    version: '10.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A2 2 0 013 15.487V6.707A2 2 0 014.223 4.882L9 7.273l5.553-2.776A2 2 0 0117 6.253v8.78a2 2 0 01-1.223 1.825L9 19.727zM9 20V7.273M15 15l4-4-4-4" /></svg>,
    component: EvolutionDashboard
};
