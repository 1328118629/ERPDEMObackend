
import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { OrderStatus, ProcurementAggregate, ProcurementLineItem, ProcurementMaster } from '../../domains/procurement/domain';
import { procurementService } from '../../application/ProcurementService';
import { logisticsModuleService } from '../../application/LogisticsModuleService';
import { governanceNoteService } from '../../application/GovernanceNoteService';
import { supplyChainService, ScmExecutionRow } from '../../application/SupplyChainService';
import { supplierRepo } from '../../infrastructure/SupplierRepo';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';
import { logisticsProbeService } from '../../application/LogisticsProbeService';
import { Card, Button, Badge, SearchInput, AIInsightBadge, CausalFlowTooltip } from '../../ui/components/SharedUI';
import { causalEngine } from '../../core/CausalEngine';
import { salesRepo } from '../../infrastructure/SalesRepo';
import { salesService } from '../../application/SalesService';
import { supplierService } from '../../application/SupplierService';
import { inventoryService } from '../../application/InventoryService';
import { isInventoryBackendEnabled } from '../../application/services/InventoryApi';
import { isSupplierBackendEnabled } from '../../application/services/SupplierApi';
import { isSalesBackendEnabled } from '../../application/services/SalesApi';
import { ProcurementSuggestion } from '../../application/OrderPrePlanService';
import { MaterialRequirement } from '../../domains/procurement/domain';
import { clearFocusContext, getFocusContext, setFocusContext } from '../../ui/interaction/FocusContext';
import { rankQuickSearch } from '../../ui/search/quickSearch';
import { useModal } from '../../ui/modal/ModalContext';
import { postP2PApprove, postP2PReject, postP2PSubmit } from '../../application/services/P2PCommandApi';
import { getP2PReadSideDetail, getP2PReadSideSummary, listP2PReadSideRecent, P2PReadSideDetail, P2PReadSideSummary } from '../../application/services/ReadSideApi';
import { NexusMinter } from '../../application/NexusMinter';

function safeJsonParse<T>(s: string, fallback: T): T {
    try {
        return JSON.parse(s) as T;
    } catch {
        return fallback;
    }
}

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
    onSubmit: () => void;
    onApprove: () => void;
    onReject: () => void;
    onUpdateCommitment: () => void;
    onBookLogistics: () => void;
    allowLocalActions: boolean;
    onShowTrace: (token: string) => void;
    p2pSummary?: P2PReadSideSummary | null;
    onGoInbound?: () => void;
    onGoFinance?: () => void;
}> = ({ po, exec, isSelected, onSelect, onSubmit, onApprove, onReject, onUpdateCommitment, onBookLogistics, allowLocalActions, onShowTrace, p2pSummary, onGoInbound, onGoFinance }) => (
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
            <div className="text-xs font-bold text-slate-700 truncate">
                {po.lines[0]?.skuId ? `${po.lines[0]?.skuId} • ${po.lines[0]?.productName}` : (po.lines[0]?.productName || 'N/A')}
                {po.lines.length > 1 ? ` 等 ${po.lines.length} 项` : ''}
            </div>
        </div>

        {/* 🚚 集成的物流生命线 */}
        <FulfillmentLifeline exec={exec} onClick={() => onShowTrace(`TRC-LOG-${po.id}`)} />

        {p2pSummary && (
            <div className="mt-4 grid grid-cols-4 gap-2">
                <Badge status={p2pSummary.steps?.PO_APPROVED?.present ? 'PO_OK' : 'PO_PENDING'} size="sm" />
                <Badge status={p2pSummary.steps?.GOODS_RECEIPT?.present ? 'GR_OK' : 'GR_PENDING'} size="sm" />
                <Badge status={p2pSummary.steps?.INVOICE?.present ? 'IV_OK' : 'IV_PENDING'} size="sm" />
                <Badge status={p2pSummary.steps?.PAYMENT?.present ? 'PAY_OK' : 'PAY_PENDING'} size="sm" />
            </div>
        )}
        {p2pSummary && p2pSummary.issues && p2pSummary.issues.length > 0 && (
            <div className="mt-2 text-[9px] font-mono text-rose-600">
                Issues: {p2pSummary.issues.slice(0, 3).join(', ')}
            </div>
        )}
        {(onGoInbound || onGoFinance) && (
            <div className="mt-4 flex gap-2 justify-end">
                {onGoInbound && (
                    <Button
                        variant="outline"
                        className="h-10 px-5 rounded-xl text-[10px] font-black uppercase bg-white"
                        onClick={(e) => { e.stopPropagation(); onGoInbound(); }}
                    >
                        Go GR
                    </Button>
                )}
                {onGoFinance && (
                    <Button
                        variant="outline"
                        className="h-10 px-5 rounded-xl text-[10px] font-black uppercase bg-white"
                        onClick={(e) => { e.stopPropagation(); onGoFinance(); }}
                    >
                        P2P Audit
                    </Button>
                )}
            </div>
        )}

        <div className="flex gap-2 justify-end mt-8">
            {allowLocalActions && (
                <Button variant="ghost" className="h-12 px-6 rounded-xl font-black text-[10px] bg-slate-100" onClick={(e) => { e.stopPropagation(); onUpdateCommitment(); }}>📝 承诺变更</Button>
            )}
            {allowLocalActions && po.master.status === 'APPROVED' && !exec.hasShipment && (
                <Button className="bg-blue-600 text-white px-8 h-12 rounded-xl font-black text-[10px] uppercase shadow-lg hover:scale-105" onClick={(e) => { e.stopPropagation(); onBookLogistics(); }}>🚚 申请订舱</Button>
            )}
            {(po.master.status === 'DRAFT' || po.master.status === 'REJECTED') && (
                <Button className="bg-indigo-600 text-white px-8 h-12 rounded-xl font-black text-[10px] uppercase shadow-lg hover:scale-105" onClick={(e) => { e.stopPropagation(); onSubmit(); }}>Submit PO</Button>
            )}
            {po.master.status === 'SUBMITTED' && (
                <>
                    <Button className="bg-emerald-600 text-white px-8 h-12 rounded-xl font-black text-[10px] uppercase shadow-lg hover:scale-105" onClick={(e) => { e.stopPropagation(); onApprove(); }}>Approve PO</Button>
                    <Button className="bg-rose-600 text-white px-6 h-12 rounded-xl font-black text-[10px] uppercase shadow-lg hover:scale-105" onClick={(e) => { e.stopPropagation(); onReject(); }}>Reject PO</Button>
                </>
            )}
        </div>
    </div>
);

