
import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Button, Badge, UniversalFormModal, FormField } from '../../ui/components/SharedUI';
import { qualityService } from '../../application/QualityService';
import { QualityAggregate } from '../../domains/quality/domain';

const TraceabilityTable: React.FC<{ data: QualityAggregate[] }> = ({ data }) => {
    const handleSettle = async (id: string) => {
        if(window.confirm('确定要将此质量结果关联至工人绩效吗？这会直接影响其本月薪资核算。')) {
            await qualityService.settleQualityIssue(id);
            alert('质量结果已推送至 HR 绩效中心及财务成本模块。');
        }
    };

    return (
        <Card className="overflow-hidden p-0 border-slate-200">
            <div className="grid grid-cols-12 bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-widest py-4 px-6">
                <div className="col-span-2 text-slate-500">检验编号 / 类型</div>
                <div className="col-span-3 text-slate-500">追溯对象 (Order -> SKU)</div>
                <div className="col-span-3 text-indigo-600">责任追溯 (Process -> Worker)</div>
                <div className="col-span-2 text-center text-slate-500">合格率/判定</div>
                <div className="col-span-2 text-right">操作</div>
            </div>
            <div className="divide-y divide-slate-100">
                {data.map(agg => (
                    <div key={agg.id} className={`grid grid-cols-12 py-5 px-6 items-center hover:bg-slate-50 transition-colors ${agg.master.status === 'FAIL' ? 'bg-rose-50/20' : ''}`}>
                        <div className="col-span-2">
                            <div className="font-bold text-slate-900 text-sm">{agg.id}</div>
                            <div className="flex items-center gap-2 mt-1">
                                <span className="px-1.5 py-0.5 bg-indigo-100 text-indigo-700 text-[9px] font-black rounded">{agg.master.type}</span>
                                <span className="text-[10px] text-slate-400 font-mono">{agg.master.timestamp.toLocaleDateString()}</span>
                            </div>
                        </div>
                        <div className="col-span-3">
                            <div className="text-xs font-bold text-slate-800">{agg.master.orderId}</div>
                            <div className="text-[10px] text-slate-500 font-medium truncate">{agg.master.skuId}</div>
                        </div>
                        <div className="col-span-3">
                            {agg.defects.length > 0 ? (
                                agg.defects.map(d => (
                                    <div key={d.id} className="flex flex-col gap-0.5">
                                        <div className="text-xs font-black text-rose-600 flex items-center gap-2">
                                            <span>工序: {d.processId}</span>
                                            <span className="w-1 h-1 rounded-full bg-rose-300"></span>
                                            <span className="text-slate-900 underline underline-offset-2">责任人: {d.workerId}</span>
                                        </div>
                                        <div className="text-[9px] text-slate-400">不良项: {d.defectCode} (数量: {d.defectQty})</div>
                                    </div>
                                ))
                            ) : (
                                <div className="text-xs text-emerald-600 font-bold italic">全流程工艺标准</div>
                            )}
                        </div>
                        <div className="col-span-2 text-center">
                            <div className={`text-lg font-black ${agg.passRate < 1 ? 'text-rose-500' : 'text-emerald-500'}`}>{agg.passRate * 100}%</div>
                            <Badge status={agg.master.status} size="sm" />
                        </div>
                        <div className="col-span-2 text-right flex flex-col gap-2 items-end">
                            <Button variant="outline" className="text-[10px] h-7 py-0" onClick={() => handleSettle(agg.id)}>绩效联动</Button>
                            {agg.defects.length > 0 && <span className="text-[9px] font-bold text-rose-600 bg-rose-100 px-1 rounded">-¥{agg.totalPenalty}</span>}
                        </div>
                    </div>
                ))}
            </div>
        </Card>
    );
};

