
import { ViewSchema, ViewSection } from '../types';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { planningRepo } from '../infrastructure/PlanningRepo';
import { procurementRepo } from '../infrastructure/ProcurementRepo';
import { getProcurementOrder, isProcurementBackendEnabled } from './services/ProcurementApi';
import { getInventorySku, isInventoryBackendEnabled } from './services/InventoryApi';
import { getPlanningActive, isPlanningBackendEnabled } from './services/PlanningApi';
import { getGovernanceTicket, isGovernanceBackendEnabled } from './services/GovernanceApi';
import { getLedgerEntryById, isReadSideBackendEnabled } from './services/ReadSideApi';
import { financeRepo } from '../infrastructure/FinanceRepo';
import { productionRepo } from '../infrastructure/ProductionRepo';
import { causalEngine } from '../core/CausalEngine';
import { mdmService } from './MdmService';

/**
 * 🛠️ ViewSchemaAssembler
 * 职责：根据“状态 + 角色 + 业务规则”合成 UI 契约。
 */
export class ViewSchemaAssembler {

    /** 📖 装配【总账凭证 Ledger Entry】的视图契约 */
    async assembleLedgerEntrySchema(entryId: string): Promise<ViewSchema> {
        const agg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
        let entry = agg.ledger.find(e => e.id === entryId);
        if (!entry && isReadSideBackendEnabled()) {
            const remote = await getLedgerEntryById(entryId);
            if (remote) {
                const directionRaw = String(remote.direction || '').toUpperCase();
                const direction = directionRaw === 'DEBIT' ? 'DR' : directionRaw === 'CREDIT' ? 'CR' : directionRaw;
                entry = {
                    id: remote.id,
                    date: remote.entryDate ? new Date(remote.entryDate) : new Date(),
                    traceToken: remote.traceToken,
                    triggerEventId: remote.triggerEventId,
                    ruleVersionId: remote.ruleVersionId,
                    contextSnapshotId: remote.contextSnapshotId || '',
                    account: remote.account,
                    direction,
                    amount: remote.amount,
                    description: remote.description || '',
                    status: remote.status || 'COMMITTED',
                } as any;
            }
        }
        if (!entry) {
            return {
                subjectId: entryId,
                subjectType: 'FINANCE',
                title: `Ledger Entry: ${entryId}`,
                sections: [{
                    id: 'EMPTY',
                    title: 'Not found',
                    fields: [
                        { key: 'entryId', label: 'Entry ID', type: 'text', value: entryId, readOnly: true },
                        { key: 'status', label: 'Status', type: 'text', value: 'NOT_FOUND', readOnly: true },
                    ],
                }],
                allowedIntents: [],
            };
        }

        const voucherPacks = (Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [])
            .filter((x: any) => x?.kind === 'VOUCHER_PACK_FROZEN')
            .filter((x: any) => Array.isArray(x.entryIds) && x.entryIds.includes(entry.id))
            .slice(-2)
            .reverse();

        const notes = (Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [])
            .filter((x: any) => x?.kind === 'FINANCE_EXT_NOTE' && x?.triggerEventId === entry.triggerEventId)
            .slice(-8)
            .reverse();

        const sections: ViewSection[] = [
            {
                id: 'MASTER',
                title: '凭证核算身份 (Accounting Identity)',
                fields: [
                    { key: 'id', label: '凭证号', type: 'text', value: entry.id, readOnly: true },
                    { key: 'date', label: '过账日期', type: 'date', value: entry.date, readOnly: true },
                    { key: 'status', label: '核算状态', type: 'text', value: entry.status, readOnly: true }
                ]
            },
            {
                id: 'BUSINESS',
                title: '分录明细 (Entry Detail)',
                fields: [
                    { key: 'account', label: '会计科目', type: 'text', value: entry.account, readOnly: true },
                    { key: 'direction', label: '借贷方向', type: 'text', value: entry.direction === 'DR' ? '借 (Debit)' : '贷 (Credit)', readOnly: true },
                    { key: 'amount', label: '核算金额', type: 'currency', value: entry.amount, readOnly: true },
                    { key: 'description', label: '业务摘要', type: 'text', value: entry.description, readOnly: true }
                ]
            },
            {
                id: 'CAUSAL',
                title: '因果溯源 (Causal Trace)',
                fields: [
                    { key: 'traceToken', label: '因果令牌', type: 'text', value: entry.traceToken, readOnly: true },
                    { key: 'triggerEventId', label: '触发事件 ID', type: 'text', value: entry.triggerEventId, readOnly: true, helpText: '点击此 ID 可进一步穿透至原始业务域状态表。' }
                ]
            },
            ...(voucherPacks.length > 0
                ? [{
                    id: 'VOUCHER',
                    title: 'Frozen Voucher Pack (Solidified)',
                    fields: voucherPacks.flatMap((p: any, pi: number) => {
                        const packId = String(p.packId || '');
                        const scope = String(p.scope || '');
                        const createdAtIso = String(p.createdAtIso || '');
                        const vouchers = Array.isArray(p.vouchers) ? p.vouchers : [];
                        const sample = vouchers.slice(0, 6).map((v: any, vi: number) => ({
                            key: `v_${pi}_${vi}`,
                            label: `Voucher • ${String(v.voucherNo || v.voucherId || 'VCH')}`,
                            type: 'text' as const,
                            value: `${String(v.postingDateIso || '').slice(0, 10)} • ${String(v.ruleCodes || []).toString()} • lines=${Array.isArray(v.lines) ? v.lines.length : 0}`,
                            readOnly: true,
                        }));
                        return [
                            { key: `pack_${pi}`, label: 'Pack', type: 'text' as const, value: `${packId} • ${scope} • ${createdAtIso.slice(0, 19)}`, readOnly: true },
                            ...sample,
                        ];
                    }),
                }]
                : []),
            {
                id: 'AUDIT',
                title: '冲销理由 (Rollback Reason)',
                fields: [
                    { key: 'rollbackReason', label: '冲销原因', type: 'textarea', value: '', required: true, helpText: '必须填写原因；系统将生成红字对冲分录并标记原分录为 REVERSED。' }
                ]
            },
            {
                id: 'EXTENSION',
                title: '扩展表 (Manual Review Notes)',
                fields: [
                    ...(notes.length > 0
                        ? notes.map((n: any, idx: number) => ({
                            key: `note_${idx}`,
                            label: `${n.category || 'NOTE'} • ${n.actor || 'UNKNOWN'} • ${String(n.createdAt || '').slice(0, 19)}`,
                            type: 'text' as const,
                            value: n.note,
                            readOnly: true,
                        }))
                        : [{
                            key: 'note_empty',
                            label: 'Notes',
                            type: 'text' as const,
                            value: 'No notes yet for this triggerEventId.',
                            readOnly: true,
                        }]),
                    { key: 'manualReviewNote', label: '新增人工审核备注', type: 'textarea', value: '', required: true, helpText: '写入 FinanceAggregate.acceptanceSuite（扩展表），用于审计/治理标签。' }
                ]
            }
        ];

        return {
            subjectId: entryId,
            subjectType: 'FINANCE',
            title: `凭证溯源: ${entry.id}`,
            sections,
            allowedIntents: entry.status === 'COMMITTED'
                ? [
                    ...(entry.triggerEventId !== 'INIT'
                        ? [{ type: 'FinanceExtensionNoteAdded@v1', label: '写入人工审核备注', variant: 'secondary' as const }]
                        : []),
                    { type: 'FinanceEntryRollbackRequested', label: '执行红字冲销 (Rollback)', variant: 'danger', confirmText: '冲销将产生一笔反向对冲分录以抵消本项影响，确定执行？' }
                ]
                : []
        };
    }

