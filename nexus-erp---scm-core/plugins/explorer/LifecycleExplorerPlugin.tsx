
import React, { useState, useEffect } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button, SearchInput } from '../../ui/components/SharedUI';
import { lifecycleProbeService, SkuDigitalPulse, LifecycleMilestone } from '../../application/LifecycleProbeService';

const DomainIcon = ({ domain }: { domain: string }) => {
    switch (domain) {
        case 'PROCUREMENT': return '🛒';
        case 'INBOUND': return '👁️';
        case 'INVENTORY': return '📦';
        case 'PRODUCTION': return '🧵';
        case 'SALES': return '🛍️';
        case 'FINANCE': return '💰';
        default: return '📄';
    }
};

const TimelineNode: React.FC<{ node: LifecycleMilestone; isLast: boolean }> = ({ node, isLast }) => (
    <div className="relative pl-12 pb-10 group">
        {!isLast && <div className="absolute left-[19px] top-10 bottom-0 w-0.5 bg-slate-100 group-hover:bg-indigo-100 transition-colors"></div>}
        <div className={`absolute left-0 top-0 w-10 h-10 rounded-2xl flex items-center justify-center text-xl shadow-sm z-10 transition-all group-hover:scale-110 border-2 ${
            node.status === 'WARNING' ? 'border-rose-200 bg-rose-50' : 'border-slate-100 bg-white'
        }`}>
            <DomainIcon domain={node.domain} />
        </div>
        
        <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm group-hover:shadow-xl transition-all group-hover:-translate-y-1">
            <div className="flex justify-between items-start mb-2">
                <div>
                    <div className="flex items-center gap-3">
                        <span className="text-sm font-black text-slate-900">{node.event}</span>
                        <span className="text-[10px] font-mono text-slate-400 uppercase">{node.domain}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1 font-bold">{node.timestamp.toLocaleString()}</div>
                </div>
                {node.impactValue && (
                    <div className={`text-sm font-black ${node.impactValue.startsWith('+') ? 'text-emerald-500' : 'text-slate-900'}`}>
                        {node.impactValue}
                    </div>
                )}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed mb-4">{node.description}</p>
            <div className="flex justify-between items-center pt-4 border-t border-slate-50">
                <div className="flex items-center gap-2">
                    <div className="w-5 h-5 rounded-full bg-slate-100 flex items-center justify-center text-[8px] font-black">人</div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">执行: {node.actor}</span>
                </div>
                <button className="text-[9px] font-black text-indigo-600 uppercase tracking-widest hover:underline">穿透单据: {node.linkId} ↗</button>
            </div>
        </div>
    </div>
);

