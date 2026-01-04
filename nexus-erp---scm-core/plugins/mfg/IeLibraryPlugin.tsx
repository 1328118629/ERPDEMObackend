
import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button, AIInsightBadge } from '../../ui/components/SharedUI';
import { ieLibraryService } from '../../application/IeLibraryService';
import { IeAggregate } from '../../domains/manufacturing/ie_domain';

const IeProcessCard: React.FC<{ agg: IeAggregate }> = ({ agg }) => {
    const { master, business, state, extension } = agg;
    const isSurprise = agg.efficiencySurprise > 0.15;

    return (
        <Card className={`p-8 border-none shadow-xl rounded-[2.5rem] bg-white group hover:shadow-2xl transition-all border-b-8 ${isSurprise ? 'border-b-rose-500' : 'border-b-indigo-500'} relative overflow-hidden`}>
            <div className="flex justify-between items-start mb-8">
                <div>
                    <div className="flex items-center gap-3 mb-2">
                        <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">{master.category}</span>
                        <Badge status={master.status} size="sm" />
                    </div>
                    <h3 className="text-2xl font-black text-slate-900 tracking-tighter uppercase">{master.name}</h3>
                    <div className="text-[10px] font-mono font-bold text-slate-400 mt-1">{master.id}</div>
                </div>
                <div className="text-right">
                    <div className="text-[9px] font-black text-slate-400 uppercase mb-1">难度等级</div>
                    <div className="text-2xl font-black text-slate-900 italic">L{business.difficultyLevel}</div>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-8">
                <div className="bg-slate-50 p-5 rounded-3xl">
                    <div className="text-[9px] font-black text-slate-400 uppercase mb-2">标准工时 (SMV)</div>
                    <div className="text-2xl font-black text-slate-900 italic">{business.standardSmv} <span className="text-[10px] opacity-40">min</span></div>
                </div>
                <div className="bg-slate-50 p-5 rounded-3xl">
                    <div className="text-[9px] font-black text-slate-400 uppercase mb-2">全厂实绩均值</div>
                    <div className={`text-2xl font-black italic ${isSurprise ? 'text-rose-500' : 'text-slate-900'}`}>{state.avgActualSmv.toFixed(2)}</div>
                </div>
            </div>

            <div className="space-y-4">
                <div className="flex justify-between items-center px-2">
                    <span className="text-[10px] font-black text-slate-400 uppercase">匹配设备要求</span>
                    <span className="text-[11px] font-bold text-slate-700">{business.requiredMachineType}</span>
                </div>
                <div className="p-4 bg-indigo-50/50 rounded-2xl border border-indigo-100">
                    <p className="text-[10px] text-indigo-700 font-medium leading-relaxed italic">
                        “{extension.aiOptimizationAdvice}”
                    </p>
                </div>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-50 flex justify-between items-center opacity-0 group-hover:opacity-100 transition-opacity">
                <span className="text-[9px] font-black text-indigo-600 uppercase tracking-widest">查看动作分解 (TMU) →</span>
                <Button variant="ghost" className="text-[9px] h-8 px-4 rounded-xl font-black uppercase">编辑标准</Button>
            </div>
        </Card>
    );
};

const IeLibraryView: React.FC = () => {
    const [items, setItems] = useState<IeAggregate[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        ieLibraryService.getAllProcesses().then(res => {
            setItems(res);
            setLoading(false);
        });
    }, []);

    return (
        <div className="space-y-10 animate-in fade-in pb-32">
            <header className="flex justify-between items-end">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase leading-none italic">标准工序库 (IE Library)</h1>
                    <p className="text-slate-400 mt-4 font-bold uppercase text-[10px] tracking-[0.4em] border-l-4 border-indigo-600 pl-6">
                        Industrial Engineering | Standard Minute Value (SMV)
                    </p>
                </div>
                <div className="flex gap-4">
                    <Button variant="outline" className="h-16 px-10 rounded-2xl bg-white font-black text-xs uppercase">同步历史生产大数据</Button>
                    <Button variant="primary" className="h-16 px-12 bg-indigo-600 text-white rounded-2xl font-black uppercase text-xs shadow-3xl">+ 新增原子工序</Button>
                </div>
            </header>

            {loading ? (
                <div className="p-40 text-center text-slate-300 font-black animate-pulse uppercase tracking-[0.5em]">载入原子语境中...</div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-10">
                    {items.map(agg => <IeProcessCard key={agg.id} agg={agg} />)}
                </div>
            )}

            <AIInsightBadge text="Titans IE 提示：系统通过 State 表对比发现 [SEW-002 上袖] 的实绩偏离度超过 15%。State 向量显示 80% 的延迟发生在线头清理动作，建议将此动作拆分至专门的 [后道] 原子工序以提升主工位 OEE。" />
        </div>
    );
};

export const ieLibraryPlugin: PluginDefinition = {
    id: 'ie_library',
    name: '工序工时库 (IE)',
    version: '1.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>,
    component: IeLibraryView
};
