
import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { ProcurementAggregate } from '../../domains/procurement/domain';
import { procurementService } from '../../application/ProcurementService';
import { logisticsModuleService } from '../../application/LogisticsModuleService';
import { supplyChainService, ScmExecutionRow } from '../../application/SupplyChainService';
import { supplierRepo } from '../../infrastructure/SupplierRepo';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';
import { logisticsProbeService } from '../../application/LogisticsProbeService';
import { Card, Button, Badge, UniversalFormModal, AIInsightBadge, CausalFlowTooltip } from '../../ui/components/SharedUI';
import { causalEngine } from '../../core/CausalEngine';

/** 🚚 物流生命线微组件 */
const FulfillmentLifeline: React.FC<{ exec: ScmExecutionRow; onClick: () => void }> = ({ exec, onClick }) => {
    if (!exec.hasShipment) return (
        <div className="mt-6 p-4 bg-slate-50 rounded-2xl border border-dashed border-slate-200 flex items-center justify-between">
            <span className="text-[10px] font-black text-slate-400 uppercase italic">等待供应商发货脉冲...</span>
            <div className="w-2 h-2 rounded-full bg-slate-200 animate-pulse"></div>
        </div>
    );

    const stages = [
        { label: '起运', ok: true },
        { label: '干线', ok: ['IN_TRANSIT', 'COMPLETED', 'DELIVERED', 'EXCEPTION'].includes(exec.logisticsStatus || '') },
        { label: '到达', ok: ['DELIVERED', 'COMPLETED', 'EXCEPTION'].includes(exec.logisticsStatus || '') }
    ];

    return (
        <div 
            onClick={(e) => { e.stopPropagation(); onClick(); }}
            className={`mt-6 p-5 rounded-[2rem] border transition-all cursor-pointer group hover:shadow-lg ${
                exec.isException ? 'bg-rose-50 border-rose-200' : 'bg-indigo-50/50 border-indigo-100'
            }`}
        >
            <div className="flex justify-between items-center mb-4">
                <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center text-[10px] font-black">{exec.carrier?.substring(0,2)}</div>
                    <span className="text-[10px] font-mono font-black text-indigo-600">{exec.trackingId}</span>
                </div>
                <Badge status={exec.logisticsStatus || 'PENDING'} size="sm" />
            </div>

            <div className="flex items-center gap-2">
                {stages.map((s, i) => (
                    <React.Fragment key={i}>
                        <div className={`w-3 h-3 rounded-full border-2 ${s.ok ? (exec.isException ? 'bg-rose-500 border-rose-200' : 'bg-indigo-600 border-indigo-200') : 'bg-white border-slate-200'}`}></div>
                        {i < stages.length - 1 && <div className={`flex-1 h-0.5 ${stages[i+1].ok ? (exec.isException ? 'bg-rose-200' : 'bg-indigo-300') : 'bg-slate-100'}`}></div>}
                    </React.Fragment>
                ))}
            </div>
            <div className="flex justify-between mt-2">
                {stages.map((s, i) => <span key={i} className={`text-[8px] font-black uppercase ${s.ok ? 'text-slate-600' : 'text-slate-300'}`}>{s.label}</span>)}
            </div>
            
            {exec.isException && (
                <div className="mt-3 text-[9px] font-black text-rose-600 animate-pulse italic">⚠️ 监测到惊奇偏移：苏伊士航道波动，ETA 已重算</div>
            )}
        </div>
    );
};