export const ProcurementView: React.FC<{ onNavigate?: (moduleId: string) => void }> = ({ onNavigate }) => {
    const { openFormModal } = useModal();
    const [orders, setOrders] = useState<ProcurementAggregate[]>([]);
    const [executionData, setExecutionData] = useState<ScmExecutionRow[]>([]);
    const [suppliers, setSuppliers] = useState<any[]>([]);
    const [materials, setMaterials] = useState<any[]>([]);
    const [pendingReqs, setPendingReqs] = useState<MaterialRequirement[]>([]);
    const [p2pSummaries, setP2pSummaries] = useState<Record<string, P2PReadSideSummary>>({});
    const [reqViewMode, setReqViewMode] = useState<'FOCUSED' | 'ALL'>('FOCUSED');
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    // Dialogs are opened via global ModalProvider (single instance).
    const [blockNoteForPoId, setBlockNoteForPoId] = useState<string | null>(null);
    const [blockNoteTraceToken, setBlockNoteTraceToken] = useState<string>('TRC-PROC');
    const [blockNoteError, setBlockNoteError] = useState<string | null>(null);
    const [blockNoteDraft, setBlockNoteDraft] = useState<string>('');
    const [selectedTrace, setSelectedTrace] = useState<any | null>(null);
    const [loading, setLoading] = useState(true);
    const [focusOrder, setFocusOrder] = useState<{
        orderId: string;
        traceToken: string;
        prePlanId: string | null;
        suggestions: ProcurementSuggestion[];
        relatedPoId: string | null;
    } | null>(null);
    const [focusError, setFocusError] = useState<string | null>(null);
    const [poQuery, setPoQuery] = useState('');
    const [reqQuery, setReqQuery] = useState('');
    const poById = new Map<string, ProcurementAggregate>(orders.map(o => [o.id, o] as const));
    const execByPoId = new Map<string, ScmExecutionRow>(executionData.map(e => [e.poId, e] as const));

    const handleGoInbound = (poId: string) => {
        if (!onNavigate) return;
        const traceToken = `TRC-PO-${poId}`;
        setFocusContext({ focusPoId: poId, focusTraceToken: traceToken });
        onNavigate('inbound_ai');
    };

    const handleGoFinance = (poId: string) => {
        if (!onNavigate) return;
        const traceToken = `TRC-PO-${poId}`;
        setFocusContext({ focusPoId: poId, focusTraceToken: traceToken });
        onNavigate('finance');
    };

    const getReqProgress = (r: MaterialRequirement) => {
        const poId = r.linkedPoId ? String(r.linkedPoId) : '';
        const po = poId ? poById.get(poId) : null;
        const exec = poId ? execByPoId.get(poId) : null;
        const poStatus = String(po?.master?.status || '');
        const hasPo = !!po;
        const approved = poStatus === 'APPROVED' || poStatus === 'PAID' || poStatus === 'SHIPPING' || poStatus === 'PARTIAL_RECEIPT' || poStatus === 'COMPLETED';
        const hasShipment = !!exec?.hasShipment;
        const delivered = String(exec?.logisticsStatus || '').includes('DELIVERED') || String(exec?.logisticsStatus || '').includes('COMPLETED');
        const received = poStatus === 'PARTIAL_RECEIPT' || poStatus === 'COMPLETED';
        return { hasPo, poStatus, approved, hasShipment, delivered, received, exec };
    };

    const refreshFocusOrder = async (poList: ProcurementAggregate[]) => {
        const focus = getFocusContext();
        const focusOrderId = String(focus.focusOrderId || '').trim();
        const focusTraceToken = String(focus.focusTraceToken || '').trim();
        const focusPoId = String(focus.focusPoId || '').trim();

        if (!focusOrderId || !focusTraceToken) {
            setFocusOrder(null);
            setFocusError(null);
            return;
        }

        try {
            const so = isSalesBackendEnabled()
                ? await salesService.getOrderAggregate(focusOrderId)
                : await salesRepo.findById(focusOrderId);
            if (!so) {
                setFocusOrder(null);
                setFocusError(`Focused order not found: ${focusOrderId}`);
                return;
            }

            const snap = safeJsonParse<any>(so.extension.strategySnapshot || '{}', {});
            const prePlan = snap?.orderPrePlan || null;
            const suggestions: ProcurementSuggestion[] = Array.isArray(prePlan?.procurement?.suggestions)
                ? prePlan.procurement.suggestions
                : [];

            const relatedPoFromTrace =
                poList.find((po) => causalEngine.getFullHistory().some((e) => e.subjectId === po.id && e.traceToken === focusTraceToken)) ||
                null;

            const relatedPoId = focusPoId || relatedPoFromTrace?.id || null;

            setFocusOrder({
                orderId: focusOrderId,
                traceToken: focusTraceToken,
                prePlanId: typeof prePlan?.planId === 'string' ? prePlan.planId : null,
                suggestions,
                relatedPoId,
            });
            setFocusError(null);

            // One-time auto focus: if Sales provided a PO id, highlight it and clear the key.
            if (focusPoId) {
                setSelectedIds((prev) => (prev.length === 0 ? [focusPoId] : prev));
                clearFocusContext(['focusPoId']);
            } else if (relatedPoFromTrace && selectedIds.length === 0) {
                setSelectedIds([relatedPoFromTrace.id]);
            }
        } catch (e: any) {
            setFocusOrder(null);
            setFocusError(e?.message || 'Failed to load focused order context.');
        }
    };

    const refresh = async () => {
        setLoading(true);
        const [execRows, sList, iList, reqs, recent] = await Promise.all([
            supplyChainService.getExecutionView(),
            isSupplierBackendEnabled() ? supplierService.getSuppliers('ALL') : supplierRepo.findAll(),
            isInventoryBackendEnabled() ? inventoryService.getAllItems() : inventoryRepo.findAll(),
            procurementService.listPendingRequirements(),
            listP2PReadSideRecent(20).catch(() => []),
        ]);

        const supplierById = new Map(sList.map((s: any) => [String(s.id || '').trim(), s]));
        const details = await Promise.all(
            recent.map((row) => getP2PReadSideDetail(row.poId).catch(() => null)),
        );
        const summaries = await Promise.all(
            recent.map((row) => getP2PReadSideSummary(row.poId).catch(() => null)),
        );

        const backendOrders = details
            .filter((d): d is P2PReadSideDetail => Boolean(d && d.poId))
            .map((detail) => {
                const supplierId = String(detail.supplierId || '').trim();
                const supplier = supplierById.get(supplierId);
                const supplierName = detail.supplierName || supplier?.master?.name || supplierId || 'UNKNOWN';
                const currency = String(detail.currency || 'CNY');
                const totalAmount = Number(detail.totalAmount || 0);
                const status = (String(detail.status || 'SUBMITTED') as OrderStatus);
                const expectedDeliveryDate = detail.expectedDeliveryDateIso
                    ? new Date(detail.expectedDeliveryDateIso)
                    : new Date();
                const master = new ProcurementMaster(
                    detail.poId,
                    supplierId,
                    supplierName,
                    totalAmount,
                    currency,
                    status,
                    'UNPAID',
                    new Date(),
                    expectedDeliveryDate,
                );
                const lines = Array.isArray(detail.items) && detail.items.length > 0
                    ? detail.items.map((item, idx) => {
                        const orderedQty = Math.max(0, Number(item.orderedQty || 0));
                        const unitPrice = Number(item.unitPrice || 0);
                        const amount = Number(item.amount || 0);
                        const derivedUnit = orderedQty > 0 ? amount / orderedQty : 0;
                        return new ProcurementLineItem(
                            String(item.lineId || `L-${detail.poId}-${idx + 1}`),
                            String(item.skuId || `SKU-${idx + 1}`),
                            String(item.skuName || item.skuId || 'N/A'),
                            orderedQty,
                            0,
                            unitPrice > 0 ? unitPrice : derivedUnit,
                        );
                    })
                    : [
                        new ProcurementLineItem(
                            `L-${detail.poId}-01`,
                            'SKU-UNKNOWN',
                            'N/A',
                            Math.max(0, Number(detail.orderedQty || 0)),
                            0,
                            0,
                        ),
                    ];
                return new ProcurementAggregate(master, lines, [], { source: 'backend' });
            });

        setOrders(backendOrders);
        const summaryById = summaries
            .filter((s): s is P2PReadSideSummary => Boolean(s && s.poId))
            .reduce((acc, summary) => {
                acc[summary.poId] = summary;
                return acc;
            }, {} as Record<string, P2PReadSideSummary>);
        setP2pSummaries(summaryById);
        setExecutionData(execRows);
        setSuppliers(sList);
        setMaterials(iList);
        setPendingReqs(reqs);
        await refreshFocusOrder(backendOrders);
        setLoading(false);
    };

    useEffect(() => { refresh(); }, []);

    const baseRequirements = React.useMemo(() => {
        if (reqViewMode === 'FOCUSED' && focusOrder) {
            return pendingReqs.filter(
                (r) =>
                    String((r as any).sourceOrderId || '').trim() === focusOrder.orderId &&
                    String((r as any).traceToken || '').trim() === focusOrder.traceToken
            );
        }
        return pendingReqs;
    }, [pendingReqs, reqViewMode, focusOrder]);

    const visibleRequirements = React.useMemo(() => {
        const q = reqQuery.trim();
        if (!q) return baseRequirements;
        return rankQuickSearch(
            baseRequirements,
            q,
            (r) =>
                `${r.id} ${r.skuId} ${(r as any).skuName || ''} ${(r as any).sourceOrderId || ''} ${r.suggestedSupplierName || ''} ${r.urgency || ''}`,
            { limit: baseRequirements.length }
        ).map((h) => h.item);
    }, [baseRequirements, reqQuery]);

    const visibleOrders = React.useMemo(() => {
        const q = poQuery.trim();
        if (!q) return orders;
        return rankQuickSearch(
            orders,
            q,
            (po) => `${po.id} ${po.master?.supplierName || ''} ${po.master?.status || ''} ${po.master?.totalAmount || 0}`,
            { limit: orders.length }
        ).map((h) => h.item);
    }, [orders, poQuery]);

    const handleShowTrace = (token: string) => {
        const chain = causalEngine.getTraceChain(token);
        if (chain.length === 0) return;
        setSelectedTrace({
            id: token,
            summary: `全链路追踪：该单据正在从采购合同向物流事实演进。`,
            path: chain.map(l => ({ domain: l.domainId, desc: l.eventType }))
        });
    };

    const openEditRequirementDialog = (r: MaterialRequirement) => {
        openFormModal({
            title: '编辑采购需求 (Requirement)',
            subtitle: `REQ: ${r.id} • ORDER: ${(r as any).sourceOrderId || 'N/A'}`,
            fields: [
                { name: 'requiredQty', label: '需求数量', type: 'number', required: true, defaultValue: r.requiredQty },
                { name: 'requiredDate', label: '需求日期', type: 'date', required: true, defaultValue: new Date(r.requiredDate).toISOString().slice(0, 10) },
                {
                    name: 'urgency',
                    label: '紧急程度',
                    type: 'select',
                    required: true,
                    defaultValue: r.urgency,
                    options: [
                        { label: 'HIGH', value: 'HIGH' },
                        { label: 'NORMAL', value: 'NORMAL' },
                    ],
                },
                {
                    name: 'suggestedSupplierId',
                    label: '建议供应商',
                    type: 'select',
                    required: false,
                    defaultValue: r.suggestedSupplierId || '',
                    options: [{ label: 'None', value: '' }, ...suppliers.map((s: any) => ({ label: s.master.name, value: s.id }))],
                },
                { name: 'note', label: '备注', type: 'textarea', required: false, defaultValue: (r as any).note || '' },
            ],
            submitLabel: '保存变更',
            onSubmit: async (val) => {
                const supplierId = String(val.suggestedSupplierId || '').trim();
                const supplier = supplierId ? suppliers.find((s: any) => s.id === supplierId) : null;
                await procurementService.updateRequirement({
                    requirementId: r.id,
                    requiredQty: Number(val.requiredQty),
                    requiredDateIso: String(val.requiredDate || ''),
                    urgency: val.urgency === 'HIGH' ? 'HIGH' : 'NORMAL',
                    suggestedSupplierId: supplierId || null,
                    suggestedSupplierName: (supplier as any)?.master?.name || null,
                    note: String(val.note || ''),
                    actor: 'BUYER',
                });
                await refresh();
            },
        });
    };

    const openCreatePoFromRequirementDialog = (r: MaterialRequirement) => {
        openFormModal({
            title: '从需求创建采购单 (REQ → PO)',
            subtitle: `REQ: ${r.id} • SKU: ${r.skuId}`,
            fields: [
                {
                    name: 'supplierId',
                    label: '供应商',
                    type: 'select',
                    required: true,
                    defaultValue: r.suggestedSupplierId || '',
                    options: suppliers.map((s: any) => ({ label: s.master.name, value: s.id })),
                },
                { name: 'qty', label: '采购数量', type: 'number', required: true, defaultValue: r.requiredQty },
                { name: 'unitPrice', label: '含税单价 (¥)', type: 'number', required: true, defaultValue: 0 },
                { name: 'eta', label: '预计到货日期', type: 'date', required: true, defaultValue: new Date(r.requiredDate).toISOString().slice(0, 10) },
                { name: 'currency', label: '币种', type: 'text', required: true, defaultValue: 'CNY' },
                { name: 'taxRate', label: '税率 (0~1)', type: 'number', required: true, defaultValue: 0.13 },
                {
                    name: 'invoiceType',
                    label: '发票类型',
                    type: 'select',
                    required: true,
                    defaultValue: 'VAT_NORMAL',
                    options: [
                        { label: 'VAT_NORMAL', value: 'VAT_NORMAL' },
                        { label: 'VAT_SPECIAL', value: 'VAT_SPECIAL' },
                        { label: 'NONE', value: 'NONE' },
                    ],
                },
                {
                    name: 'paymentTermCode',
                    label: '付款条款',
                    type: 'select',
                    required: true,
                    defaultValue: 'PREPAID',
                    options: [
                        { label: 'PREPAID', value: 'PREPAID' },
                        { label: 'PARTIAL_PREPAID', value: 'PARTIAL_PREPAID' },
                        { label: 'NET30', value: 'NET30' },
                        { label: 'NET60', value: 'NET60' },
                        { label: 'COD', value: 'COD' },
                    ],
                },
                {
                    name: 'incoterms',
                    label: '贸易条款 (Incoterms)',
                    type: 'select',
                    required: true,
                    defaultValue: 'DDP',
                    options: [
                        { label: 'EXW', value: 'EXW' },
                        { label: 'FOB', value: 'FOB' },
                        { label: 'CIF', value: 'CIF' },
                        { label: 'DAP', value: 'DAP' },
                        { label: 'DDP', value: 'DDP' },
                    ],
                },
                {
                    name: 'priceBasis',
                    label: '价格含税',
                    type: 'select',
                    required: true,
                    defaultValue: 'TAX_INCLUDED',
                    options: [
                        { label: 'TAX_INCLUDED', value: 'TAX_INCLUDED' },
                        { label: 'TAX_EXCLUDED', value: 'TAX_EXCLUDED' },
                    ],
                },
                { name: 'buyerId', label: '采购员ID', type: 'text', required: true, defaultValue: 'EMP-000' },
                { name: 'buyerName', label: '采购员姓名', type: 'text', required: false, defaultValue: '' },
                { name: 'receivingAddress', label: '收货地址', type: 'textarea', required: true, defaultValue: '' },
                { name: 'receivingContactName', label: '收货联系人', type: 'text', required: true, defaultValue: '' },
                { name: 'receivingContactPhone', label: '收货电话', type: 'text', required: true, defaultValue: '' },
                { name: 'remarks', label: '采购备注', type: 'textarea', required: false, defaultValue: (r as any).note || '' },
            ],
            submitLabel: '创建采购单',
            onSubmit: async (val) => {
                const supplierId = String(val.supplierId || '').trim();
                const supplier = suppliers.find((s: any) => s.id === supplierId);
                const qty = Math.max(1, Math.floor(Number(val.qty) || 0));
                const unitPrice = Math.max(0, Number(val.unitPrice) || 0);
                const amount = Math.round(qty * unitPrice * 100) / 100;
                const poId = NexusMinter.mintRequirementId('PROC', 'PO');
                const traceToken = `TRC-PO-${poId}`;

                await postP2PSubmit({
                    poId,
                    supplierId,
                    supplierName: supplier?.master?.name || '',
                    amount,
                    currency: String(val.currency || 'CNY'),
                    traceToken,
                    note: String(val.remarks || ''),
                    etaIso: String(val.eta || ''),
                    items: [
                        {
                            lineId: `L-${poId}-01`,
                            skuId: r.skuId,
                            skuName: r.skuName,
                            orderedQty: qty,
                            unitPrice,
                            amount,
                        },
                    ],
                });
                await procurementService.linkRequirementToPo(r.id, poId);
                setSelectedIds([poId]);
                await refresh();
            },
        });
    };

    const openApprovePoDialog = (poId: string) => {
        openFormModal({
            title: '核准采购合同',
            fields: [{ name: 'remark', label: '审计核准意见', type: 'textarea', required: true }],
            submitLabel: '核准',
            onSubmit: async (val) => {
                try {
                    const po = orders.find((o) => o.id === poId);
                    if (!po) throw new Error('PO not found.');
                    const items = po.lines.map((l) => ({
                        lineId: l.id,
                        skuId: l.skuId,
                        orderedQty: Number(l.orderedQty || 0),
                        unitPrice: Number(l.unitPrice || 0),
                        amount: Number(l.orderedQty || 0) * Number(l.unitPrice || 0),
                    }));
                    await postP2PApprove({
                        poId,
                        supplierId: String(po.master.supplierId || '').trim(),
                        amount: Number(po.master.totalAmount || 0),
                        currency: String(po.master.currency || 'CNY'),
                        traceToken: `TRC-PO-${poId}`,
                        remark: String(val.remark || '').trim(),
                        items,
                    });
                    setOrders((prev) =>
                        prev.map((o) =>
                            o.id === poId
                                ? { ...o, master: { ...o.master, status: 'APPROVED' } }
                                : o,
                        ),
                    );
                } catch (e: any) {
                    const msg = e?.message || 'Approval failed.';
                    setBlockNoteForPoId(poId);
                    setBlockNoteError(msg);
                    setBlockNoteTraceToken(`TRC-PO-${poId}`);
                    setBlockNoteDraft(`Blocked: ${msg}\n\nNext action:`);
                }
            },
        });
    };

    const openSubmitPoDialog = (poId: string) => {
        openFormModal({
            title: 'Submit PO for approval',
            fields: [{ name: 'note', label: 'Submit note', type: 'textarea', required: false }],
            submitLabel: 'Submit',
            onSubmit: async (val) => {
                const po = orders.find((o) => o.id === poId);
                if (!po) throw new Error('PO not found.');
                const items = po.lines.map((l) => ({
                    lineId: l.id,
                    skuId: l.skuId,
                    skuName: l.productName,
                    orderedQty: Number(l.orderedQty || 0),
                    unitPrice: Number(l.unitPrice || 0),
                    amount: Number(l.orderedQty || 0) * Number(l.unitPrice || 0),
                }));
                await postP2PSubmit({
                    poId,
                    supplierId: String(po.master.supplierId || '').trim(),
                    supplierName: String(po.master.supplierName || '').trim(),
                    amount: Number(po.master.totalAmount || 0),
                    currency: String(po.master.currency || 'CNY'),
                    traceToken: `TRC-PO-${poId}`,
                    note: String(val.note || ''),
                    etaIso: po.master.expectedDeliveryDate?.toISOString().slice(0, 10),
                    items,
                });
                await refresh();
            },
        });
    };

    const openRejectPoDialog = (poId: string) => {
        openFormModal({
            title: 'Reject PO',
            fields: [{ name: 'reason', label: 'Rejection reason', type: 'textarea', required: true }],
            submitLabel: 'Reject',
            onSubmit: async (val) => {
                await postP2PReject({
                    poId,
                    traceToken: `TRC-PO-${poId}`,
                    reason: String(val.reason || ''),
                });
                await refresh();
            },
        });
    };

    const openUpdateCommitmentDialog = (poId: string) => {
        openFormModal({
            title: '登记供应承诺变更',
            fields: [
                { name: 'newEta', label: '调整后交期', type: 'date', required: true },
                { name: 'reason', label: '变更原因', type: 'text', required: true },
            ],
            submitLabel: '保存',
            onSubmit: async (val) => {
                await procurementService.updateSupplierCommitment(poId, val);
                await refresh();
            },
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

            {/* Note: procurement form dialogs are opened via global ModalProvider (single instance). */}
            {blockNoteForPoId && (
                <Card className="mx-4 p-6 border border-amber-200 bg-amber-50/40 rounded-[2rem]">
                    <div className="flex items-start justify-between gap-6">
                        <div>
                            <div className="text-[10px] font-black text-amber-700 uppercase tracking-widest">Approval blocked</div>
                            <div className="mt-1 text-sm font-black text-slate-900">PO {blockNoteForPoId}</div>
                            {blockNoteError && <div className="mt-2 text-xs font-mono text-amber-900 break-words">{blockNoteError}</div>}
                            <div className="mt-3 text-[10px] font-mono text-slate-500">Write a quick debug note (stored in Extension table + replayable).</div>
                        </div>
                        <div className="flex gap-2">
                            <Button
                                variant="outline"
                                className="h-10 px-5 rounded-2xl bg-white text-[10px] font-black uppercase"
                                onClick={() => { setBlockNoteForPoId(null); setBlockNoteError(null); setBlockNoteDraft(''); }}
                            >
                                Dismiss
                            </Button>
                            <Button
                                className="h-10 px-5 rounded-2xl text-[10px] font-black uppercase"
                                onClick={async () => {
                                    await governanceNoteService.addDebugNote({
                                        triggerEventId: `PROC-BLOCK-${blockNoteForPoId}`,
                                        subjectId: blockNoteForPoId,
                                        traceToken: blockNoteTraceToken,
                                        note: blockNoteDraft,
                                    });
                                    setBlockNoteForPoId(null);
                                    setBlockNoteError(null);
                                    setBlockNoteDraft('');
                                }}
                            >
                                Save note
                            </Button>
                        </div>
                    </div>
                    <textarea
                        value={blockNoteDraft}
                        onChange={(e) => setBlockNoteDraft(e.target.value)}
                        className="mt-4 w-full min-h-[110px] rounded-2xl border border-amber-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                    />
                </Card>
            )}

            {/* Note: procurement form dialogs are opened via global ModalProvider (single instance). */}

            <header className="flex justify-between items-center px-4">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase italic leading-none">供应协同中心</h1>
                    <p className="text-slate-400 text-[10px] font-black mt-4 uppercase tracking-[0.4em] border-l-4 border-indigo-600 pl-6 italic">SRM & TMS Integrated Console</p>
                </div>
                <Button
                    variant="primary"
                    className="bg-slate-900 rounded-2xl h-16 px-10 font-black uppercase text-xs shadow-2xl"
                    onClick={() => {
                        openFormModal({
                            title: '发起战略集采',
                            fields: [
                                { name: 'supplierId', label: '选择入驻供应商', type: 'select', required: true, options: suppliers.map((s: any) => ({ label: `${s.master.name}`, value: s.id })) },
                                { name: 'skuId', label: '选择物料 SKU', type: 'select', required: true, options: materials.map((m: any) => ({ label: `${m.master.name}`, value: m.id })) },
                                { name: 'amount', label: '合同总金额 (¥)', type: 'number', required: true },
                                { name: 'qty', label: '采购总数量', type: 'number', defaultValue: 100, required: true },
                                { name: 'eta', label: '期望到货日期', type: 'date', required: true },
                            ],
                            submitLabel: '创建采购合同',
                            onSubmit: async (val) => {
                                const supplierId = String(val.supplierId || '').trim();
                                const supplier = suppliers.find((s: any) => s.id === supplierId);
                                const skuId = String(val.skuId || '').trim();
                                const material = materials.find((m: any) => m.id === skuId);
                                const qty = Math.max(1, Math.floor(Number(val.qty) || 0));
                                const amount = Math.max(0, Number(val.amount) || 0);
                                const unitPrice = qty > 0 ? amount / qty : 0;
                                const poId = NexusMinter.mintRequirementId('PROC', 'PO');

                                await postP2PSubmit({
                                    poId,
                                    supplierId,
                                    supplierName: supplier?.master?.name || '',
                                    amount,
                                    currency: 'CNY',
                                    traceToken: `TRC-PO-${poId}`,
                                    etaIso: String(val.eta || ''),
                                    items: [
                                        {
                                            lineId: `L-${poId}-01`,
                                            skuId,
                                            skuName: material?.master?.name || '',
                                            orderedQty: qty,
                                            unitPrice,
                                            amount,
                                        },
                                    ],
                                });
                                await refresh();
                            },
                        });
                    }}
                >
                    + 发起战略集采
                </Button>
            </header>

            {/* Requirements Inbox (always visible) */}
            <Card className="mx-4 p-8 rounded-[3rem] border border-slate-200 bg-white shadow-xl">
                <div className="flex items-start justify-between gap-6">
                    <div>
                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Procurement requirements inbox</div>
                        <div className="mt-2 text-lg font-black text-slate-900">
                            Pending: {pendingReqs.filter(r => !r.linkedPoId).length}
                            <span className="text-slate-400 text-sm font-bold ml-3">• Total: {pendingReqs.length}</span>
                        </div>
                        <div className="mt-2 text-[11px] font-bold text-slate-600">
                            Buyers handle these requests and create POs (Sales does not auto-create POs).
                        </div>
                    </div>
                    <div className="flex gap-2 items-center">
                        <div className="flex gap-1 p-1.5 bg-slate-100 rounded-2xl shadow-inner h-12 items-center">
                            <button
                                onClick={() => setReqViewMode('FOCUSED')}
                                className={`px-5 py-2 text-[10px] font-black rounded-xl transition-all ${
                                    reqViewMode === 'FOCUSED' ? 'bg-white text-slate-900 shadow' : 'text-slate-500'
                                }`}
                            >
                                Focused
                            </button>
                            <button
                                onClick={() => setReqViewMode('ALL')}
                                className={`px-5 py-2 text-[10px] font-black rounded-xl transition-all ${
                                    reqViewMode === 'ALL' ? 'bg-white text-slate-900 shadow' : 'text-slate-500'
                                }`}
                            >
                                All
                            </button>
                        </div>
                        <Button
                            variant="outline"
                            className="h-12 px-8 rounded-2xl bg-white text-[10px] font-black uppercase"
                            onClick={refresh}
                        >
                            Refresh
                        </Button>
                    </div>
                </div>

                <div className="mt-6">
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Quick search (requirements)</div>
                    <SearchInput
                        value={reqQuery}
                        onChange={(e) => setReqQuery(String((e.target as any).value || ''))}
                        className="mt-2"
                        placeholder="Search REQ / SKU / order / supplier…"
                    />
                    <div className="mt-2 text-[10px] font-mono text-slate-500">Showing {visibleRequirements.length}/{baseRequirements.length}</div>
                </div>

                <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                    {(reqViewMode === 'FOCUSED' && focusOrder)
                        ? visibleRequirements
                            .slice(0, 10)
                            .map(r => (
                                <div key={r.id} className="p-5 rounded-2xl border border-slate-200 bg-slate-50">
                                    <div className="flex items-start justify-between gap-6">
                                        <div className="min-w-0">
                                            <div className="text-[11px] font-black text-slate-900 truncate">{r.skuName}</div>
                                            <div className="mt-1 text-[9px] font-mono text-slate-500 break-all">REQ: {r.id} • SKU: {r.skuId}</div>
                                            <div className="mt-2 text-[10px] text-slate-600">
                                                Qty: {r.requiredQty} • Need by: {new Date(r.requiredDate).toLocaleDateString()} • Urgency: {r.urgency}
                                            </div>
                                            {r.suggestedSupplierName && (
                                                <div className="mt-1 text-[10px] text-slate-600">Suggested supplier: {r.suggestedSupplierName}</div>
                                            )}
                                            {(() => {
                                                const p = getReqProgress(r);
                                                const poId = r.linkedPoId ? String(r.linkedPoId) : '';
                                                return (
                                                    <div className="mt-4">
                                                        <div className="flex flex-wrap gap-2">
                                                            <Badge status="REQ" size="sm" />
                                                            <Badge status={p.hasPo ? 'PO_CREATED' : 'PO_TODO'} size="sm" />
                                                            <Badge status={p.approved ? 'APPROVED' : 'APPROVAL_TODO'} size="sm" />
                                                            <Badge status={p.hasShipment ? 'LOGISTICS' : 'NO_LOGISTICS'} size="sm" />
                                                            <Badge status={p.delivered ? 'DELIVERED' : 'IN_TRANSIT'} size="sm" />
                                                            <Badge status={p.received ? 'RECEIPT' : 'RECEIPT_TODO'} size="sm" />
                                                        </div>
                                                        {r.linkedPoId && (
                                                            <div className="mt-2 text-[9px] font-mono text-slate-500">
                                                                PO={r.linkedPoId} • PO_STATUS={p.poStatus || 'N/A'} • LOG={String(p.exec?.logisticsStatus || 'N/A')}
                                                            </div>
                                                        )}
                                                        {r.linkedPoId && p.exec && (
                                                            <div className="mt-3">
                                                                <FulfillmentLifeline exec={p.exec} onClick={() => handleShowTrace(String((r as any).traceToken || `TRC-SALES-${(r as any).sourceOrderId || ''}`))} />
                                                            </div>
                                                        )}
                                                        {poId && (!p.exec || !p.exec.hasShipment) && (
                                                            <div className="mt-3 flex justify-end">
                                                                <Button
                                                                    className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase bg-blue-600 text-white"
                                                                    onClick={async () => {
                                                                        const tt = String((r as any).traceToken || '').trim();
                                                                        await logisticsModuleService.requestBookingFromPO(poId, tt || undefined);
                                                                        await refresh();
                                                                    }}
                                                                >
                                                                    Request booking
                                                                </Button>
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })()}
                                            <div className="mt-4 flex gap-2">
                                                <Button
                                                    variant="outline"
                                                    className="h-9 px-4 rounded-xl text-[10px] font-black uppercase bg-white"
                                                    onClick={() => openEditRequirementDialog(r)}
                                                >
                                                    Edit
                                                </Button>
                                                <Button
                                                    className="h-9 px-4 rounded-xl text-[10px] font-black uppercase bg-slate-900 text-white"
                                                    onClick={() => openCreatePoFromRequirementDialog(r)}
                                                >
                                                    Create PO
                                                </Button>
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <Badge status={r.linkedPoId ? 'LINKED' : 'PENDING'} size="sm" />
                                            {r.linkedPoId && <div className="mt-2 text-[9px] font-mono text-slate-500">PO: {r.linkedPoId}</div>}
                                        </div>
                                    </div>
                                </div>
                            ))
                        : visibleRequirements
                            .slice(0, 10)
                            .map(r => (
                                <div key={r.id} className="p-5 rounded-2xl border border-slate-200 bg-slate-50">
                                    <div className="flex items-start justify-between gap-6">
                                        <div className="min-w-0">
                                            <div className="text-[11px] font-black text-slate-900 truncate">{r.skuName}</div>
                                            <div className="mt-1 text-[9px] font-mono text-slate-500 break-all">REQ: {r.id} • SKU: {r.skuId}</div>
                                            <div className="mt-2 text-[10px] text-slate-600">
                                                Qty: {r.requiredQty} • Need by: {new Date(r.requiredDate).toLocaleDateString()}
                                            </div>
                                            <div className="mt-1 text-[9px] font-mono text-slate-500">
                                                Order: {(r as any).sourceOrderId || 'N/A'} • Trace: {String((r as any).traceToken || '').slice(0, 24)}
                                            </div>
                                            <div className="mt-4 flex gap-2">
                                                <Button
                                                    variant="outline"
                                                    className="h-9 px-4 rounded-xl text-[10px] font-black uppercase bg-white"
                                                    onClick={() => openEditRequirementDialog(r)}
                                                >
                                                    Edit
                                                </Button>
                                                <Button
                                                    className="h-9 px-4 rounded-xl text-[10px] font-black uppercase bg-slate-900 text-white"
                                                    onClick={() => openCreatePoFromRequirementDialog(r)}
                                                >
                                                    Create PO
                                                </Button>
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <Badge status={r.linkedPoId ? 'LINKED' : 'PENDING'} size="sm" />
                                        </div>
                                    </div>
                                </div>
                            ))
                    }
                    {baseRequirements.length === 0 && (
                        <div className="p-10 text-center text-slate-400 font-bold">No pending procurement requests yet.</div>
                    )}
                    {baseRequirements.length > 0 && visibleRequirements.length === 0 && (
                        <div className="p-10 text-center text-slate-400 font-bold">No requirements match.</div>
                    )}
                </div>
            </Card>

            {(focusOrder || focusError) && (
                <Card className="mx-4 p-8 rounded-[3rem] border border-indigo-100 bg-indigo-50/30 shadow-xl">
                    <div className="flex items-start justify-between gap-6">
                        <div>
                            <div className="text-[10px] font-black text-indigo-700 uppercase tracking-widest">Focused order tasks (from Sales)</div>
                            {focusError && (
                                <div className="mt-2 text-xs font-mono text-rose-700 break-words">{focusError}</div>
                            )}
                            {focusOrder && (
                                <div className="mt-3 space-y-2">
                                    <div className="text-lg font-black text-slate-900">{focusOrder.orderId}</div>
                                    <div className="text-[10px] font-mono text-slate-600 break-all">TRACE: {focusOrder.traceToken}</div>
                                    <div className="flex flex-wrap gap-2 mt-3">
                                        <Badge status={focusOrder.prePlanId ? 'PREPLAN_READY' : 'PREPLAN_TODO'} size="sm" />
                                        <Badge status={`SUGGESTIONS_${focusOrder.suggestions.length}`} size="sm" />
                                        <Badge status={focusOrder.relatedPoId ? 'PO_LINKED' : 'PO_TODO'} size="sm" />
                                    </div>
                                </div>
                            )}
                        </div>
                        <div className="flex gap-2">
                            <Button
                                variant="outline"
                                className="h-10 px-6 rounded-2xl bg-white text-[10px] font-black uppercase"
                                onClick={() => {
                                    clearFocusContext(['focusOrderId', 'focusTraceToken', 'focusPoId']);
                                    setFocusOrder(null);
                                    setFocusError(null);
                                }}
                            >
                                Clear focus
                            </Button>
                            <Button
                                className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase bg-slate-900 text-white"
                                onClick={refresh}
                            >
                                Refresh
                            </Button>
                        </div>
                    </div>

                    {focusOrder && focusOrder.suggestions.length > 0 && (
                        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="p-6 bg-white rounded-2xl border border-slate-200">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Top procurement suggestion</div>
                                <div className="mt-3 text-sm font-black text-slate-900">{focusOrder.suggestions[0].componentSkuId}</div>
                                <div className="mt-1 text-[10px] font-bold text-slate-500 uppercase">{focusOrder.suggestions[0].supplierName}</div>
                                <div className="mt-4 grid grid-cols-3 gap-4 text-[10px]">
                                    <div>
                                        <div className="text-slate-400 uppercase font-black mb-1">Qty</div>
                                        <div className="text-slate-900 font-bold">{focusOrder.suggestions[0].recommendedQty} {focusOrder.suggestions[0].uom}</div>
                                    </div>
                                    <div>
                                        <div className="text-slate-400 uppercase font-black mb-1">ETA</div>
                                        <div className="text-slate-900 font-bold">{new Date(focusOrder.suggestions[0].etaIso).toLocaleDateString()}</div>
                                    </div>
                                    <div>
                                        <div className="text-slate-400 uppercase font-black mb-1">Est</div>
                                        <div className="text-slate-900 font-bold">¥{Number(focusOrder.suggestions[0].estimatedAmount || 0).toLocaleString()}</div>
                                    </div>
                                </div>
                                <div className="mt-3 text-[10px] text-slate-500 italic">{focusOrder.suggestions[0].reason}</div>
                                <div className="mt-5 flex gap-2">
                                    {focusOrder.relatedPoId && (
                                        <Button
                                            className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase bg-indigo-600 text-white"
                                            onClick={() => setSelectedIds([focusOrder.relatedPoId!])}
                                        >
                                            Open linked PO
                                        </Button>
                                    )}
                                    <Button
                                        variant="outline"
                                        className="h-10 px-6 rounded-2xl bg-white text-[10px] font-black uppercase"
                                        onClick={() => handleShowTrace(focusOrder.traceToken)}
                                    >
                                        Trace
                                    </Button>
                                </div>
                            </div>

                            <div className="p-6 bg-white rounded-2xl border border-slate-200">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">All suggestions</div>
                                <div className="mt-4 space-y-3 max-h-[240px] overflow-y-auto custom-scrollbar">
                                    {focusOrder.suggestions.slice(0, 8).map((sug, idx) => (
                                        <div key={`${sug.componentSkuId}-${idx}`} className="p-4 bg-slate-50 rounded-xl border border-slate-100">
                                            <div className="flex items-start justify-between gap-4">
                                                <div>
                                                    <div className="text-[11px] font-black text-slate-900">{sug.componentSkuId}</div>
                                                    <div className="text-[9px] font-bold text-slate-500 uppercase">{sug.supplierName}</div>
                                                </div>
                                                <div className="text-right">
                                                    <div className="text-[11px] font-black text-slate-900">¥{Number(sug.estimatedAmount || 0).toLocaleString()}</div>
                                                    <div className="text-[9px] text-slate-500 font-mono">{new Date(sug.etaIso).toLocaleDateString()}</div>
                                                </div>
                                            </div>
                                            <div className="mt-2 text-[9px] text-slate-500">Qty: {sug.recommendedQty} {sug.uom}</div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    {focusOrder && (
                        <div className="mt-6 p-6 bg-white rounded-2xl border border-slate-200">
                            <div className="flex items-start justify-between gap-6">
                                <div>
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Pending procurement requests</div>
                                    <div className="mt-2 text-[11px] font-bold text-slate-700">
                                        Buyers create POs from these requests (Sales should not auto-create POs).
                                    </div>
                                </div>
                                <Button
                                    variant="outline"
                                    className="h-10 px-6 rounded-2xl bg-white text-[10px] font-black uppercase"
                                    onClick={refresh}
                                >
                                    Refresh
                                </Button>
                            </div>
                            <div className="mt-5 space-y-3">
                                {pendingReqs
                                    .filter(r => String((r as any).sourceOrderId || '').trim() === focusOrder.orderId && String((r as any).traceToken || '').trim() === focusOrder.traceToken)
                                    .slice(0, 8)
                                    .map(r => (
                                        <div key={r.id} className="p-4 bg-slate-50 rounded-xl border border-slate-100">
                                            <div className="flex items-start justify-between gap-6">
                                                <div>
                                                    <div className="text-[11px] font-black text-slate-900">{r.skuName}</div>
                                                    <div className="text-[9px] font-mono text-slate-500">{r.skuId} • REQ: {r.id}</div>
                                                    <div className="mt-2 text-[9px] text-slate-500">
                                                        Qty: {r.requiredQty} • Need by: {new Date(r.requiredDate).toLocaleDateString()} • Urgency: {r.urgency}
                                                    </div>
                                                    {r.suggestedSupplierName && (
                                                        <div className="mt-1 text-[9px] text-slate-500">Suggested: {r.suggestedSupplierName}</div>
                                                    )}
                                                </div>
                                                <div className="text-right">
                                                    <Badge status={r.linkedPoId ? 'LINKED' : 'PENDING'} size="sm" />
                                                    {r.linkedPoId && (
                                                        <div className="mt-2 text-[9px] font-mono text-slate-500">PO: {r.linkedPoId}</div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                {pendingReqs.filter(r => String((r as any).sourceOrderId || '').trim() === focusOrder.orderId && String((r as any).traceToken || '').trim() === focusOrder.traceToken).length === 0 && (
                                    <div className="text-center py-8 text-slate-400 text-sm font-bold">
                                        No procurement request received yet for this order.
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </Card>
            )}

            <Card className="mx-4 p-6 rounded-[2.5rem] bg-white border border-slate-100 shadow-sm">
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Quick search (PO)</div>
                <SearchInput
                    value={poQuery}
                    onChange={(e) => setPoQuery(String((e.target as any).value || ''))}
                    className="mt-2"
                    placeholder="Search PO / supplier / status / amount…"
                />
                <div className="mt-2 text-[10px] font-mono text-slate-500">Showing {visibleOrders.length}/{orders.length}</div>
            </Card>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-10 px-4">
                {visibleOrders.map(po => (
                    <IntegratedOrderCard 
                        key={po.id} po={po} 
                        exec={executionData.find(e => e.poId === po.id) || { poId: po.id, supplierName: po.master.supplierName, amount: po.master.totalAmount, currency: 'CNY', status: po.master.status, hasShipment: false, isException: false, actionLabel: '详情' }}
                        isSelected={selectedIds.includes(po.id)}
                        onSelect={() => setSelectedIds(prev => prev.includes(po.id) ? prev.filter(i => i !== po.id) : [...prev, po.id])}
                        onSubmit={() => openSubmitPoDialog(po.id)}
                        onApprove={() => openApprovePoDialog(po.id)} 
                        onReject={() => openRejectPoDialog(po.id)}
                        onUpdateCommitment={() => openUpdateCommitmentDialog(po.id)}
                        onBookLogistics={() => logisticsModuleService.requestBookingFromPO(po.id).then(refresh)}
                        allowLocalActions={String((po as any)?.aiInsight?.source || '') !== 'backend'}
                        onShowTrace={handleShowTrace}
                        p2pSummary={p2pSummaries[po.id]}
                        onGoInbound={onNavigate ? () => handleGoInbound(po.id) : undefined}
                        onGoFinance={onNavigate ? () => handleGoFinance(po.id) : undefined}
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
