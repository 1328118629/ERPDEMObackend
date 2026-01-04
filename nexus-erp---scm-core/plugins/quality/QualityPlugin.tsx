
import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Button, Badge, SearchInput, FormField } from '../../ui/components/SharedUI';
import { qualityService } from '../../application/QualityService';
import { QualityAggregate } from '../../domains/quality/domain';
import { rankQuickSearch } from '../../ui/search/quickSearch';
import { clearFocusContext, getFocusContext } from '../../ui/interaction/FocusContext';
import { useModal } from '../../ui/modal/ModalContext';

const TraceabilityTable: React.FC<{ data: QualityAggregate[]; onRecord: (id: string) => void }> = ({ data, onRecord }) => {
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
                <div className="col-span-3 text-slate-500">追溯对象 (Order {'->'} SKU)</div>
                <div className="col-span-3 text-indigo-600">责任追溯 (Process {'->'} Worker)</div>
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
                            {agg.master.status === 'PENDING' && (
                                <Button variant="outline" className="text-[10px] h-7 py-0" onClick={() => onRecord(agg.id)}>记录结果</Button>
                            )}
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
    const { openFormModal } = useModal();
    const [data, setData] = useState<QualityAggregate[]>([]);
    const [loading, setLoading] = useState(true);
    const [query, setQuery] = useState('');
    const [editingId, setEditingId] = useState<string | null>(null);

    const refresh = async () => {
        setLoading(true);
        const res = await qualityService.getDashboard();
        setData(res);
        setLoading(false);
    };

    useEffect(() => { refresh(); }, []);

    useEffect(() => {
        const ctx = getFocusContext() as any;
        const q =
            String(ctx.focusOrderId || '').trim() ||
            String(ctx.focusPoId || '').trim() ||
            String(ctx.focusSkuId || '').trim() ||
            String(ctx.focusSupplierId || '').trim();
        if (!q) return;
        setQuery(q);
        clearFocusContext(['focusOrderId', 'focusPoId', 'focusSkuId', 'focusSupplierId']);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const visible = React.useMemo(() => {
        const q = query.trim();
        if (!q) return data;
        return rankQuickSearch(
            data,
            q,
            (agg) =>
                `${agg.id} ${agg.master.type} ${agg.master.status} ${agg.master.orderId} ${agg.master.skuId} ${agg.defects
                    .map((d) => `${d.processId} ${d.workerId} ${d.defectCode}`)
                    .join(' ')}`,
            { limit: data.length }
        ).map((h) => h.item);
    }, [data, query]);

    const total = data.length;
    const pending = data.filter(x => x.master.status === 'PENDING').length;
    const passed = data.filter(x => x.master.status === 'PASS').length;
    const fpy = total > 0 ? Math.round((passed / total) * 1000) / 10 : 0;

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

    const recordFields: FormField[] = [
        { name: 'inspectorId', label: '检验员', type: 'text', required: true, placeholder: '例如: EMP-QA-001' },
        { name: 'status', label: '判定', type: 'select', required: true, options: [
            { label: 'PASS', value: 'PASS' },
            { label: 'FAIL', value: 'FAIL' },
            { label: 'REWORK', value: 'REWORK' },
        ]},
        { name: 'remark', label: '备注', type: 'textarea', required: true, placeholder: '记录抽检方法、问题描述、复检要求等' },
    ];

    return (
        <div className="space-y-6 animate-in fade-in pb-12 h-full flex flex-col">
            {/* Note: quality form dialogs are opened via global ModalProvider (single instance). */}

            <header className="flex justify-between items-end">
                <div>
                    <h1 className="text-3xl font-black text-slate-900 tracking-tighter uppercase">全面质量追溯塔 (QMS Tower)</h1>
                    <p className="text-slate-500 mt-1 font-medium italic">质量 {'->'} 绩效 {'->'} 薪资的全链路闭环控制</p>
                </div>
                <div className="flex gap-4">
                    <Card className="px-6 py-2 border-l-4 border-l-emerald-500 bg-white">
                        <div className="text-[9px] font-black text-slate-400 uppercase">全厂一次合格率 (FPY)</div>
                        <div className="text-xl font-black text-slate-900">{fpy}%</div>
                    </Card>
                    <Card className="px-6 py-2 border-l-4 border-l-amber-500 bg-white">
                        <div className="text-[9px] font-black text-slate-400 uppercase">Pending</div>
                        <div className="text-xl font-black text-slate-900">{pending}</div>
                    </Card>
                    <Button
                        variant="primary"
                        className="rounded-xl shadow-lg h-14 px-8 font-black uppercase text-xs"
                        onClick={() => {
                            openFormModal({
                                title: '发起专项质量稽核',
                                subtitle: '稽核任务生成后将推送财务进行成本预提审核',
                                fields: createFields,
                                submitLabel: '提交稽核',
                                onSubmit: async (val) => {
                                    await qualityService.initiateQualityInspection(val);
                                    await refresh();
                                },
                            });
                        }}
                    >
                        + 发起专项稽核
                    </Button>
                </div>
            </header>

            <Card className="p-6 rounded-[2.5rem] bg-white border border-slate-100 shadow-sm">
                <div className="grid grid-cols-12 gap-4 items-end">
                    <div className="col-span-12 md:col-span-8">
                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Search</div>
                        <SearchInput
                            value={query}
                            onChange={(e) => setQuery(String((e.target as any).value || ''))}
                            className="mt-2"
                            placeholder="Search inspection / order / SKU / worker…"
                        />
                    </div>
                    <div className="col-span-12 md:col-span-4 flex items-center justify-end">
                        <div className="text-[10px] font-mono text-slate-500">Showing {visible.length}/{data.length}</div>
                    </div>
                </div>
            </Card>

            <div className="flex-1 min-h-0 overflow-y-auto">
                {loading ? <div className="p-20 text-center text-slate-400 font-black animate-pulse">加载质量神经网络中...</div> : (
                    <div className="space-y-6">
                        <TraceabilityTable
                            data={visible}
                            onRecord={(id) => {
                                const selectedInspection = data.find((x) => x.id === id) || null;
                                if (!selectedInspection) return;
                                setEditingId(id);
                                openFormModal({
                                    title: '记录检验结果',
                                    subtitle: `INS: ${selectedInspection.id} • ${selectedInspection.master.type} • ${selectedInspection.master.orderId} • ${selectedInspection.master.skuId}`,
                                    fields: recordFields,
                                    submitLabel: '保存',
                                    onClose: () => setEditingId(null),
                                    onSubmit: async (val) => {
                                        await qualityService.recordResult({
                                            inspectionId: selectedInspection.id,
                                            status: String(val.status || 'PASS') as any,
                                            inspectorId: String(val.inspectorId || '').trim(),
                                            remark: String(val.remark || '').trim(),
                                        });
                                        setEditingId(null);
                                        await refresh();
                                    },
                                });
                            }}
                        />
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