const IntegratedOrderCard: React.FC<{ 
    po: ProcurementAggregate; 
    exec: ScmExecutionRow;
    isSelected: boolean;
    onSelect: () => void;
    onApprove: () => void;
    onUpdateCommitment: () => void;
    onBookLogistics: () => void;
    onShowTrace: (token: string) => void;
}> = ({ po, exec, isSelected, onSelect, onApprove, onUpdateCommitment, onBookLogistics, onShowTrace }) => (
    <div 
        onClick={onSelect}
        className={`bg-white border rounded-[3rem] p-8 flex flex-col transition-all border-l-[12px] cursor-pointer ${
            isSelected ? 'border-indigo-600 ring-8 ring-indigo-50 shadow-2xl' : 'border-slate-100 hover:shadow-xl border-l-slate-200'
        } relative overflow-hidden group`}
    >
        <div className="flex justify-between items-start mb-6">
            <div className="flex gap-5">
                <div className="w-14 h-14 rounded-2xl bg-slate-900 flex items-center justify-center text-2xl shadow-xl group-hover:rotate-6 transition-transform">📑</div>
                <div>
                    <div className="flex items-center gap-3 mb-1">
                        <span className="font-mono text-xl font-black text-slate-900">{po.id}</span>
                        <Badge status={po.master.status} size="sm" />
                    </div>
                    <div className="text-[10px] text-slate-400 font-black uppercase tracking-widest">{po.master.supplierName}</div>
                </div>
            </div>
            <div className="text-right">
                <div className="text-3xl font-black text-slate-900 tracking-tighter italic">¥{po.master.totalAmount.toLocaleString()}</div>
                <div className={`text-[9px] font-black mt-1 uppercase ${Date.now() > po.master.expectedDeliveryDate.getTime() ? 'text-rose-500' : 'text-slate-400'}`}>
                    ETA: {po.master.expectedDeliveryDate.toLocaleDateString()}
                </div>
            </div>
        </div>

        {/* 📦 SKU 明细简述 */}
        <div className="bg-slate-50 rounded-2xl p-4 mb-2">
            <div className="text-[9px] font-black text-slate-400 uppercase mb-1">包含物料 (SKU)</div>
            <div className="text-xs font-bold text-slate-700 truncate">{po.lines[0]?.productName} 等 {po.lines.length} 项</div>
        </div>

        {/* 🚚 集成的物流生命线 */}
        <FulfillmentLifeline exec={exec} onClick={() => onShowTrace(`TRC-LOG-${po.id}`)} />
        
        <div className="flex gap-2 justify-end mt-8">
            <Button variant="ghost" className="h-12 px-6 rounded-xl font-black text-[10px] bg-slate-100" onClick={(e) => { e.stopPropagation(); onUpdateCommitment(); }}>📝 承诺变更</Button>
            {po.master.status === 'APPROVED' && !exec.hasShipment && (
                <Button className="bg-blue-600 text-white px-8 h-12 rounded-xl font-black text-[10px] uppercase shadow-lg hover:scale-105" onClick={(e) => { e.stopPropagation(); onBookLogistics(); }}>🚚 申请订舱</Button>
            )}
            {po.master.status === 'WAITING_PAYMENT' && (
                <Button className="bg-amber-500 text-white px-8 h-12 rounded-xl font-black text-[10px] uppercase shadow-lg hover:scale-105" onClick={(e) => { e.stopPropagation(); onApprove(); }}>⚖️ 核准合同</Button>
            )}
        </div>
    </div>
);

