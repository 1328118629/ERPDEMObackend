
import React, { useState, useEffect } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Button, Badge, AIInsightBadge } from '../../ui/components/SharedUI';
import { insightAgentService, InsightResponse, SurpriseNode } from '../../application/InsightAgentService';

const InsightView: React.FC = () => {
    const [mode, setMode] = useState<'SEARCH' | 'SURPRISE'>('SEARCH');
    const [query, setQuery] = useState('');
    const [result, setResult] = useState<InsightResponse | null>(null);
    const [surpriseSpace, setSurpriseSpace] = useState<{ nodes: SurpriseNode[], clusterSummary: string } | null>(null);
    const [loading, setLoading] = useState(false);

    const runAnalysis = async () => {
        if (!query) return;
        setLoading(true);
        const res = await insightAgentService.queryNexusKnowledge(query);
        setResult(res);
        setLoading(false);
    };

    const loadSurpriseSpace = async () => {
        setLoading(true);
        const res = await insightAgentService.getSurpriseSemanticSpace();
        setSurpriseSpace(res);
        setLoading(false);
    };

    useEffect(() => {
        if (mode === 'SURPRISE') loadSurpriseSpace();
    }, [mode]);

    return (
        <div className="space-y-8 animate-in fade-in pb-20">
            <header className="flex justify-between items-end bg-slate-900 p-10 rounded-[3rem] shadow-2xl relative overflow-hidden">
                <div className="absolute top-0 right-0 p-12 opacity-10 text-8xl font-black italic text-indigo-400 select-none">
                    {mode === 'SEARCH' ? 'KNOWLEDGE' : 'ENTROPY'}
                </div>
                <div className="relative z-10 w-full">
                    <div className="flex gap-4 mb-6">
                        <button 
                            onClick={() => setMode('SEARCH')}
                            className={`px-8 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${mode === 'SEARCH' ? 'bg-indigo-600 text-white shadow-xl' : 'bg-white/5 text-white/40'}`}>
                            全域语义搜索
                        </button>
                        <button 
                            onClick={() => setMode('SURPRISE')}
                            className={`px-8 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${mode === 'SURPRISE' ? 'bg-rose-600 text-white shadow-xl' : 'bg-white/5 text-white/40'}`}>
                            惊奇值空间 (Surprise Space)
                        </button>
                    </div>

                    {mode === 'SEARCH' && (
                        <div className="relative max-w-2xl">
                            <input 
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="输入业务问题，穿透 4-Table 结构..."
                                className="w-full h-16 bg-white/10 border-2 border-white/20 rounded-2xl px-8 text-white text-lg placeholder:text-white/30 outline-none focus:border-indigo-500 transition-all"
                            />
                            <button 
                                onClick={runAnalysis}
                                disabled={loading}
                                className="absolute right-3 top-3 bottom-3 px-8 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-black text-xs uppercase tracking-widest transition-all shadow-lg"
                            >
                                {loading ? '推理中...' : '深度解析'}
                            </button>
                        </div>
                    )}
                </div>
            </header>

            <main className="min-h-[500px]">
                {mode === 'SEARCH' && result && (
                    <div className="grid grid-cols-12 gap-10 animate-in slide-in-from-bottom-4">
                        <div className="col-span-12 lg:col-span-7">
                            <Card className="p-10 rounded-[3.5rem] bg-white border-none shadow-xl h-full">
                                <div className="flex justify-between items-start mb-10">
                                    <h3 className="text-xl font-black text-slate-900 uppercase tracking-tighter flex items-center gap-3">
                                        <span className="w-2 h-8 bg-indigo-600 rounded-full"></span>
                                        决策概报 (Summary)
                                    </h3>
                                    <Badge status={result.riskLevel} />
                                </div>
                                <div className="text-lg text-slate-600 leading-loose font-medium italic mb-10">“{result.summary}”</div>
                                <div className="bg-indigo-50 p-8 rounded-[2.5rem] border border-indigo-100">
                                    <h4 className="text-[10px] font-black text-indigo-600 uppercase tracking-[0.3em] mb-4">执行建议</h4>
                                    <div className="text-xl font-black text-slate-900 leading-tight">{result.suggestedAction}</div>
                                </div>
                            </Card>
                        </div>
                        <div className="col-span-12 lg:col-span-5 space-y-6">
                            {result.evidenceNodes.map((node, i) => (
                                <Card key={i} className="p-6 bg-slate-50 border-slate-200 rounded-2xl hover:scale-[1.02] transition-transform">
                                    <span className="text-xs font-black text-slate-900 font-mono block mb-2">{node.id}</span>
                                    <p className="text-[11px] text-slate-500 font-bold leading-relaxed">{node.reason}</p>
                                </Card>
                            ))}
                        </div>
                    </div>
                )}

                {mode === 'SURPRISE' && (
                    <div className="space-y-10 animate-in fade-in duration-500">
                        <div className="bg-white p-10 rounded-[3rem] border-none shadow-xl border-l-8 border-l-rose-500">
                            <h3 className="text-sm font-black text-slate-400 uppercase tracking-[0.4em] mb-4">系统惊奇值共振总结</h3>
                            <p className="text-2xl font-black text-slate-900 leading-tight tracking-tighter">
                                {loading ? "正在聚类语义信号..." : surpriseSpace?.clusterSummary}
                            </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
                            {surpriseSpace?.nodes.map(node => (
                                <Card key={node.id} className="p-8 rounded-[2.5rem] bg-slate-900 text-white relative group overflow-hidden h-[300px] flex flex-col justify-between">
                                    <div className="absolute -right-4 -top-4 w-24 h-24 bg-rose-500/20 rounded-full blur-3xl opacity-0 group-hover:opacity-100 transition-opacity"></div>
                                    <div>
                                        <div className="flex justify-between items-start mb-6">
                                            <Badge status={node.domain} size="sm" />
                                            <div className="text-rose-500 font-black text-xs font-mono">S-Score: {node.surpriseScore}</div>
                                        </div>
                                        <div className="text-[9px] font-black text-slate-500 uppercase tracking-widest mb-2">人工审核备注 (Surprise Logic)</div>
                                        <p className="text-sm font-bold text-white leading-relaxed italic line-clamp-4">“{node.reason}”</p>
                                    </div>
                                    <div className="pt-6 border-t border-white/10">
                                        <div className="text-[9px] font-black text-indigo-400 uppercase tracking-widest mb-1">AI 建议系统补丁</div>
                                        <div className="text-xs text-slate-400 font-medium">{node.impact}</div>
                                        <button className="mt-4 text-[9px] font-black text-indigo-400 uppercase tracking-widest hover:underline">部署修正脚本 →</button>
                                    </div>
                                </Card>
                            ))}
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
};

export const insightPlugin: PluginDefinition = {
    id: 'insight',
    name: '语义洞察 (Insight)',
    version: '2.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" /></svg>,
    component: InsightView
};