    /** ⚖️ Assemble Governance Ticket detail schema (actionable review surface) */
    async assembleGovernanceTicketSchema(ticketId: string): Promise<ViewSchema> {
        const agg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
        let ticket = agg.tickets.find(t => t.id === ticketId);
        if (!ticket && isGovernanceBackendEnabled()) {
            const remote = await getGovernanceTicket(ticketId);
            if (remote) {
                ticket = {
                    id: remote.id,
                    sourceTraceToken: remote.sourceTraceToken,
                    triggerLogId: remote.triggerLogId,
                    domainId: remote.domainId,
                    category: remote.category as any,
                    description: remote.description,
                    status: remote.status as any,
                    severity: remote.severity as any,
                    createdAt: new Date(remote.createdAt),
                    resolvedAt: remote.resolvedAt ? new Date(remote.resolvedAt) : null,
                    resolutionAction: remote.resolutionAction || undefined,
                    responsibleActor: remote.responsibleActor || undefined,
                } as any;
            }
        }
        if (!ticket) {
            return {
                subjectId: ticketId,
                subjectType: 'GOVERNANCE',
                title: `Ticket: ${ticketId}`,
                sections: [{
                    id: 'EMPTY',
                    title: 'Not found',
                    fields: [
                        { key: 'ticketId', label: 'Ticket ID', type: 'text', value: ticketId, readOnly: true },
                        { key: 'status', label: 'Status', type: 'text', value: 'NOT_FOUND', readOnly: true },
                    ],
                }],
                allowedIntents: [],
            };
        }

        const triggerLogId = String(ticket.triggerLogId || '').trim();
        const originalEvent = triggerLogId ? causalEngine.getFullHistory().find(h => h.id === triggerLogId) : undefined;
        const skuAnchors = new Set<string>();
        if (originalEvent?.decisionOutput?.skuId) skuAnchors.add(String(originalEvent.decisionOutput.skuId));
        if (Array.isArray(originalEvent?.decisionOutput?.skuIds)) {
            for (const s of originalEvent.decisionOutput.skuIds) skuAnchors.add(String(s));
        }
        if (Array.isArray(originalEvent?.decisionOutput?.items)) {
            for (const it of originalEvent.decisionOutput.items) if (it?.skuId) skuAnchors.add(String(it.skuId));
        }

        const linkedLedger = triggerLogId
            ? agg.ledger.filter(e => e.triggerEventId === triggerLogId).slice(0, 6)
            : [];

        // Best-effort: show relevant inventory movements for known reference IDs (PO/SO/MO).
        const invAggs = await inventoryRepo.findAll();
        const invMovements = invAggs
            .flatMap(a => a.movements)
            .filter(m => m.referenceId === triggerLogId || m.referenceId === ticket.triggerLogId)
            .slice(-10)
            .reverse();

        const mo = triggerLogId.startsWith('MO-') ? await productionRepo.findById(triggerLogId) : null;

        const recentNotes = (Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [])
            .filter((x: any) => x?.kind === 'FINANCE_EXT_NOTE' && x?.triggerEventId === triggerLogId)
            .slice(-6)
            .reverse();

        const sections: ViewSection[] = [
            {
                id: 'MASTER',
                title: 'Ticket Identity',
                fields: [
                    { key: 'ticketId', label: 'Ticket ID', type: 'text', value: ticket.id, readOnly: true },
                    { key: 'triggerLogId', label: 'Trigger ID', type: 'text', value: triggerLogId, readOnly: true },
                    { key: 'status', label: 'Status', type: 'text', value: ticket.status, readOnly: true },
                    { key: 'severity', label: 'Severity', type: 'text', value: ticket.severity, readOnly: true },
                    { key: 'skuAnchors', label: 'SKU anchors', type: 'text', value: Array.from(skuAnchors).join(', ') || '-', readOnly: true },
                ],
            },
            {
                id: 'BUSINESS',
                title: 'Summary',
                fields: [
                    { key: 'category', label: 'Category', type: 'text', value: ticket.category, readOnly: true },
                    { key: 'description', label: 'Description', type: 'text', value: ticket.description, readOnly: true },
                ],
            },
            {
                id: 'LINKS',
                title: 'Linked Evidence (Read-only)',
                fields: [
                    ...(linkedLedger.length > 0
                        ? linkedLedger.map((e, idx) => ({
                            key: `gl_${idx}`,
                            label: `Ledger • ${e.account} ${e.direction}`,
                            type: 'text' as const,
                            value: `${e.id} • ¥${e.amount} • ${e.description}`,
                            readOnly: true,
                        }))
                        : [{
                            key: 'gl_empty',
                            label: 'Ledger',
                            type: 'text' as const,
                            value: 'No linked ledger entries for this trigger.',
                            readOnly: true,
                        }]),
                    ...(invMovements.length > 0
                        ? invMovements.map((m, idx) => ({
                            key: `inv_${idx}`,
                            label: `WMS • ${m.type}`,
                            type: 'text' as const,
                            value: `${m.id} • ${m.skuId} • qty=${m.quantity} • value=${m.totalValueChange}`,
                            readOnly: true,
                        }))
                        : [{
                            key: 'inv_empty',
                            label: 'WMS',
                            type: 'text' as const,
                            value: 'No linked inventory movements for this trigger.',
                            readOnly: true,
                        }]),
                    ...(mo
                        ? [{
                            key: 'mo_fin',
                            label: 'Production WIP',
                            type: 'text' as const,
                            value: `MO=${mo.id} • mat=${mo.finance.accumulatedMaterialCost} • labor=${mo.finance.accumulatedLaborCost} • oh=${mo.finance.overheadAllocated} • completed=${mo.master.completedQty}/${mo.master.plannedQty}`,
                            readOnly: true,
                        }]
                        : []),
                ],
            },
            {
                id: 'EXTENSION',
                title: 'Extension Notes (Audit Trail)',
                fields: [
                    ...(recentNotes.length > 0
                        ? recentNotes.map((n: any, idx: number) => ({
                            key: `note_${idx}`,
                            label: `${n.category || 'NOTE'} • ${n.actor || 'UNKNOWN'} • ${String(n.createdAt || '').slice(0, 19)}`,
                            type: 'text' as const,
                            value: n.note,
                            readOnly: true,
                        }))
                        : [{
                            key: 'note_empty',
                            label: 'Notes',
                            type: 'text' as const,
                            value: 'No notes yet for this ticket.',
                            readOnly: true,
                        }]),
                ],
            },
            {
                id: 'DECISION',
                title: 'Decision (Write-side)',
                fields: [
                    { key: 'ticketId', label: 'Ticket ID', type: 'text', value: ticket.id, readOnly: true },
                    { key: 'triggerEventId', label: 'Trigger event ID', type: 'text', value: triggerLogId, readOnly: true },
                    {
                        key: 'decisionAction',
                        label: 'Decision',
                        type: 'select',
                        value: 'INVESTIGATING',
                        required: true,
                        options: [
                            { label: 'Set INVESTIGATING', value: 'INVESTIGATING' },
                            { label: 'RESOLVE (approve)', value: 'RESOLVE' },
                            { label: 'VOID (reject)', value: 'VOID' },
                        ],
                    },
                    {
                        key: 'reasonCode',
                        label: 'Reason code',
                        type: 'select',
                        value: 'NEEDS_EVIDENCE',
                        required: true,
                        options: [
                            { label: 'NEEDS_EVIDENCE', value: 'NEEDS_EVIDENCE' },
                            { label: 'DATA_INCONSISTENT', value: 'DATA_INCONSISTENT' },
                            { label: 'POLICY_OVERRIDE', value: 'POLICY_OVERRIDE' },
                            { label: 'ROLLBACK_REQUIRED', value: 'ROLLBACK_REQUIRED' },
                            { label: 'NO_ISSUE', value: 'NO_ISSUE' },
                        ],
                    },
                    {
                        key: 'evidenceLinks',
                        label: 'Evidence links (one per line)',
                        type: 'textarea',
                        value: '',
                        required: false,
                        helpText: 'Optional. Attach internal links, screenshots, or external references.',
                    },
                    { key: 'decisionNote', label: 'Decision note', type: 'textarea', value: '', required: true },
                ],
            },
        ];

        return {
            subjectId: ticketId,
            subjectType: 'GOVERNANCE',
            title: `Ticket: ${ticket.id}`,
            sections,
            allowedIntents: [
                { type: 'GovernanceDecisionRecorded@v1', label: 'Record decision', variant: 'primary' },
            ],
        };
    }