export const ProcurementView: React.FC = () => {
    const [orders, setOrders] = useState<ProcurementAggregate[]>([]);
    const [executionData, setExecutionData] = useState<ScmExecutionRow[]>([]);
    const [suppliers, setSuppliers] = useState<any[]>([]);
    const [materials, setMaterials] = useState<any[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [showCreate, setShowCreate] = useState(false);
    const [showApprove, setShowApprove] = useState<string | null>(null);
    const [showUpdateCmt, setShowUpdateCmt] = useState<string | null>(null);
    const [selectedTrace, setSelectedTrace] = useState<any | null>(null);
    const [loading, setLoading] = useState(true);

    const refresh = async () => {
        setLoading(true);
        const [poList, execRows, sList, iList] = await Promise.all([
            procurementService.getAllOrders(),
            supplyChainService.getExecutionView(),
            supplierRepo.findAll(),
            inventoryRepo.findAll()
        ]);
        setOrders([...poList].sort((a,b) => b.master.orderDate.getTime() - a.master.orderDate.getTime()));
        setExecutionData(execRows);
        setSuppliers(sList);
        setMaterials(iList);
        setLoading(false);
    };

    useEffect(() => { refresh(); }, []);

    const handleShowTrace = (token: string) => {
        const chain = causalEngine.getTraceChain(token);
        if (chain.length === 0) return;
        setSelectedTrace({
            id: token,
            summary: `全链路追踪：该单据正在从采购合同向物流事实演进。`,
            path: chain.map(l => ({ domain: l.domainId, desc: l.eventType }))
        });
    };

    return (
        <div className="space-y-12 animate-in fade-in pb-32">
            {selectedTrace && (
                <CausalFlowTooltip 
                    targetId={selectedTrace.id} 
                    summary={selectedTrace.summary} 
                    path={selectedTrace.path} 
                    onClose={() => setSelectedTrace(null)} 
                />
            )}

            {showCreate && (
                <UniversalFormModal 
                    title="发起战略集采" 
                    fields={[
                        { name: 'supplierId', label: '选择入驻供应商', type: 'select', required: true, options: suppliers.map(s => ({ label: `${s.master.name}`, value: s.id })) },
                        { name: 'skuId', label: '选择物料 SKU', type: 'select', required: true, options: materials.map(m => ({ label: `${m.master.name}`, value: m.id })) },
                        { name: 'amount', label: '合同总金额 (¥)', type: 'number', required: true },
                        { name: 'qty', label: '采购总数量', type: 'number', defaultValue: 100, required: true },
                        { name: 'eta', label: '期望到货日期', type: 'date', required: true }
                    ]} 
                    onClose={() => setShowCreate(false)} 
                    onSubmit={async (val) => { await procurementService.createPO(val); setShowCreate(false); refresh(); }} 
                />
            )}

            {showApprove && (
                <UniversalFormModal 
                    title="核准采购合同" 
                    fields={[{ name: 'remark', label: '审计核准意见', type: 'textarea', required: true }]} 
                    onClose={() => setShowApprove(null)} 
                    onSubmit={async (val) => { await procurementService.approveOrder(showApprove, val.remark); setShowApprove(null); refresh(); }} 
                />
            )}

            {showUpdateCmt && (
                <UniversalFormModal 
                    title="登记供应承诺变更" 
                    fields={[{ name: 'newEta', label: '调整后交期', type: 'date', required: true }, { name: 'reason', label: '变更原因', type: 'text', required: true }]} 
                    onClose={() => setShowUpdateCmt(null)} 
                    onSubmit={async (val) => { await procurementService.updateSupplierCommitment(showUpdateCmt, val); setShowUpdateCmt(null); refresh(); }} 
                />
            )}

            <header className="flex justify-between items-center px-4">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase italic leading-none">供应协同中心</h1>
                    <p className="text-slate-400 text-[10px] font-black mt-4 uppercase tracking-[0.4em] border-l-4 border-indigo-600 pl-6 italic">SRM & TMS Integrated Console</p>
                </div>
                <Button variant="primary" className="bg-slate-900 rounded-2xl h-16 px-10 font-black uppercase text-xs shadow-2xl" onClick={() => setShowCreate(true)}>+ 发起战略集采</Button>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                {orders.map(po => (
                    <IntegratedOrderCard 
                        key={po.id} po={po} 
                        exec={executionData.find(e => e.poId === po.id) || { poId: po.id, supplierName: po.master.supplierName, amount: po.master.totalAmount, currency: 'CNY', status: po.master.status, hasShipment: false, isException: false, actionLabel: '详情' }}
                        isSelected={selectedIds.includes(po.id)}
                        onSelect={() => setSelectedIds(prev => prev.includes(po.id) ? prev.filter(i => i !== po.id) : [...prev, po.id])}
                        onApprove={() => setShowApprove(po.id)} 
                        onUpdateCommitment={() => setShowUpdateCmt(po.id)}
                        onBookLogistics={() => logisticsModuleService.requestBookingFromPO(po.id).then(refresh)}
                        onShowTrace={handleShowTrace}
                    />
                ))}
            </div>
            <AIInsightBadge text="采购大脑：现已实现‘契约-履约’深度集成。每张采购单卡片都集成了物流生命线，当你在 SRM 修改日期或在 TMS 确认订舱时，卡片状态将通过因果共振实时对齐，彻底消除跨域沟通噪音。" />
        </div>
    );
};

export const procurementPlugin: PluginDefinition = {
  id: 'procurement',
  name: '采购执行 (SRM)',
  version: '13.0.0',
  icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>,
  component: ProcurementView
};