export const QualityView: React.FC = () => {
    const [data, setData] = useState<QualityAggregate[]>([]);
    const [loading, setLoading] = useState(true);
    const [showCreate, setShowCreate] = useState(false);

    const refresh = async () => {
        setLoading(true);
        const res = await qualityService.getDashboard();
        setData(res);
        setLoading(false);
    };

    useEffect(() => { refresh(); }, []);

    const createFields: FormField[] = [
        { name: 'title', label: '稽核项目标题', type: 'text', placeholder: '例如: 产线 A 针迹一致性专项检查', required: true },
        { name: 'type', label: '检验维度', type: 'select', options: [
            { label: 'IQC 进料检验', value: 'IQC' },
            { label: 'IPQC 过程稽核', value: 'IPQC' },
            { label: 'OQC 出货确认', value: 'OQC' }
        ], required: true },
        { name: 'orderId', label: '关联单据号 (MO/PO)', type: 'text' },
        { name: 'skuId', label: '被查 SKU', type: 'text' },
        { name: 'auditBudget', label: '稽核预提预算 (¥)', type: 'number', placeholder: '用于差旅费或实验室外检申请', required: true }
    ];

    return (
        <div className="space-y-6 animate-in fade-in pb-12 h-full flex flex-col">
            {showCreate && (
                <UniversalFormModal 
                    title="发起专项质量稽核" 
                    subtitle="稽核任务生成后将推送财务进行成本预提审核" 
                    fields={createFields} 
                    onClose={() => setShowCreate(false)} 
                    onSubmit={async (val) => {
                        await qualityService.initiateQualityInspection(val);
                        setShowCreate(false);
                        refresh();
                    }} 
                />
            )}

            <header className="flex justify-between items-end">
                <div>
                    <h1 className="text-3xl font-black text-slate-900 tracking-tighter uppercase">全面质量追溯塔 (QMS Tower)</h1>
                    <p className="text-slate-500 mt-1 font-medium italic">质量 -> 绩效 -> 薪资的全链路闭环控制</p>
                </div>
                <div className="flex gap-4">
                    <Card className="px-6 py-2 border-l-4 border-l-emerald-500 bg-white">
                        <div className="text-[9px] font-black text-slate-400 uppercase">全厂一次合格率 (FPY)</div>
                        <div className="text-xl font-black text-slate-900">94.2%</div>
                    </Card>
                    <Button variant="primary" className="rounded-xl shadow-lg h-14 px-8 font-black uppercase text-xs" onClick={() => setShowCreate(true)}>
                        + 发起专项稽核
                    </Button>
                </div>
            </header>

            <div className="flex-1 min-h-0 overflow-y-auto">
                {loading ? <div className="p-20 text-center text-slate-400 font-black animate-pulse">加载质量神经网络中...</div> : (
                    <div className="space-y-6">
                        <TraceabilityTable data={data} />
                        
                        <div className="grid grid-cols-3 gap-6">
                            <Card className="p-5">
                                <h4 className="text-[10px] font-black text-slate-400 uppercase mb-4 tracking-widest">高频质量风险分布 (Pareto)</h4>
                                <div className="space-y-4">
                                    <div className="flex justify-between items-end mb-1"><span className="text-xs font-bold">车缝跳针</span><span className="text-[10px] text-rose-500">42%</span></div>
                                    <div className="w-full bg-slate-100 h-1 rounded-full"><div className="bg-rose-500 h-1 rounded-full" style={{ width: '42%' }}></div></div>
                                    <div className="flex justify-between items-end mb-1"><span className="text-xs font-bold">色差不符</span><span className="text-[10px] text-amber-500">28%</span></div>
                                    <div className="w-full bg-slate-100 h-1 rounded-full"><div className="bg-amber-500 h-1 rounded-full" style={{ width: '28%' }}></div></div>
                                </div>
                            </Card>
                            <Card className="p-5 border-rose-100 bg-rose-50/20">
                                <h4 className="text-[10px] font-black text-rose-400 uppercase mb-4 tracking-widest italic underline">本月待追责人员</h4>
                                <div className="space-y-3">
                                    <div className="flex justify-between items-center bg-white p-2 rounded-lg border border-rose-100 shadow-sm">
                                        <div className="flex items-center gap-2">
                                            <div className="w-6 h-6 rounded bg-rose-500 text-white text-[10px] flex items-center justify-center font-bold">张</div>
                                            <span className="text-xs font-bold text-slate-800">张秀英</span>
                                        </div>
                                        <span className="text-[10px] font-black text-rose-600">¥100.00 罚扣</span>
                                    </div>
                                    <div className="text-[9px] text-slate-400 text-center py-2">点击“绩效联动”执行正式结算</div>
                                </div>
                            </Card>
                            <Card className="p-5 border-indigo-100 bg-indigo-50/20">
                                <h4 className="text-[10px] font-black text-indigo-400 uppercase mb-4 tracking-widest">AI 质量风险预警</h4>
                                <p className="text-[10px] text-indigo-700 leading-relaxed font-medium">
                                    根据近期 [车缝工序] 不良率抬升趋势，AI 预测未来一周内 [Eco-Soft Hoodie] 的返工成本可能增加 12%。建议立即组织操作规范复训。
                                </p>
                            </Card>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export const qualityPlugin: PluginDefinition = {
    id: 'quality',
    name: '质量协同 (QMS)',
    version: '4.5.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>,
    component: QualityView
};