    /**
     * 🛒 装配【采购订单 PO】的视图契约
     * 供财务中心穿透溯源使用
     */
    async assembleProcurementSchema(poId: string): Promise<ViewSchema> {
        let agg: any = await procurementRepo.findById(poId);
        if (!agg && isProcurementBackendEnabled()) {
            try {
                const payload = await getProcurementOrder(poId);
                agg = {
                    id: payload.id,
                    master: payload.master,
                    lines: payload.lines || [],
                    requirements: payload.requirements || [],
                };
            } catch {
                agg = null;
            }
        }
        if (!agg) {
            return {
                subjectId: poId,
                subjectType: 'PROCUREMENT',
                title: `Procurement: ${poId}`,
                sections: [{
                    id: 'EMPTY',
                    title: 'Not found',
                    fields: [
                        { key: 'poId', label: 'PO ID', type: 'text', value: poId, readOnly: true },
                        { key: 'status', label: 'Status', type: 'text', value: 'NOT_FOUND', readOnly: true },
                    ],
                }],
                allowedIntents: [],
            };
        }

        const sections: ViewSection[] = [
            {
                id: 'MASTER',
                title: '合同主体 (Contract Identity)',
                fields: [
                    { key: 'id', label: '采购单号', type: 'text', value: agg.id, readOnly: true },
                    { key: 'supplierName', label: '供应商', type: 'text', value: agg.master.supplierName, readOnly: true },
                    { key: 'totalAmount', label: '合同金额', type: 'currency', value: agg.master.totalAmount, readOnly: true },
                    { key: 'currency', label: '币种', type: 'text', value: agg.master.currency, readOnly: true },
                    { key: 'status', label: '当前状态', type: 'text', value: agg.master.status, readOnly: true },
                    { key: 'taxRate', label: '税率', type: 'text', value: String((agg.master as any).taxRate ?? ''), readOnly: true },
                    { key: 'invoiceType', label: '发票类型', type: 'text', value: String((agg.master as any).invoiceType ?? ''), readOnly: true },
                    { key: 'incoterms', label: '贸易条款', type: 'text', value: String((agg.master as any).incoterms ?? ''), readOnly: true },
                    { key: 'paymentTermCode', label: '付款条款', type: 'text', value: String((agg.master as any).paymentTermCode ?? ''), readOnly: true },
                    { key: 'buyerId', label: '采购员ID', type: 'text', value: String((agg.master as any).buyerId ?? ''), readOnly: true },
                    { key: 'buyerName', label: '采购员姓名', type: 'text', value: String((agg.master as any).buyerName ?? ''), readOnly: true },
                    { key: 'receivingAddress', label: '收货地址', type: 'textarea', value: String((agg.master as any).receivingAddress ?? ''), readOnly: true },
                    { key: 'receivingContact', label: '收货联系人', type: 'text', value: String((agg.master as any).receivingContactName ?? ''), readOnly: true },
                    { key: 'receivingPhone', label: '收货电话', type: 'text', value: String((agg.master as any).receivingContactPhone ?? ''), readOnly: true },
                    { key: 'remarks', label: '备注', type: 'textarea', value: String((agg.master as any).remarks ?? ''), readOnly: true },
                ]
            },
            {
                id: 'BUSINESS',
                title: '明细项 (Line Items)',
                fields: agg.lines.map((l, i) => {
                    const lineAmount = Math.round((Number(l.orderedQty) * Number(l.unitPrice)) * 100) / 100;
                    const openQty = Math.max(0, Number(l.orderedQty) - Number(l.receivedQty || 0));
                    return {
                        key: `line_${i}`,
                        label: `SKU: ${l.skuId} • ${l.productName}`,
                        type: 'text',
                        value: `Ordered: ${l.orderedQty} | Received: ${l.receivedQty} | Open: ${openQty} | Unit: ¥${Number(l.unitPrice).toFixed(2)} | Line: ¥${lineAmount.toLocaleString()}`,
                        readOnly: true,
                    };
                })
            },
            {
                id: 'REQUIREMENTS',
                title: '来源需求 (Requirements)',
                fields: (Array.isArray((agg as any).requirements) ? (agg as any).requirements : []).map((r: any, i: number) => ({
                    key: `req_${i}`,
                    label: `REQ: ${r.id} • ORDER: ${r.sourceOrderId || 'N/A'}`,
                    type: 'text',
                    value: `SKU=${r.skuId} • Qty=${r.requiredQty} • NeedBy=${new Date(r.requiredDate || r.requiredDateIso || Date.now()).toLocaleDateString()} • Urgency=${r.urgency} • Supplier=${r.suggestedSupplierName || 'N/A'} • Note=${String(r.note || '')}`,
                    readOnly: true,
                }))
            },
            {
                id: 'AUDIT',
                title: '治理备注 (Governance Context)',
                fields: [
                    { key: 'auditRemark', label: '审核/驳回理由', type: 'textarea', value: '', required: true, helpText: '若执行回退，请务必填写详细原因。' }
                ]
            }
        ];

        return {
            subjectId: poId,
            subjectType: 'PROCUREMENT',
            title: `溯源详情: ${agg.id}`,
            sections,
            allowedIntents: [
                { type: 'ProcurementPaymentReleased', label: '核准并释放支付', variant: 'primary' },
                { type: 'ProcurementAuditRejected', label: '审核驳回 (回退)', variant: 'danger', confirmText: '驳回后该订单将回到草稿态，确认继续？' }
            ]
        };
    }

