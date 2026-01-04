
import React, { useEffect, useState, useMemo } from 'react';
import { PluginDefinition, StateLog } from '../../types';
import { Card, Badge, Button, AIInsightBadge } from '../../ui/components/SharedUI';
import { causalEngine } from '../../core/CausalEngine';
import { productionService } from '../../application/ProductionService';

/** 🌊 瀑布流中的单条因果链 */
const TraceTrack: React.FC<{ token: string; logs: StateLog[]; onSelect: (l: StateLog) => void }> = ({ token, logs, onSelect }) => {
    const isComplete = logs.some(l => l.status === 'COMMITTED' && l.eventType.includes('Accrued'));
    const isBroken = logs.some(l => l.status === 'REJECTED');
    const needsAction = logs.some(l => l.status === 'SUGGESTED');

    return (
        <div className={`bg-white/5 border rounded-3xl p-6 transition-all group ${needsAction ? 'border-amber-500/30 bg-amber-500/5' : 'border-white/10 hover:bg-white/10'}`}>
            <div className="flex justify-between items-center mb-6">
                <div className="flex items-center gap-3">
                    <span className="text-[10px] font-mono text-indigo-400 font-bold tracking-widest">CHAIN_ID: {token.split('-')[1]}</span>
                    {needsAction && <span className="flex h-2 w-2 rounded-full bg-amber-500 animate-ping"></span>}
                </div>
                <Badge status={isComplete ? 'CLOSED' : isBroken ? 'FAILED' : 'RESONATING'} size="sm" />
            </div>
            <div className="flex items-center gap-4 relative">
                <div className="absolute h-0.5 bg-white/10 left-6 right-6 top-1/2 -translate-y-1/2 -z-10"></div>
                {logs.map((log, i) => (
                    <div 
                        key={log.id} 
                        onClick={() => onSelect(log)}
                        className={`w-12 h-12 rounded-2xl flex flex-col items-center justify-center cursor-pointer hover:scale-110 transition-all border-2 relative ${
                            log.status === 'SUGGESTED' ? 'bg-amber-500 border-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.4)]' :
                            log.status === 'REJECTED' ? 'bg-rose-500 border-rose-300' : 
                            log.status === 'COMMITTED' && log.eventType.includes('Accrued') ? 'bg-emerald-600 border-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.3)]' :
                            'bg-indigo-600 border-indigo-400'
                        }`}
                    >
                        <span className="text-white text-xs font-black">{i + 1}</span>
                        {log.status === 'SUGGESTED' && (
                            <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-white rounded-full flex items-center justify-center text-[8px] text-amber-600 font-black shadow-md">⚖️</div>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
};

/** 📄 证据与仲裁抽屉 (该功能的终点) */
const EvidenceDrawer: React.FC<{ log: StateLog; onClose: () => void }> = ({ log, onClose }) => {
    const handleAction = async (action: 'COMMIT' | 'REJECT') => {
        await causalEngine.resolveIntent(log.id, action, 'CHIEF_FINANCIAL_OFFICER_ADMIN');
        onClose(); // 仲裁成功后关闭抽屉，你会看到瀑布流立刻增加一个绿色 Fact 节点
    };

    return (
        <div className="fixed inset-y-0 right-0 w-[550px] bg-slate-950 shadow-[-40px_0_100px_rgba(0,0,0,0.8)] z-[400] p-12 flex flex-col border-l border-white/5 animate-in slide-in-from-right duration-500">
            <header className="mb-12 flex justify-between items-start text-white">
                <div>
                    <span className="text-[10px] font-black text-indigo-400 uppercase tracking-widest mb-2 block">因果证据链剖析 / 仲裁控制台</span>
                    <h2 className="text-4xl font-black tracking-tighter uppercase">{log.eventType.split('@')[0]}</h2>
                    <p className="text-slate-500 text-xs font-bold mt-2 font-mono">NODE_REF: {log.id}</p>
                </div>
                <button onClick={onClose} className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-white text-xl transition-all">✕</button>
            </header>

            <div className="flex-1 overflow-y-auto space-y-10 pr-2 custom-scrollbar">
                <section>
                    <h4 className="text-[9px] font-black text-slate-500 uppercase mb-4 tracking-widest flex items-center gap-2">
                        <span className="w-1 h-1 rounded-full bg-slate-500"></span> 原始决策荷载 (Decision Payload)
                    </h4>
                    <div className="bg-slate-900 p-6 rounded-2xl border border-white/5 font-mono text-[11px] text-indigo-300 leading-relaxed overflow-x-auto shadow-inner">
                        {JSON.stringify(log.decisionOutput, null, 2)}
                    </div>
                </section>
                
                <section>
                    <h4 className="text-[9px] font-black text-slate-500 uppercase mb-4 tracking-widest flex items-center gap-2">
                        <span className="w-1 h-1 rounded-full bg-slate-500"></span> 策略对齐依据 (Business Policy)
                    </h4>
                    <div className="bg-indigo-500/10 p-6 rounded-2xl border border-indigo-500/20">
                        <div className="text-[11px] font-bold text-indigo-400 mb-2 uppercase tracking-widest">计件薪酬政策: {log.policyVersion || 'LATEST-V2'}</div>
                        <p className="text-xs text-slate-300 italic leading-relaxed">
                            “系统根据工厂实绩（OEE）自动核算出提成金额。由于该节点属于‘意图（Intent）’，必须经过财务岗位进行最终合规确认后方可产生账务事实。”
                        </p>
                    </div>
                </section>

                <section className="flex justify-between items-end bg-white/5 p-6 rounded-3xl border border-white/5">
                    <div>
                        <h4 className="text-[9px] font-black text-slate-500 uppercase mb-2 tracking-widest">推理置信度</h4>
                        <div className="text-4xl font-black text-white italic">{(log.confidence * 100).toFixed(1)}%</div>
                    </div>
                    <Badge status={log.status} />
                </section>
            </div>

            {log.status === 'SUGGESTED' ? (
                <footer className="mt-12 pt-10 border-t border-white/10">
                    <div className="text-[9px] font-black text-rose-400 uppercase tracking-[0.2em] mb-6 text-center animate-pulse">⚠️ 注意：核准此动作将立即产生财务凭证事实</div>
                    <div className="grid grid-cols-2 gap-4">
                        <Button variant="danger" className="h-16 rounded-2xl font-black uppercase text-[10px] tracking-widest" onClick={() => handleAction('REJECT')}>拒绝入账</Button>
                        <Button variant="primary" className="h-16 bg-indigo-600 rounded-2xl font-black uppercase text-[10px] tracking-widest shadow-2xl shadow-indigo-600/40" onClick={() => handleAction('COMMIT')}>核准并过账</Button>
                    </div>
                </footer>
            ) : (
                <div className="mt-12 pt-10 border-t border-white/10 text-center">
                    <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest italic">该因果节点已完成生命周期，无法再次操作</span>
                </div>
            )}
        </div>
    );
};

const ResonanceMonitorView: React.FC = () => {
    const [tokens, setTokens] = useState<string[]>([]);
    const [selectedLog, setSelectedLog] = useState<StateLog | null>(null);
    const [history, setHistory] = useState<StateLog[]>([]);

    useEffect(() => {
        const timer = setInterval(() => {
            setTokens(causalEngine.getRecentTraces(8));
            setHistory(causalEngine.getFullHistory());
        }, 800);
        return () => clearInterval(timer);
    }, []);

    const pendingCount = history.filter(l => l.status === 'SUGGESTED').length;

    return (
        <div className="space-y-12 animate-in fade-in pb-40 relative">
            {selectedLog && <EvidenceDrawer log={selectedLog} onClose={() => setSelectedLog(null)} />}

            <header className="flex justify-between items-end">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase leading-none italic underline decoration-indigo-500 decoration-8 underline-offset-[12px]">资源共振监控器</h1>
                    <p className="text-slate-400 mt-8 font-bold uppercase text-[10px] tracking-[0.5em] border-l-4 border-indigo-600 pl-6">
                        Loop-B Causal Resonance Monitor | Realtime Arbitration
                    </p>
                </div>
                <div className="flex gap-4">
                    {pendingCount > 0 && (
                        <div className="flex items-center gap-3 px-6 py-2 bg-amber-500 rounded-2xl text-white font-black text-xs animate-bounce shadow-xl">
                            <span>⚖️ {pendingCount} 笔激励待仲裁</span>
                        </div>
                    )}
                    <Button variant="primary" className="h-16 px-10 bg-indigo-600 rounded-2xl text-white font-black text-xs shadow-2xl" onClick={() => productionService.completeOperation('MO-2405-7333', 'EMP-101', 'MAC-SEW-001', 50)}>
                        📡 模拟物理报工脉冲
                    </Button>
                </div>
            </header>

            <div className="grid grid-cols-12 gap-10">
                {/* 1. Topology Map */}
                <div className="col-span-12">
                    <Card className="p-12 bg-white/50 backdrop-blur-xl border-none rounded-[4rem] shadow-xl overflow-hidden relative h-64 flex items-center justify-around">
                        <div className="flex flex-col items-center gap-3 relative">
                            <div className="text-2xl">🧵</div>
                            <div className="text-[10px] font-black text-slate-800 uppercase tracking-widest">制造执行</div>
                        </div>
                        <div className="w-20 h-px border-t border-dashed border-indigo-300"></div>
                        <div className="flex flex-col items-center gap-3 relative">
                            <div className="text-2xl">⚙️</div>
                            <div className="text-[10px] font-black text-slate-800 uppercase tracking-widest">资产对齐</div>
                        </div>
                        <div className="w-20 h-px border-t border-dashed border-indigo-300"></div>
                        <div className="flex flex-col items-center gap-3 relative">
                            <div className="text-2xl">👤</div>
                            <div className="text-[10px] font-black text-slate-800 uppercase tracking-widest">激励中心</div>
                        </div>
                        <div className="w-20 h-px border-t border-dashed border-rose-300 animate-pulse"></div>
                        <div className="flex flex-col items-center gap-3 relative group cursor-help">
                            <div className="text-2xl">💰</div>
                            <div className="text-[10px] font-black text-slate-800 uppercase tracking-widest">财务仲裁</div>
                            {pendingCount > 0 && (
                                <div className="absolute -top-3 -right-3 w-6 h-6 bg-rose-500 text-white rounded-full flex items-center justify-center text-[10px] font-black animate-ping"></div>
                            )}
                        </div>
                    </Card>
                </div>

                {/* 2. Waterfall Stream */}
                <div className="col-span-12 lg:col-span-8 space-y-6">
                    <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.4em] px-6">脉冲级联瀑布 (Waterfall Flow)</h3>
                    <div className="space-y-4">
                        {tokens.length === 0 ? (
                            <div className="p-32 text-center text-slate-300 italic font-black uppercase border-4 border-dashed border-slate-100 rounded-[3rem]">等待第一条因果脉冲...</div>
                        ) : tokens.map(t => (
                            <TraceTrack key={t} token={t} logs={causalEngine.getTraceChain(t)} onSelect={setSelectedLog} />
                        ))}
                    </div>
                </div>

                {/* 3. Side Panel */}
                <div className="col-span-12 lg:col-span-4 space-y-8">
                    <Card className="p-10 bg-slate-900 text-white rounded-[3rem] shadow-2xl relative overflow-hidden h-[350px]">
                        <div className="absolute right-0 top-0 p-8 opacity-10 text-6xl">🔍</div>
                        <h4 className="text-[10px] font-black text-indigo-400 uppercase mb-8 tracking-widest">操作指引</h4>
                        <div className="space-y-4 relative z-10">
                            <p className="text-xs text-slate-400 leading-relaxed font-medium">
                                1. 点击右上角 <span className="text-white">“模拟物理报工脉冲”</span>。<br/>
                                2. 在左侧瀑布流中，你会看到 <span className="text-amber-500 font-bold">黄色节点（Intent）</span> 闪烁。<br/>
                                3. <span className="text-white font-bold">关键步：</span> 点击该黄色节点，右侧将弹出证据抽屉。<br/>
                                4. 点击抽屉底部的 <span className="text-indigo-400 font-bold">“核准并过账”</span>。<br/>
                                5. 瀑布流中将出现第 4 个 <span className="text-emerald-500 font-bold">绿色节点（Fact）</span>。
                            </p>
                        </div>
                    </Card>
                    <AIInsightBadge text="资源共振提示：当前 Loop-B 的响应时延（Latency）为 240ms。系统已成功捕捉 100% 的物理一致性证据，等待财务授权以完成闭环。" />
                </div>
            </div>
        </div>
    );
};

export const resonanceMonitorPlugin: PluginDefinition = {
    id: 'resonance_monitor',
    name: '资源共振 (Resonance)',
    version: '1.2.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>,
    component: ResonanceMonitorView
};
