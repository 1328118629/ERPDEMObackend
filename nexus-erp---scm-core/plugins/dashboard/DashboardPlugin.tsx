
import React, { useEffect, useState } from 'react';
import { Card, Badge, Button, AIInsightBadge } from '../../ui/components/SharedUI';
import { PluginDefinition, StateLog } from '../../types';
import { causalEngine } from '../../core/CausalEngine';

const CoordinationBadge: React.FC<{ logId: string }> = ({ logId }) => {
    const status = causalEngine.getCoordinationStatus(logId);
    if (!status) return null;

    const entries = Array.from(status.entries());
    const successCount = entries.filter(([_, s]) => s === 'SUCCESS').length;
    const isDone = successCount === entries.length;

    return (
        <div className="flex gap-1 items-center">
            <div className={`w-1.5 h-1.5 rounded-full ${isDone ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`}></div>
            <span className="text-[8px] font-black text-slate-500 uppercase tracking-tighter">
                {successCount}/{entries.length} Synced
            </span>
        </div>
    );
};

const StatePulseItem: React.FC<{ log: StateLog }> = ({ log }) => (
    <div className="flex gap-6 items-center p-5 bg-white/5 border border-white/10 rounded-2xl group hover:bg-white/10 transition-all animate-in slide-in-from-left duration-500">
        <div className={`w-2 h-2 rounded-full shadow-[0_0_10px] ${
            log.status === 'SUGGESTED' ? 'bg-amber-500 shadow-amber-500' : 
            log.status === 'COMMITTED' ? 'bg-indigo-500 shadow-indigo-500' : 'bg-rose-500 shadow-rose-500'
        }`}></div>
        <div className="flex-1 min-w-0">
            <div className="flex justify-between items-center mb-1">
                <span className="text-[10px] font-black text-indigo-400 uppercase tracking-widest">{log.eventType}</span>
                <CoordinationBadge logId={log.id} />
            </div>
            <div className="text-xs font-bold text-slate-300 truncate">Subject: <span className="text-white font-mono">{log.subjectId}</span></div>
            <p className="text-[9px] text-slate-500 mt-1 italic truncate opacity-60">
                {JSON.stringify(log.decisionOutput)}
            </p>
        </div>
        <div className="text-right">
            <div className={`text-xs font-black ${log.confidence > 0.9 ? 'text-emerald-400' : 'text-amber-400'}`}>
                {(log.confidence * 100).toFixed(0)}%
            </div>
            <div className="text-[8px] font-black text-slate-600 uppercase mt-1">{log.status}</div>
        </div>
    </div>
);