    async assembleInventorySchema(skuId: string): Promise<ViewSchema> {
        let agg = await inventoryRepo.findById(skuId);
        if (!agg && isInventoryBackendEnabled()) {
            const remote = await getInventorySku(skuId);
            if (remote) {
                agg = {
                    id: remote.skuId,
                    master: {
                        id: remote.skuId,
                        name: remote.name,
                        category: remote.category,
                        subCategory: remote.subCategory || '',
                        uom: remote.uom,
                        minStockLevel: remote.minStockLevel ?? 0,
                        movingAverageCost: remote.movingAverageCost ?? 0,
                        standardCost: remote.standardCost ?? 0,
                        totalValue: remote.totalValue ?? 0,
                        updatedAt: new Date(remote.updatedAt || Date.now()),
                    },
                    extension: {
                        valuationStrategy: (remote.movingAverageCost ?? 0) > 0 ? 'MOVING_AVERAGE' : 'STANDARD_COST',
                        specs: {},
                    },
                    stocks: [],
                    movements: [],
                } as any;
            }
        }
        if (!agg) {
            return {
                subjectId: skuId,
                subjectType: 'INVENTORY',
                title: `Inventory: ${skuId}`,
                sections: [{
                    id: 'EMPTY',
                    title: 'Not found',
                    fields: [
                        { key: 'skuId', label: 'SKU ID', type: 'text', value: skuId, readOnly: true },
                        { key: 'status', label: 'Status', type: 'text', value: 'NOT_FOUND', readOnly: true },
                    ],
                }],
                allowedIntents: [],
            };
        }
        const [uoms, taxCodes] = await Promise.all([mdmService.listUoms(), mdmService.listTaxCodes()]);
        const uomOptions = uoms.map(u => ({ label: `${u.code} • ${u.name}`, value: u.code }));
        const taxOptions = taxCodes.map(t => ({ label: `${t.code} • ${t.name}`, value: t.code }));
        const currencyOptions = [
            { label: 'CNY', value: 'CNY' },
            { label: 'USD', value: 'USD' },
            { label: 'EUR', value: 'EUR' },
        ];
        const specs = (agg.extension as any)?.specs || {};
        const uomCode = String(specs.uomCode || agg.master.uom || 'PCS');
        const taxCode = String(specs.taxCode || 'VAT13');
        const currencyCode = String(specs.currencyCode || 'CNY');
        const sections: ViewSection[] = [
            {
                id: 'MASTER',
                title: '核心身份 (Identity)',
                fields: [
                    { key: 'name', label: 'SKU 名称', type: 'text', value: agg.master.name, readOnly: false },
                    { key: 'id', label: '物料编码', type: 'text', value: agg.id, readOnly: true },
                    { key: 'category', label: '品类大类', type: 'text', value: agg.master.category, readOnly: true }
                ]
            },
            {
                id: 'BUSINESS',
                title: '业务规则 (Policy)',
                fields: [
                    { key: 'minStock', label: '安全水位', type: 'number', value: agg.master.minStockLevel, readOnly: false },
                    { key: 'valuation', label: '计价模型', type: 'select', value: agg.extension.valuationStrategy, readOnly: false, options: [
                        { label: '移动加权平均', value: 'MOVING_AVERAGE' },
                        { label: '标准成本', value: 'STANDARD_COST' }
                    ]},
                    { key: 'uomCode', label: 'UoM', type: 'select', value: uomCode, readOnly: false, options: uomOptions },
                    { key: 'taxCode', label: 'Tax code', type: 'select', value: taxCode, readOnly: false, options: taxOptions },
                    { key: 'currencyCode', label: 'Currency', type: 'select', value: currencyCode, readOnly: false, options: currencyOptions },
                ]
            }
        ];
        return {
            subjectId: skuId,
            subjectType: 'INVENTORY',
            title: `资产档案: ${agg.master.name}`,
            sections,
            allowedIntents: [
                { type: 'InventoryBasicsUpdated', label: '保存基础资料', variant: 'primary' },
                { type: 'InventoryScrapRequested', label: '申请报废', variant: 'danger' }
            ]
        };
    }