const LifecycleExplorerView: React.FC = () => {
    const [query, setQuery] = useState('');
    const [pulse, setPulse] = useState<SkuDigitalPulse | null>(null);
    const [loading, setLoading] = useState(false);

    const handleSearch = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!query) return;
        setLoading(true);
        const result = await lifecycleProbeService.probeSku(query);
        setPulse(result);
        setLoading(false);
    };

    return (
        <div className="max-w-5xl mx-auto space-y-8 animate-in fade-in duration-500">
            {/* 🔍 全局探针入口 */}
            <div className="bg-slate-900 p-10 rounded-[3rem] shadow-3xl relative overflow-hidden">
                <div className="absolute right-0 top-0 p-12 opacity-5 text-8xl font-black italic select-none text-white">PROBE</div>
                <div className="relative z-10">
                    <h2 className="text-2xl font-black text-white mb-6 tracking-tight uppercase">全生命周期资产探针</h2>
                    <form onSubmit={handleSearch} className="relative">
                        <input 
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="输入 SKUID (如 MAT-1001) 或 关键词检索全域状态表..." 
                            className="w-full h-16 bg-white/10 border-2 border-white/10 rounded-2xl px-8 text-white text-lg placeholder:text-white/20 outline-none focus:border-indigo-500 transition-all font-medium"
                        />
                        <button type="submit" className="absolute right-3 top-3 bottom-3 px-8 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-black text-xs uppercase tracking-widest transition-all">
                            执行跨表检索
                        </button>
                    </form>
                </div>
            </div>

            {loading ? (
                <div className="p-32 text-center">
                    <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                    <p className="text-slate-400 font-black text-xs uppercase tracking-[0.3em]">正在穿透全域 4-Table 状态行...</p>
                </div>
            ) : pulse ? (
                <div className="grid grid-cols-12 gap-8 items-start">
                    {/* 左侧：数字孪生快照 */}
                    <div className="col-span-12 lg:col-span-4 sticky top-10 space-y-6">
                        <Card className="p-8 border-none shadow-2xl rounded-[3rem] bg-white overflow-hidden relative">
                             <div className="absolute -right-4 -top-4 w-32 h-32 bg-indigo-500 rounded-full blur-[60px] opacity-10"></div>
                             <div className="text-[10px] font-black text-indigo-600 uppercase tracking-widest mb-2">Digital Twin Snapshot</div>
                             <h3 className="text-3xl font-black text-slate-900 tracking-tighter mb-4">{pulse.name}</h3>
                             <div className="flex items-center gap-2 mb-8">
                                <Badge status={pulse.category} size="sm" />
                                <span className="text-xs font-mono font-bold text-slate-400">ID: {pulse.skuId}</span>
                             </div>

                             <div className="grid grid-cols-2 gap-4">
                                <div className="bg-slate-50 p-4 rounded-2xl">
                                    <div className="text-[9px] font-black text-slate-400 uppercase mb-1">实物库存</div>
                                    <div className="text-2xl font-black text-slate-900">{pulse.currentStock}</div>
                                </div>
                                <div className="bg-slate-50 p-4 rounded-2xl">
                                    <div className="text-[9px] font-black text-slate-400 uppercase mb-1">质量分</div>
                                    <div className="text-2xl font-black text-emerald-500">{pulse.summary.qualityPassRate}%</div>
                                </div>
                             </div>
                             
                             <div className="mt-8 p-6 bg-indigo-50 rounded-[2rem]">
                                <div className="text-[10px] font-black text-indigo-400 uppercase mb-4 tracking-widest">经济价值回溯</div>
                                <div className="text-4xl font-black text-indigo-600 italic">¥{pulse.summary.economicValue.toLocaleString()}</div>
                                <p className="text-[9px] text-indigo-400 mt-2 font-bold uppercase">累积产生的全链路财务影响额</p>
                             </div>
                        </Card>
                        
                        <div className="p-4 text-center">
                            <p className="text-[10px] text-slate-300 font-bold uppercase italic tracking-widest">
                                Nexus Kernel v8.5 Lifecycle Probe Engine
                            </p>
                        </div>
                    </div>

                    {/* 右侧：时序脉络 */}
                    <div className="col-span-12 lg:col-span-8">
                        <div className="flex justify-between items-center mb-8 px-4">
                            <h3 className="text-xs font-black text-slate-900 uppercase tracking-[0.3em] flex items-center gap-3">
                                <span className="w-1.5 h-6 bg-indigo-600 rounded-full"></span>
                                全生命周期数字轨迹 (Historical Trace)
                            </h3>
                            <span className="text-[10px] font-bold text-slate-400 italic font-mono">{pulse.timeline.length} 状态节点已命中</span>
                        </div>

                        <div className="pr-4">
                            {pulse.timeline.map((node, i) => (
                                <TimelineNode 
                                    key={node.id} 
                                    node={node} 
                                    isLast={i === pulse.timeline.length - 1} 
                                />
                            ))}
                        </div>
                    </div>
                </div>
            ) : (
                <div className="py-40 text-center opacity-30 flex flex-col items-center">
                    <div className="text-8xl mb-8">🔭</div>
                    <p className="font-black text-slate-400 uppercase tracking-[0.4em]">输入查询条件以启动探针</p>
                    <p className="text-xs text-slate-300 mt-2">支持全模糊检索各领域状态表中的 SKUID 与 描述信息</p>
                </div>
            )}
        </div>
    );
};

export const lifecycleExplorerPlugin: PluginDefinition = {
    id: 'lifecycle_explorer',
    name: '全链路溯源 (Pulse)',
    version: '1.2.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>,
    component: LifecycleExplorerView
};
