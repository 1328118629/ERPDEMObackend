
import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Button, Badge, SearchInput, UniversalFormModal } from '../../ui/components/SharedUI';
import { logisticsModuleService } from '../../application/LogisticsModuleService';
import { simulationService } from '../../application/SimulationService';
import { supplierRepo } from '../../infrastructure/SupplierRepo';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';
import { ShipmentStatus, CausalContextLinks } from '../../domains/logistics/domain';
import { rankQuickSearch } from '../../ui/search/quickSearch';
import { clearFocusContext, getFocusContext } from '../../ui/interaction/FocusContext';

/** 🔗 因果链接图标项 */
const LinkIcon: React.FC<{ label: string; value?: string; icon: string; active: boolean }> = ({ label, value, icon, active }) => (
    <div className={`flex flex-col items-center gap-1 transition-all ${active ? 'opacity-100' : 'opacity-20 grayscale'}`}>
        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm ${active ? 'bg-indigo-600 text-white shadow-lg' : 'bg-slate-100 text-slate-400'}`}>
            {icon}
        </div>
        <span className="text-[7px] font-black uppercase text-slate-500">{label}</span>
    </div>
);

const ShipmentDetailCard: React.FC<{ data: any; onAction: (s: ShipmentStatus) => void; onEditLinks: (l: CausalContextLinks) => void }> = ({ data, onAction, onEditLinks }) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const isSuggestion = !!data.isSuggestion;
    const links = data.contextLinks || {};

    if (isSuggestion) {
        return (
            <Card className="p-8 border-2 border-dashed border-indigo-200 bg-indigo-50/20 rounded-[2.5rem] relative overflow-hidden group">
                <div className="absolute top-0 right-0 bg-indigo-600 text-white px-4 py-1 rounded-bl-xl text-[9px] font-black uppercase tracking-widest">预订建议</div>
                <div className="flex justify-between items-start mb-6">
                    <div>
                        <div className="text-2xl font-black text-slate-900 tracking-tighter italic">待订舱</div>
                        <div className="text-[10px] text-slate-400 font-bold mt-1 uppercase">关联: {data.orderId}</div>
                    </div>
                    <div className="text-right">
                        <div className="text-[9px] text-slate-400 font-black uppercase">预估运费</div>
                        <div className="text-xl font-black text-slate-900">¥{data.estimatedCost}</div>
                    </div>
                </div>
                <Button className="w-full h-14 bg-indigo-600 text-white rounded-2xl font-black uppercase text-[10px] tracking-widest shadow-xl" onClick={() => onAction('BOOKED')}>确认并建立物流单</Button>
            </Card>
        );
    }

    return (
        <Card className="p-0 border-none shadow-2xl rounded-[3rem] bg-white overflow-hidden transition-all hover:shadow-indigo-500/10">
            {/* 头部：单号与路线 */}
            <div className="bg-slate-950 p-8 text-white relative">
                <div className="flex justify-between items-center mb-8 relative z-10">
                    <div>
                        <div className="text-[9px] font-black text-indigo-400 uppercase tracking-[0.4em] mb-2">物流事实单据</div>
                        <h3 className="text-2xl font-black tracking-tighter font-mono">{data.id}</h3>
                    </div>
                    <Badge status={data.currentStatus || data.master.status} size="md" />
                </div>
                
                <div className="flex items-center justify-between relative z-10 px-4">
                    <div className="text-center w-24"><div className="text-[8px] font-black text-slate-500 uppercase mb-1">始发地</div><div className="text-xs font-black truncate">{data.origin}</div></div>
                    <div className="flex-1 flex flex-col items-center px-4">
                        <div className="w-full h-px bg-white/10 relative">
                            <div className="absolute top-1/2 -translate-y-1/2 left-1/2 -translate-x-1/2 text-xl">🚛</div>
                        </div>
                    </div>
                    <div className="text-center w-24"><div className="text-[8px] font-black text-slate-500 uppercase mb-1">目的地</div><div className="text-xs font-black truncate">{data.destination}</div></div>
                </div>
            </div>

            {/* 🌐 因果锚点区 */}
            <div className="px-8 py-4 bg-slate-50 border-b border-slate-100 flex justify-between items-center">
                <div className="flex gap-6">
                    <LinkIcon label="采购原因" icon="🎯" active={!!links.inventoryReason} />
                    <LinkIcon label="采购合同" icon="📄" active={!!links.procurementId} />
                    <LinkIcon label="财务过账" icon="💰" active={!!links.financeVoucherId} />
                    <LinkIcon label="认证供应商" icon="🤝" active={!!links.supplierId} />
                </div>
                <button onClick={() => onEditLinks(links)} className="text-[9px] font-black text-indigo-600 hover:underline uppercase tracking-widest">编辑全域备注</button>
            </div>

            {/* AI备注 */}
            <div className="p-8 bg-indigo-50/30 flex items-start gap-4">
                <div className="w-10 h-10 rounded-full bg-indigo-600 text-white flex items-center justify-center text-lg shadow-lg shrink-0">✨</div>
                <div>
                    <h4 className="text-[9px] font-black text-indigo-600 uppercase tracking-widest mb-1">因果感知 (LTT Context)</h4>
                    <p className="text-sm font-bold text-indigo-900 italic">“{links.customRemark || data.latestNote}”</p>
                </div>
            </div>

            {/* 动作区 */}
            <div className="p-6 flex gap-3">
                {data.currentStatus === 'WAITING_LOAD' && <Button onClick={() => onAction('LOADING')} className="bg-slate-900 text-white px-6 h-12 rounded-xl text-[10px] font-black uppercase">开始装车</Button>}
                {data.currentStatus === 'LOADING' && <Button onClick={() => onAction('DEPARTED')} className="bg-slate-900 text-white px-6 h-12 rounded-xl text-[10px] font-black uppercase">确认发车</Button>}
                {data.currentStatus === 'DEPARTED' && <Button onClick={() => onAction('ARRIVED_HUB')} className="bg-slate-900 text-white px-6 h-12 rounded-xl text-[10px] font-black uppercase">到达分拨</Button>}
                {data.currentStatus === 'ARRIVED_HUB' && <Button onClick={() => onAction('DELIVERED')} className="bg-emerald-600 text-white px-6 h-12 rounded-xl text-[10px] font-black uppercase shadow-xl">确认妥投</Button>}
                <Button variant="outline" onClick={() => setIsExpanded(!isExpanded)} className="bg-white px-6 h-12 rounded-xl text-[10px] font-black uppercase">{isExpanded ? '收起' : '详细追踪'}</Button>
            </div>

            {/* 轨迹详情 */}
            {isExpanded && (
                <div className="p-8 bg-slate-50 border-t border-slate-100 space-y-6">
                    {data.tracking.map((t: any, i: number) => (
                        <div key={i} className="flex gap-4 items-start">
                            <div className="w-2 h-2 rounded-full bg-indigo-500 mt-1.5 shrink-0"></div>
                            <div>
                                <div className="text-[10px] font-black text-slate-400 uppercase">{new Date(t.timestamp).toLocaleString()}</div>
                                <div className="text-xs font-bold text-slate-800">{t.laypersonNote}</div>
                                <div className="text-[9px] text-slate-400 font-medium italic mt-1">{t.location} • 操作人: {t.operatorName}</div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </Card>
    );
};

export const LogisticsView: React.FC = () => {
    const [viewData, setViewData] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [query, setQuery] = useState('');
    const [editingLinksId, setEditingLinksId] = useState<string | null>(null);
    const [showGenesis, setShowGenesis] = useState(false);
    const [initialLinks, setInitialLinks] = useState<any>({});
    
    // 🧬 索引数据状态
    const [supplierOptions, setSupplierOptions] = useState<{label: string, value: string}[]>([]);
    const [skuOptions, setSkuOptions] = useState<{label: string, value: string}[]>([]);

    const refresh = async () => {
        setLoading(true);
        const [data, suppliers, skus] = await Promise.all([
            logisticsModuleService.getDashboardView(),
            supplierRepo.findAll(),
            inventoryRepo.findAll()
        ]);
        setViewData(data);
        setSupplierOptions(suppliers.map(s => ({ label: s.master.name, value: s.id })));
        setSkuOptions(skus.map(i => ({ label: i.master.name, value: i.id })));
        setLoading(false);
    };

    useEffect(() => { refresh(); }, []);

    useEffect(() => {
        const ctx = getFocusContext() as any;
        const q =
            String(ctx.focusPoId || '').trim() ||
            String(ctx.focusOrderId || '').trim() ||
            String(ctx.focusSupplierId || '').trim() ||
            String(ctx.focusTraceToken || '').trim();
        if (!q) return;
        setQuery(q);
        clearFocusContext(['focusPoId', 'focusOrderId', 'focusSupplierId', 'focusTraceToken']);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const visible = React.useMemo(() => {
        const q = query.trim();
        if (!q) return viewData;
        return rankQuickSearch(
            viewData,
            q,
            (d: any) => {
                const links = d?.contextLinks || {};
                return [
                    d?.id,
                    d?.orderId,
                    d?.origin,
                    d?.destination,
                    d?.carrier,
                    d?.trackingId,
                    d?.currentStatus,
                    d?.master?.status,
                    links?.procurementId,
                    links?.supplierId,
                    links?.financeVoucherId,
                    links?.inventoryReason,
                    links?.customRemark,
                ]
                    .map((x) => String(x || '').trim())
                    .filter(Boolean)
                    .join(' • ');
            },
            { limit: viewData.length }
        ).map((h) => h.item);
    }, [viewData, query]);

    return (
        <div className="space-y-12 animate-in fade-in pb-32 h-full flex flex-col">
            {editingLinksId && (
                <UniversalFormModal 
                    title="编辑全域因果备注"
                    subtitle={`正在修正运单 ${editingLinksId} 的跨域关联关系`}
                    fields={[
                        { name: 'inventoryReason', label: '采购动因 (库存关联)', type: 'text', defaultValue: initialLinks.inventoryReason },
                        { name: 'procurementId', label: '关联采购单号 (ERP)', type: 'text', defaultValue: initialLinks.procurementId },
                        { name: 'financeVoucherId', label: '关联财务凭证 (FICO)', type: 'text', defaultValue: initialLinks.financeVoucherId },
                        { name: 'supplierId', label: '供应商识别码 (SRM)', type: 'text', defaultValue: initialLinks.supplierId },
                        { name: 'customRemark', label: '业务解释备注 (面向非专业人士)', type: 'textarea', defaultValue: initialLinks.customRemark }
                    ]}
                    onClose={() => setEditingLinksId(null)}
                    onSubmit={async (val) => {
                        await logisticsModuleService.updateCausalLinks(editingLinksId, val);
                        setEditingLinksId(null);
                        refresh();
                    }}
                />
            )}

            {showGenesis && (
                <UniversalFormModal 
                    title="原地铸造因果事实"
                    subtitle="⚠️ 当前无匹配订单。此操作将根据索引一键补全：供应商、采购合同与财务预提。"
                    fields={[
                        { name: 'supplierId', label: '选择入驻供应商 (真实索引)', type: 'select', required: true, options: supplierOptions },
                        { name: 'skuId', label: '选择物料 SKU (真实索引)', type: 'select', required: true, options: skuOptions },
                        { name: 'amount', label: '清算金额 (¥)', type: 'number', required: true, defaultValue: 1000 },
                        { name: 'qty', label: '到货数量 (Pcs)', type: 'number', required: true, defaultValue: 100 },
                        { name: 'reason', label: '创建因果锚点理由', type: 'textarea', defaultValue: '物流实物已到，原地补齐商务链路。' },
                        { name: 'operator', label: '授权人员', type: 'text', defaultValue: 'DISPATCH_MASTER' }
                    ]}
                    onClose={() => setShowGenesis(false)}
                    onSubmit={async (val) => {
                        await simulationService.createUnifiedChain(val);
                        setShowGenesis(false);
                        refresh();
                    }}
                />
            )}

            <header className="flex justify-between items-end px-4 flex-shrink-0">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase leading-none italic">物流指挥塔</h1>
                    <p className="text-slate-400 text-[10px] font-black mt-4 uppercase tracking-[0.4em] border-l-4 border-indigo-600 pl-6">TMS | Causal-Linkage Enabled</p>
                </div>
                <div className="flex gap-4">
                    <Button 
                        onClick={() => setShowGenesis(true)}
                        className="h-16 px-10 bg-emerald-600 text-white rounded-2xl font-black uppercase text-xs shadow-2xl border-none hover:bg-emerald-500"
                    >
                        ⚡ 因果铸造 (Genesis)
                    </Button>
                    <Button variant="outline" className="bg-white rounded-2xl h-16 px-10 font-black uppercase text-xs" onClick={refresh}>🔄 刷新状态流</Button>
                </div>
            </header>

            <Card className="mx-4 p-6 rounded-[2.5rem] bg-white border border-slate-100 shadow-sm flex-shrink-0">
                <div className="grid grid-cols-12 gap-4 items-end">
                    <div className="col-span-12 md:col-span-8">
                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Search shipments</div>
                        <SearchInput
                            value={query}
                            onChange={(e) => setQuery(String((e.target as any).value || ''))}
                            className="mt-2"
                            placeholder="Search by shipment id / tracking / PO / supplier…"
                        />
                    </div>
                    <div className="col-span-12 md:col-span-4 flex items-center justify-end">
                        <div className="text-[10px] font-mono text-slate-500">Showing {visible.length}/{viewData.length}</div>
                    </div>
                </div>
            </Card>

            <div className="flex-1 overflow-y-auto custom-scrollbar">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 p-4">
                    {visible.map(d => (
                        <ShipmentDetailCard 
                            key={d.id} data={d} 
                            onAction={(s) => {
                                if (d.isSuggestion) {
                                    logisticsModuleService.confirmBooking(d.originalLogId).then(refresh);
                                } else {
                                    logisticsModuleService.updateShipmentStep(d.id, s as any).then(refresh);
                                }
                            }}
                            onEditLinks={(l) => {
                                setInitialLinks(l);
                                setEditingLinksId(d.id);
                            }}
                        />
                    ))}
                </div>
            </div>
        </div>
    );
};

export const logisticsPlugin: PluginDefinition = {
    id: 'logistics',
    name: '物流中心 (TMS)',
    version: '4.5.1',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0" /></svg>,
    component: LogisticsView
};