const CockpitView: React.FC<{ onOpenGlobalSearch?: () => void }> = ({ onOpenGlobalSearch }) => {
    const [history, setHistory] = useState<StateLog[]>([]);

    useEffect(() => {
        const timer = setInterval(() => {
            setHistory(causalEngine.getFullHistory().slice(-10).reverse());
        }, 1000);
        return () => clearInterval(timer);
    }, []);

    return (
        <div className="space-y-16 animate-in fade-in duration-1000 pb-40">
            <header className="bg-slate-950 p-16 rounded-[4.5rem] shadow-3xl relative overflow-hidden border border-white/5">
                <div className="absolute right-0 top-0 p-20 opacity-[0.03] text-[320px] font-black italic select-none text-white pointer-events-none">NEURAL</div>
                <div className="relative z-10 flex flex-col xl:flex-row justify-between items-center gap-12">
                    <div className="flex items-center gap-12">
                        <div className="w-40 h-40 rounded-full border-[12px] border-indigo-500/10 flex items-center justify-center relative shadow-[0_0_80px_rgba(79,70,229,0.3)]">
                            <div className="absolute inset-0 rounded-full border-t-[12px] border-indigo-500 animate-[spin_4s_linear_infinite]"></div>
                            <div className="text-6xl font-black text-white italic tracking-tighter">V2</div>
                        </div>
                        <div>
                            <h1 className="text-5xl font-black text-white tracking-tighter uppercase leading-none mb-3 italic underline decoration-indigo-500 decoration-8 underline-offset-[12px]">因果中枢 (StateHub)</h1>
                            <p className="text-slate-500 font-bold text-lg italic uppercase tracking-widest border-l-4 border-indigo-500 pl-6 mt-4">Governance via Causal Consistency</p>
                        </div>
                    </div>
                    <div className="flex gap-4">
                        {onOpenGlobalSearch && (
                            <Button
                                variant="outline"
                                className="h-14 px-10 bg-white text-slate-900 rounded-xl font-black uppercase text-xs shadow-2xl border border-white/20 hover:border-white/60"
                                onClick={onOpenGlobalSearch}
                            >
                                Global Search
                            </Button>
                        )}
                        <Button className="h-14 px-10 bg-indigo-600 text-white rounded-xl font-black uppercase text-xs shadow-2xl" onClick={() => causalEngine.replay('PLN-2025-SS')}>因果链路重放</Button>
                    </div>
                </div>
            </header>

            <div className="grid grid-cols-12 gap-10">
                <div className="col-span-12 lg:col-span-5 space-y-8">
                    <div className="flex items-center justify-between px-6">
                        <div className="flex items-center gap-4">
                            <div className="w-2 h-2 rounded-full bg-rose-500 animate-ping"></div>
                            <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.4em]">实绩共振流 (State Pulse)</h3>
                        </div>
                        <Badge status="IDEMPOTENT_ACTIVE" size="sm" />
                    </div>
                    <Card className="bg-slate-900 border-none p-8 rounded-[3.5rem] h-[600px] flex flex-col shadow-3xl">
                        <div className="flex-1 overflow-y-auto space-y-4 pr-2 custom-scrollbar">
                            {history.length === 0 ? (
                                <div className="h-full flex items-center justify-center text-slate-700 font-black italic uppercase">等待因果信号...</div>
                            ) : history.map(log => <StatePulseItem key={log.id} log={log} />)}
                        </div>
                    </Card>
                </div>

                <div className="col-span-12 lg:col-span-7">
                     <Card className="bg-white p-12 rounded-[4rem] shadow-xl border-none h-full flex flex-col justify-center">
                        <h3 className="text-3xl font-black text-slate-900 uppercase tracking-tighter italic mb-8">架构治理报告</h3>
                        <div className="space-y-10">
                            <div className="p-8 bg-slate-50 rounded-[2.5rem] border-l-8 border-l-emerald-500">
                                <h4 className="text-[10px] font-black text-slate-400 uppercase mb-4 tracking-widest">幂等性增益 (Idempotency)</h4>
                                <p className="text-sm font-bold text-slate-800 leading-relaxed italic">
                                    “通过对 (EventType + Subject + Parent) 的语义聚合，系统在本周期内成功拦截了 12 次重复决策请求，减少了 15% 的系统熵增。”
                                </p>
                            </div>
                            <div className="p-8 bg-slate-50 rounded-[2.5rem] border-l-8 border-l-indigo-500">
                                <h4 className="text-[10px] font-black text-slate-400 uppercase mb-4 tracking-widest">因果重放覆盖 (Replayability)</h4>
                                <p className="text-sm font-bold text-slate-800 leading-relaxed italic">
                                    “全域 4-Table 结构已实现确定性重放。任何历史状态变更均可通过 TraceToken 还原其完整的决策背景与财务影响。”
                                </p>
                            </div>
                        </div>
                     </Card>
                </div>
            </div>

            <AIInsightBadge text="架构巡检：StateHub v2 已进入‘权力自治’阶段。所有 Capability 均已实现幂等性纪律。检测到‘商品企划’发布的脉冲已实现 100% 的跨域共振完成度。" />
        </div>
    );
};

export const dashboardPlugin: PluginDefinition = {
    id: 'dashboard',
    name: '中枢控制台 (StateHub)',
    version: '35.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>,
    component: CockpitView
};
