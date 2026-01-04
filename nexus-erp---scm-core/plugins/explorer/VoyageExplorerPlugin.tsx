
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
                    <div className="mt-3 bg-white/5 p-3 rounded-xl border border-white/5 group-hover:bg-white/10 transition-colors">
                        <div className="flex justify-between items-center">
                            <span className="text-[10px] text-slate-500 font-bold">{node.detail}</span>
                            <span className="text-xs font-black text-rose-400 font-mono">¥{node.costImpact.toLocaleString()}</span>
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
        <div className="fixed inset-0 z-[300] bg-slate-950/95 backdrop-blur-2xl flex items-center justify-center p-4 md:p-10 animate-in fade-in duration-500">
            <div className="bg-[#0f172a] w-full max-w-[1400px] h-[90vh] rounded-[4rem] border border-white/10 shadow-[0_0_100px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden relative">
                
                {/* 🏷️ Header Section */}
                <header className="p-12 border-b border-white/5 flex justify-between items-start relative overflow-hidden">
                    <div className="absolute right-0 top-0 p-12 opacity-[0.03] text-[200px] font-black italic select-none text-white pointer-events-none">PROFIT</div>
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
                            <Card className="bg-white/5 border-white/5 p-8 rounded-[2.5rem] flex flex-col justify-between h-44">
                                <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">订单收入</div>
                                <div className="text-4xl font-black text-white italic">¥{master.revenue.toLocaleString()}</div>
                            </Card>
                            <Card className="bg-white/5 border-white/5 p-8 rounded-[2.5rem] flex flex-col justify-between h-44">
                                <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">实际总成本</div>
                                <div className="text-4xl font-black text-rose-500 italic">¥{master.totalActualCost.toLocaleString()}</div>
                            </Card>
                            <Card className="bg-indigo-600 border-none p-8 rounded-[2.5rem] flex flex-col justify-between h-44 shadow-2xl shadow-indigo-600/20">
                                <div className="text-[10px] font-black text-indigo-200 uppercase tracking-widest">订单净利 (Margin)</div>
                                <div>
                                    <div className="text-4xl font-black text-white italic">¥{master.netProfit.toLocaleString()}</div>
                                    <div className="text-xl font-black text-indigo-300 mt-1">{master.marginPct.toFixed(1)}%</div>
                                </div>
                            </Card>
                        </div>

                        <Card className="p-10 bg-white/5 border-slate-800 rounded-[3.5rem] relative overflow-hidden">
                            <div className="absolute right-0 top-0 p-8 opacity-5 text-4xl">📉</div>
                            <h4 className="text-xs font-black text-indigo-400 uppercase tracking-[0.4em] mb-12">费用分摊结构 (TCO Breakdown)</h4>
                            <div className="space-y-10">
                                {[
                                    { label: '原材料成本 (SRM/WMS)', val: master.revenue * 0.42, color: 'bg-blue-500' },
                                    { label: '制造人工费 (MOM/HRM)', val: master.revenue * 0.18, color: 'bg-emerald-500' },
                                    { label: '物流履约费 (TMS)', val: 1200, color: 'bg-amber-500' },
                                    { label: '能耗与摊销 (IOT/EAM)', val: 450, color: 'bg-purple-500' }
                                ].map((item, i) => (
                                    <div key={i}>
                                        <div className="flex justify-between items-center text-[10px] font-black text-slate-300 mb-3 uppercase tracking-widest">
                                            <span>{item.label}</span>
                                            <span className="font-mono">¥{item.val.toLocaleString()}</span>
                                        </div>
                                        <div className="w-full h-2 bg-white/5 rounded-full overflow-hidden">
                                            <div className={`h-full transition-all duration-1000 ${item.color}`} style={{ width: `${(item.val / master.totalActualCost) * 100}%` }}></div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </Card>
                    </div>

                    {/* 🛤️ Right: The Monetary Journey */}
                    <div className="col-span-12 lg:col-span-5 bg-slate-900/50 p-12 rounded-[4rem] border border-white/5 flex flex-col">
                        <header className="mb-12">
                            <h4 className="text-[11px] font-black text-slate-500 uppercase tracking-[0.4em] italic mb-2">资金之旅 (Monetary Journey)</h4>
                            <p className="text-[9px] text-slate-600 font-bold uppercase">全生命周期 State 表状态行穿透结果</p>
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

const VoyageView: React.FC = () => {
    const [search, setSearch] = useState('');
    const [selectedId, setSelectedId] = useState<string | null>(null);

    return (
        <div className="space-y-12 animate-in fade-in pb-20">
            {selectedId && <ProfitTraceBoard orderId={selectedId} onClose={() => setSelectedId(null)} />}

            <header className="bg-slate-950 p-12 rounded-[4rem] text-white relative overflow-hidden shadow-3xl">
                <div className="absolute right-0 top-0 p-12 opacity-5 text-[180px] font-black italic select-none">VAULT</div>
                <div className="relative z-10">
                    <h1 className="text-5xl font-black tracking-tighter uppercase mb-6">因果遗迹库 (The Identity Vault)</h1>
                    <p className="text-slate-500 font-bold text-sm tracking-widest border-l-4 border-indigo-500 pl-4 uppercase">
                        探针已结案实体的最终因果映射 | 全生命周期利润追溯
                    </p>
                    
                    <div className="mt-12 flex gap-4 max-w-2xl">
                        <input 
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            placeholder="输入已结案 Order ID (如 SO-240521-TT)..."
                            className="flex-1 h-16 bg-white/5 border-2 border-white/10 rounded-2xl px-8 text-white text-lg outline-none focus:border-indigo-500 transition-all font-mono"
                        />
                        <Button 
                            onClick={() => setSelectedId(search || 'SO-240521-TT')} 
                            className="bg-indigo-600 px-10 h-16 rounded-2xl font-black uppercase text-xs tracking-widest shadow-2xl hover:scale-105 transition-all"
                        >
                            执行深度追溯
                        </Button>
                    </div>
                </div>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                 <Card className="p-8 bg-white border-slate-100 rounded-[3rem] shadow-xl hover:shadow-2xl transition-all cursor-pointer group" onClick={() => setSelectedId('SO-240521-TT')}>
                    <div className="flex justify-between items-start mb-8">
                        <div className="w-14 h-14 bg-slate-900 rounded-2xl flex items-center justify-center text-2xl shadow-xl group-hover:rotate-6 transition-transform">🧥</div>
                        <Badge status="COMPLETED" size="sm" />
                    </div>
                    <h3 className="text-xl font-black text-slate-900 mb-2 uppercase tracking-tight truncate">朋克风廓形卫衣</h3>
                    <div className="text-[10px] font-mono font-bold text-slate-400 mb-10">SO-240521-TT</div>
                    <div className="flex justify-between items-end border-t border-slate-50 pt-6">
                        <div>
                            <div className="text-[9px] font-black text-slate-400 uppercase">实得利润率</div>
                            <div className="text-2xl font-black text-emerald-600 italic">35.0%</div>
                        </div>
                        <span className="text-[9px] font-black text-indigo-600 uppercase tracking-widest group-hover:translate-x-1 transition-transform">追溯足迹 →</span>
                    </div>
                 </Card>

                 <div className="border-4 border-dashed border-slate-100 rounded-[3rem] flex flex-col items-center justify-center p-10 opacity-20">
                     <div className="text-4xl mb-4">🗄️</div>
                     <p className="text-[10px] font-black uppercase tracking-[0.4em] text-center">更多已结案 ID 归档中...</p>
                 </div>
            </div>
            
            <AIInsightBadge text="Titans 审计提示：通过对比‘遗迹库’中的 12 个历史相似款，当前‘朋克风卫衣’的物流履约费率比均值高出 5.2%。State 表显示这是由于苏伊士运河突发状况导致改空运的因果反馈。" />
        </div>
    );
};

export const voyageExplorerPlugin: PluginDefinition = {
    id: 'voyage_explorer',
    name: '价值流追踪 (Vault)',
    version: '2.5.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>,
    component: VoyageView
};
