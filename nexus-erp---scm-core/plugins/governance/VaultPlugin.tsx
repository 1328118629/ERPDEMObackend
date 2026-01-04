
import React, { useState, useEffect } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button, AIInsightBadge } from '../../ui/components/SharedUI';
import { financeService } from '../../application/FinanceService';
import { ProfitAggregate } from '../../domains/finance/profitability';

const MonetaryNode: React.FC<{ node: any; isLast: boolean }> = ({ node, isLast }) => {
    const domainColors: any = {
        'DESIGN': 'border-emerald-500 text-emerald-400',
        'SOURCING': 'border-indigo-500 text-indigo-400',
        'PRODUCTION': 'border-blue-500 text-blue-400',
        'LOGISTICS': 'border-rose-500 text-rose-400'
    };
    const colorClass = domainColors[node.stage] || 'border-slate-500';

    return (
        <div className="relative pl-12 pb-12 group">
            {!isLast && <div className="absolute left-[11px] top-6 bottom-0 w-0.5 bg-slate-800"></div>}
            <div className={`absolute left-0 top-0 w-6 h-6 rounded-full border-4 bg-slate-950 z-10 transition-all group-hover:scale-125 ${colorClass}`}></div>
            
            <div className="flex justify-between items-start -mt-1">
                <div className="flex-1">
                    <div className="flex items-center gap-3 mb-1">
                        <span className={`text-[10px] font-black uppercase tracking-widest ${colorClass.split(' ')[1]}`}>{node.stage}</span>
                        <span className="text-[10px] font-mono text-slate-600">{node.timestamp.toLocaleDateString()}</span>
                    </div>
                    <h5 className="text-sm font-black text-slate-200 uppercase tracking-tight">{node.activity}</h5>
                    <div className="mt-3 bg-white/5 p-4 rounded-2xl border border-white/5 group-hover:bg-white/10 transition-colors">
                        <div className="flex justify-between items-center">
                            <span className="text-[10px] text-slate-500 font-bold">{node.detail}</span>
                            <span className="text-xs font-black text-rose-400 font-mono italic">¥{node.costImpact.toLocaleString()}</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

const ProfitTraceBoard: React.FC<{ orderId: string; onClose: () => void }> = ({ orderId, onClose }) => {
    const [data, setData] = useState<ProfitAggregate | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        financeService.getOrderProfitDetails(orderId).then(res => {
            // --- Fix: Explicitly casting result to ProfitAggregate to resolve structural type mismatch in mock data ---
            setData(res as ProfitAggregate);
            setLoading(false);
        });
    }, [orderId]);

    if (loading || !data) return (
        <div className="fixed inset-0 z-[300] bg-slate-950/90 flex items-center justify-center">
            <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
        </div>
    );

    const { master, lifecycle } = data;

    return (
        <div className="fixed inset-0 z-[300] bg-slate-950/95 backdrop-blur-3xl flex items-center justify-center p-4 md:p-10 animate-in fade-in duration-500">
            <div className="bg-[#0f172a] w-full max-w-[1400px] h-[90vh] rounded-[4rem] border border-white/10 shadow-[0_0_120px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden relative">
                
                {/* 🏷️ Header Section */}
                <header className="p-12 border-b border-white/5 flex justify-between items-start relative overflow-hidden">
                    <div className="absolute right-0 top-0 p-12 opacity-[0.03] text-[200px] font-black italic select-none text-white pointer-events-none">TRACE</div>
                    <div className="relative z-10">
                        <div className="flex items-center gap-4 mb-6">
                            <span className="px-4 py-1.5 bg-indigo-600 text-white text-[10px] font-black rounded-full uppercase tracking-[0.3em] shadow-lg shadow-indigo-600/20">Sku Profit Trace</span>
                            <Badge status="COMPLETED" size="sm" />
                        </div>
                        <h2 className="text-6xl font-black text-white tracking-tighter uppercase leading-none">{master.skuId}</h2>
                        <p className="text-slate-500 text-xs font-bold mt-4 font-mono uppercase tracking-[0.2em] flex items-center gap-4">
                            <span>Order Ref: {master.id}</span>
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-700"></span>
                            <span>Cycle: {master.cycleTimeDays} Days</span>
                        </p>
                    </div>
                    <button onClick={onClose} className="w-16 h-16 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-3xl text-white transition-all z-20">✕</button>
                </header>

                <main className="flex-1 overflow-y-auto p-12 grid grid-cols-12 gap-12 custom-scrollbar">
                    {/* 📊 Left: Financial Core & Breakdown */}
                    <div className="col-span-12 lg:col-span-7 space-y-12">
                        <div className="grid grid-cols-3 gap-6">
                            <Card className="bg-white/5 border-white/5 p-10 rounded-[3rem] flex flex-col justify-between h-52">
                                <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">订单总收入</div>
                                <div className="text-4xl font-black text-white italic">¥{master.revenue.toLocaleString()}</div>
                            </Card>
                            <Card className="bg-white/5 border-white/5 p-10 rounded-[3rem] flex flex-col justify-between h-52">
                                <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">实际总成本 (TCO)</div>
                                <div className="text-4xl font-black text-rose-500 italic">¥{master.totalActualCost.toLocaleString()}</div>
                            </Card>
                            <Card className="bg-indigo-600 border-none p-10 rounded-[3rem] flex flex-col justify-between h-52 shadow-2xl shadow-indigo-600/20">
                                <div className="text-[10px] font-black text-indigo-200 uppercase tracking-widest">订单净利 (Margin)</div>
                                <div>
                                    <div className="text-4xl font-black text-white italic">¥{master.netProfit.toLocaleString()}</div>
                                    <div className="text-xl font-black text-indigo-300 mt-1">{master.marginPct.toFixed(1)}%</div>
                                </div>
                            </Card>
                        </div>

                        <Card className="p-12 bg-white/5 border-slate-800 rounded-[4rem] relative overflow-hidden">
                            <h4 className="text-[11px] font-black text-indigo-400 uppercase tracking-[0.4em] mb-12">费用分摊结构 (TCO Breakdown)</h4>
                            <div className="space-y-12">
                                {[
                                    { label: '原材料成本 (SRM/WMS)', val: master.revenue * 0.42, color: 'bg-blue-500 shadow-[0_0_15px_rgba(59,130,246,0.5)]' },
                                    { label: '制造人工费 (MOM/HRM)', val: master.revenue * 0.18, color: 'bg-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.5)]' },
                                    { label: '物流履约费 (TMS)', val: 1200, color: 'bg-amber-500 shadow-[0_0_15px_rgba(245,158,11,0.5)]' },
                                    { label: '能耗与摊销 (IOT/EAM)', val: 450, color: 'bg-purple-500 shadow-[0_0_15px_rgba(168,85,247,0.5)]' }
                                ].map((item, i) => (
                                    <div key={i}>
                                        <div className="flex justify-between items-center text-[10px] font-black text-slate-300 mb-4 uppercase tracking-widest">
                                            <span>{item.label}</span>
                                            <span className="font-mono">¥{item.val.toLocaleString()}</span>
                                        </div>
                                        <div className="w-full h-3 bg-white/5 rounded-full overflow-hidden">
                                            <div className={`h-full transition-all duration-1000 ${item.color}`} style={{ width: `${(item.val / master.totalActualCost) * 100}%` }}></div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </Card>
                    </div>

                    {/* 🛤️ Right: The Monetary Journey */}
                    <div className="col-span-12 lg:col-span-5 bg-slate-900/40 p-12 rounded-[4rem] border border-white/5 flex flex-col">
                        <header className="mb-12">
                            <h4 className="text-[11px] font-black text-slate-500 uppercase tracking-[0.4em] italic mb-2 text-indigo-400">资金之旅 (Monetary Journey)</h4>
                            <p className="text-[9px] text-slate-600 font-bold uppercase">全生命周期状态行穿透结果</p>
                        </header>
                        <div className="flex-1">
                            {lifecycle.map((node, i) => <MonetaryNode key={i} node={node} isLast={i === lifecycle.length - 1} />)}
                        </div>
                    </div>
                </main>
            </div>
        </div>
    );
};

const VaultView: React.FC = () => {
    const [search, setSearch] = useState('');
    const [selectedId, setSelectedId] = useState<string | null>(null);

    return (
        <div className="space-y-12 animate-in fade-in pb-20">
            {selectedId && <ProfitTraceBoard orderId={selectedId} onClose={() => setSelectedId(null)} />}

            <header className="bg-slate-950 p-16 rounded-[4rem] text-white relative overflow-hidden shadow-3xl">
                <div className="absolute right-0 top-0 p-12 opacity-5 text-[220px] font-black italic select-none pointer-events-none">VAULT</div>
                <div className="relative z-10">
                    <div className="flex items-center gap-4 mb-6">
                        <Badge status="IDENTITY_LOCK_ACTIVE" />
                        <span className="text-[10px] font-black text-slate-500 uppercase tracking-[0.5em]">Nexus Blockchain-Ready Vault</span>
                    </div>
                    <h1 className="text-6xl font-black tracking-tighter uppercase mb-8">落地档案库 (The Vault)</h1>
                    <p className="text-slate-400 font-bold text-lg max-w-2xl leading-relaxed border-l-4 border-indigo-600 pl-8 italic">
                        归档已结案实体的最终因果映射。每个 ID 都是一份不可篡改的价值声明，包含从设计原子到财务分录的完整数字基因。
                    </p>
                    
                    <div className="mt-16 flex gap-6 max-w-3xl">
                        <div className="flex-1 relative group">
                            <input 
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                placeholder="输入已结案 ID (如 SO-240521-TT)..."
                                className="w-full h-20 bg-white/5 border-2 border-white/10 rounded-[1.5rem] px-10 text-white text-xl outline-none focus:border-indigo-500 transition-all font-mono"
                            />
                            <div className="absolute right-6 top-1/2 -translate-y-1/2 text-white/20 text-2xl group-focus-within:text-indigo-500 transition-colors">🔍</div>
                        </div>
                        <Button 
                            onClick={() => setSelectedId(search || 'SO-240521-TT')} 
                            className="bg-indigo-600 px-12 h-20 rounded-[1.5rem] font-black uppercase text-sm tracking-widest shadow-[0_0_30px_rgba(79,70,229,0.4)] hover:scale-[1.02] transition-all"
                        >
                            执行深度追溯
                        </Button>
                    </div>
                </div>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
                 <Card className="p-10 bg-white border-slate-100 rounded-[3.5rem] shadow-xl hover:shadow-2xl transition-all cursor-pointer group" onClick={() => setSelectedId('SO-240521-TT')}>
                    <div className="flex justify-between items-start mb-10">
                        <div className="w-16 h-16 bg-slate-900 rounded-3xl flex items-center justify-center text-3xl shadow-xl group-hover:rotate-6 transition-transform">🧥</div>
                        <div className="text-right">
                             <Badge status="COMPLETED" size="sm" />
                             <div className="text-[9px] font-mono text-slate-400 mt-2 font-bold uppercase">Archived 2025/12/20</div>
                        </div>
                    </div>
                    <h3 className="text-2xl font-black text-slate-900 mb-3 uppercase tracking-tight truncate">朋克风廓形卫衣</h3>
                    <div className="text-xs font-mono font-bold text-indigo-600 mb-12">SO-240521-TT</div>
                    
                    <div className="flex justify-between items-end border-t border-slate-50 pt-8">
                        <div>
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">实得净利</div>
                            <div className="text-3xl font-black text-emerald-600 italic">35.0%</div>
                        </div>
                        <span className="text-[10px] font-black text-slate-900 bg-slate-100 px-4 py-2 rounded-xl uppercase tracking-widest group-hover:bg-indigo-600 group-hover:text-white transition-all">解冻档案 →</span>
                    </div>
                 </Card>

                 <div className="border-4 border-dashed border-slate-200 rounded-[3.5rem] flex flex-col items-center justify-center p-12 opacity-30 hover:opacity-100 transition-opacity">
                     <div className="text-5xl mb-6">🗄️</div>
                     <p className="text-[11px] font-black uppercase tracking-[0.5em] text-center text-slate-500">更多历史数据同步中...</p>
                 </div>
            </div>
            
            <AIInsightBadge text="Titans 档案审计提示：检测到‘朋克风卫衣’在 4-Table 结构中的 Extension 表含有异常标记。虽然整体利润率达标，但物流成本受苏伊士航道波动影响产生过 12% 的惊奇偏移，已自动关联至风险补偿策略。" />
        </div>
    );
};

export const vaultPlugin: PluginDefinition = {
    id: 'vault',
    name: '落地档案库 (Vault)',
    version: '1.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" /></svg>,
    component: VaultView
};
