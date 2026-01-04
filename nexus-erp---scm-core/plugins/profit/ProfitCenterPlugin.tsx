
import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button, AIInsightBadge } from '../../ui/components/SharedUI';
import { corporatePnLService } from '../../application/CorporatePnLService';

interface LivePnLSnapshot {
    master: { totalRevenue: number; totalCogs: number; netIncome: number; marginPct: number };
    updatedAt: Date;
}

const MetricCard: React.FC<{ label: string; value: string; sub: string; color: string; isBig?: boolean }> = ({ label, value, sub, color, isBig }) => (
    <Card className={`bg-slate-900 border-none shadow-2xl p-8 rounded-[3rem] relative overflow-hidden flex flex-col justify-between h-full group`}>
        <div className="absolute -right-4 -top-4 opacity-[0.03] text-8xl font-black italic group-hover:scale-110 transition-transform">{label.substring(0,1)}</div>
        <div>
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-[0.3em] mb-4">{label}</div>
            <div className={`font-black italic tracking-tighter ${isBig ? 'text-6xl text-white' : 'text-4xl text-slate-200'}`}>
                {value}
            </div>
        </div>
        <div className={`mt-6 text-[10px] font-bold uppercase tracking-widest ${color}`}>{sub}</div>
    </Card>
);

const ProfitCenterView: React.FC = () => {
    const [data, setData] = useState<LivePnLSnapshot | null>(null);
    const [breakdown, setBreakdown] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    const refresh = async () => {
        setLoading(true);
        const [res, costs] = await Promise.all([
            corporatePnLService.calculateLivePnL(),
            corporatePnLService.getCostBreakdown()
        ]);
        setData(res);
        setBreakdown(costs);
        setLoading(false);
    };

    useEffect(() => { refresh(); }, []);

    if (loading || !data) return <div className="h-full flex items-center justify-center text-slate-400 font-black animate-pulse uppercase tracking-[0.5em]">穿透多维会计账簿中...</div>;

    return (
        <div className="space-y-10 animate-in fade-in duration-700 pb-20">
            <header className="flex justify-between items-center">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase leading-none">盈亏决策中心 (PnL Hub)</h1>
                    <p className="text-slate-500 mt-4 font-bold italic border-l-4 border-amber-500 pl-4 uppercase text-xs tracking-widest">
                        全域数据穿透：实绩、成本、履约、三费一体化核算
                    </p>
                </div>
                <div className="flex gap-4">
                    <Button variant="outline" className="bg-white rounded-2xl h-16 px-8 font-black uppercase text-xs" onClick={refresh}>同步实时账项</Button>
                    <Button className="bg-slate-900 text-white rounded-2xl h-16 px-12 font-black uppercase text-xs shadow-2xl">发布月度结转预案</Button>
                </div>
            </header>

            <div className="grid grid-cols-4 gap-8">
                <div className="col-span-2">
                    <MetricCard 
                        label="月度预估净利 (NET INCOME)" 
                        value={`¥${(data.master.netIncome/10000).toFixed(1)}w`} 
                        sub={`Margin: ${data.master.marginPct.toFixed(1)}% • 运行平稳`}
                        color="text-emerald-400"
                        isBig
                    />
                </div>
                <MetricCard 
                    label="全渠道总营收" 
                    value={`¥${(data.master.totalRevenue/10000).toFixed(1)}w`} 
                    sub="同比上月 +12.4%" 
                    color="text-blue-400"
                />
                <MetricCard 
                    label="主营业务成本 (COGS)" 
                    value={`¥${(data.master.totalCogs/10000).toFixed(1)}w`} 
                    sub="单位成本波动 -2.1%" 
                    color="text-rose-400"
                />
            </div>

            <div className="grid grid-cols-12 gap-10">
                <Card className="col-span-8 p-12 bg-white rounded-[3.5rem] shadow-xl border-none">
                    <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.4em] mb-12">全链路价值流穿透 (Value-Stream Breakdown)</h3>
                    <div className="space-y-10">
                        {breakdown.map((item, i) => (
                            <div key={i}>
                                <div className="flex justify-between items-end mb-4">
                                    <div>
                                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">成本中心</span>
                                        <span className="text-lg font-black text-slate-800">{item.label}</span>
                                    </div>
                                    <div className="text-right">
                                        <span className="text-lg font-mono font-black text-slate-900">¥{item.value.toLocaleString()}</span>
                                        <span className="text-[10px] text-slate-400 ml-3 font-bold">({((item.value / data.master.totalCogs)*100).toFixed(1)}%)</span>
                                    </div>
                                </div>
                                <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                                    <div className="h-full transition-all duration-1000" style={{ width: `${(item.value / data.master.totalCogs)*100}%`, backgroundColor: item.color }}></div>
                                </div>
                            </div>
                        ))}
                    </div>
                </Card>

                <div className="col-span-4 space-y-8">
                    <AIInsightBadge text="CFO 决策建议：检测到‘人力成本’占总成本比例较上季度下降 4%，主要由生产模块中‘MAC-SEW-001’产线的计件效率抬升贡献。建议在下季度预算中增加对该型设备的 CAPEX 投入。" />
                    
                    <Card className="p-10 bg-indigo-600 text-white rounded-[3rem] shadow-2xl relative overflow-hidden">
                        <div className="absolute right-0 top-0 p-8 opacity-10 text-8xl font-black">ROI</div>
                        <h4 className="text-[10px] font-black uppercase tracking-widest opacity-60 mb-8">资产回报率 (ROA)</h4>
                        <div className="text-5xl font-black italic mb-2">14.8%</div>
                        <p className="text-[10px] font-bold text-indigo-200">领先行业平均水平 5.2 pts</p>
                        <Button className="w-full mt-10 bg-white text-indigo-600 h-14 rounded-2xl font-black uppercase text-[10px] tracking-widest">
                            查看全域资产映射表
                        </Button>
                    </Card>
                </div>
            </div>
        </div>
    );
};

export const profitCenterPlugin: PluginDefinition = {
    id: 'profit_center',
    name: '全域盈亏中心 (PnL)',
    version: '1.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z" /></svg>,
    component: ProfitCenterView
};