    async assemblePlanningSchema(planId: string): Promise<ViewSchema> {
        let agg = await planningRepo.findActive();
        let plan: null | { planId: string; code: string; totalBudget: number } = null;
        if (!agg && isPlanningBackendEnabled()) {
            const remote = await getPlanningActive();
            if (remote) {
                plan = { planId: remote.planId, code: remote.code, totalBudget: remote.totalBudget };
            }
        }
        if (!agg && !plan) {
            return {
                subjectId: planId,
                subjectType: 'PLANNING',
                title: `Plan: ${planId}`,
                sections: [{
                    id: 'EMPTY',
                    title: 'Not found',
                    fields: [
                        { key: 'planId', label: 'Plan ID', type: 'text', value: planId, readOnly: true },
                        { key: 'status', label: 'Status', type: 'text', value: 'NOT_FOUND', readOnly: true },
                    ],
                }],
                allowedIntents: [],
            };
        }
        const sections: ViewSection[] = [{
            id: 'STRATEGY',
            title: '战略策略',
            fields: [
                { key: 'code', label: '企划编码', type: 'text', value: agg ? agg.master.code : plan?.code, readOnly: true },
                { key: 'totalBudget', label: '总预算', type: 'currency', value: agg ? agg.master.totalBudget : plan?.totalBudget, readOnly: false }
            ]
        }];
        return {
            subjectId: plan?.planId || planId, subjectType: 'PLANNING', title: `Plan: ${agg ? agg.master.code : plan?.code}`, sections,
            allowedIntents: [{ type: 'PlanningStrategyUpdated', label: '更新战略配置', variant: 'primary' }]
        };
    }
}

export const viewSchemaAssembler = new ViewSchemaAssembler();
