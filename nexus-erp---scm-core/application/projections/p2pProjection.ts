import { causalEngine } from '../../core/CausalEngine';
import { financeRepo } from '../../infrastructure/FinanceRepo';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';
import { procurementRepo } from '../../infrastructure/ProcurementRepo';
import type { ProjectionDoc, ProjectionResult } from './types';

export type P2PDocType = 'PURCHASE_ORDER' | 'GOODS_RECEIPT' | 'AP_INVOICE' | 'AP_PAYMENT';
export type P2PAnchorType = 'FIN_CONTEXT_SNAPSHOT' | 'PAYMENT_EVENT' | 'INVOICE_EVENT' | 'GR_EVENT' | 'PO_APPROVED_EVENT' | 'PO_ID';

export type P2PMetrics = {
    contractAmount: number;
    receivedValue: number;
    receivedQty: number;
    invoicedAmount: number;
    paidAmount: number;

    postedAccrual: number;
    postedGr: number;
    postedMatch: number;
    postedPayment: number;

    balPoAccrualPending: number;
    balApGrni: number;
    balApTrade: number;

    diffAmount: number;
    matchStatusCode: number;
};

export type P2PProjection = ProjectionResult<'P2P', 'PO_ID', P2PDocType, P2PAnchorType, P2PMetrics>;

function lastLog(history: any[], poId: string, eventType: string): any | null {
    for (let i = history.length - 1; i >= 0; i--) {
        const h: any = history[i];
        if (String(h.eventType) !== eventType) continue;
        if (String(h.subjectId) === poId) return h;
        const oid = String(h.decisionOutput?.orderId || '').trim();
        if (oid && oid === poId) return h;
        const ref = String(h.decisionOutput?.referenceId || '').trim();
        if (ref && ref === poId) return h;
    }
    return null;
}

function snapshotIdForSource(finAgg: any, sourceId: string): string {
    for (const s of finAgg.snapshots || []) {
        if (String((s as any).sourceId || '') === sourceId) return String((s as any).id || '');
    }
    return '';
}

function sumLedgerBySource(
    finAgg: any,
    snapshotSourceById: Map<string, string>,
    sourceId: string,
    ruleId: string,
    direction: 'DR' | 'CR',
    account: string,
): number {
    if (!ruleId) return 0;
    return finAgg.ledger
        .filter((e: any) => e.direction === direction)
        .filter((e: any) => e.ruleVersionId === ruleId)
        .filter((e: any) => snapshotSourceById.get(String(e.contextSnapshotId)) === sourceId)
        .filter((e: any) => e.account === account)
        .reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
}

function sumAccountBalance(finAgg: any, snapshotSourceById: Map<string, string>, sourceId: string, account: string): number {
    const dr = finAgg.ledger
        .filter((e: any) => e.direction === 'DR')
        .filter((e: any) => snapshotSourceById.get(String(e.contextSnapshotId)) === sourceId)
        .filter((e: any) => e.account === account)
        .reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
    const cr = finAgg.ledger
        .filter((e: any) => e.direction === 'CR')
        .filter((e: any) => snapshotSourceById.get(String(e.contextSnapshotId)) === sourceId)
        .filter((e: any) => e.account === account)
        .reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
    return Number(dr) - Number(cr);
}

export async function buildP2PProjection(poId: string): Promise<P2PProjection | null> {
    const pid = String(poId || '').trim();
    if (!pid) return null;

    const [po, finAgg, invAggs] = await Promise.all([
        procurementRepo.findById(pid),
        financeRepo.getFiscalPeriod('FY2024-LIVE'),
        inventoryRepo.findAll(),
    ]);
    if (!po) return null;

    const history = causalEngine.getFullHistory();
    const traceToken = `TRC-PO-${pid}`;

    const approved = lastLog(history, pid, 'OrderApproved@v1');
    const invoice = lastLog(history, pid, 'InvoiceReceived@v1');
    const payment = lastLog(history, pid, 'ProcurementPaymentReleased@v1');
    const grLog = [...history].reverse().find((h: any) => {
        if (String(h.eventType) !== 'PhysicalStockAdjusted@v1') return false;
        const ref = String(h.decisionOutput?.referenceId || '').trim();
        const reason = String(h.decisionOutput?.reason || '');
        return ref === pid && reason.includes('Inbound');
    }) as any | undefined;

    const grMovements = invAggs
        .flatMap((a) => a.movements)
        .filter((m) => m.type === 'INBOUND_PO' && m.referenceId === pid);
    const receivedValue = grMovements.reduce((s, m) => s + (Number(m.totalValueChange) || 0), 0);
    const receivedQty = grMovements.reduce((s, m) => s + (Number(m.quantity) || 0), 0);

    const invoices = finAgg.invoices.filter((iv: any) => String(iv.poId) === pid);
    const invoicedAmount = invoices.reduce((s: number, x: any) => s + (Number(x.amount) || 0), 0);
    const paidAmount = invoices.reduce((s: number, x: any) => s + (Number((x as any).paidAmount) || 0), 0);

    const snapshotSourceById = new Map<string, string>();
    for (const s of finAgg.snapshots) snapshotSourceById.set(String((s as any).id), String((s as any).sourceId || ''));

    const ruleByCode = new Map<string, string>(finAgg.rules.map((r: any) => [String(r.master.code), String(r.master.id)]));
    const ruleIdAccrual = ruleByCode.get('P2P_ACCRUAL') || '';
    const ruleIdGr = ruleByCode.get('P2P_GR') || '';
    const ruleIdMatch = ruleByCode.get('P2P_MATCH') || '';
    const ruleIdPay = ruleByCode.get('P2P_PAYMENT') || '';

    // Posting amounts (DR sides) — DR is sufficient as each posting has DR+CR.
    const postedAccrual = sumLedgerBySource(finAgg, snapshotSourceById, pid, ruleIdAccrual, 'DR', 'PO_ACCRUAL_PENDING');
    const postedGr = sumLedgerBySource(finAgg, snapshotSourceById, pid, ruleIdGr, 'DR', 'INVENTORY_RAW');
    const postedMatch = sumLedgerBySource(finAgg, snapshotSourceById, pid, ruleIdMatch, 'DR', 'ACCOUNTS_PAYABLE_GRNI');
    const postedPayment = sumLedgerBySource(finAgg, snapshotSourceById, pid, ruleIdPay, 'DR', 'ACCOUNTS_PAYABLE_TRADE');

    // Account balances for financial closure
    const balPoAccrualPending = sumAccountBalance(finAgg, snapshotSourceById, pid, 'PO_ACCRUAL_PENDING');
    const balApGrni = sumAccountBalance(finAgg, snapshotSourceById, pid, 'ACCOUNTS_PAYABLE_GRNI');
    const balApTrade = sumAccountBalance(finAgg, snapshotSourceById, pid, 'ACCOUNTS_PAYABLE_TRADE');

    const contractAmount = Number(po.master.totalAmount) || 0;
    const diffAmount = Number(invoicedAmount) - Number(contractAmount);

    // Match status: reuse the same tolerance logic as existing reconciliation (simplified).
    const matchStatusCode =
        receivedValue <= 0.0001
            ? 0 // GR_PENDING
            : invoicedAmount <= 0.0001
                ? 1 // INV_PENDING
                : Math.abs(receivedValue - invoicedAmount) > 1.0
                    ? 2 // PRICE_MISMATCH
                    : 3; // MATCHED

    const issues: string[] = [];
    if (!approved && postedAccrual <= 0.0001) issues.push('MISSING_PO_APPROVAL_OR_ACCRUAL');
    if (receivedValue <= 0.0001) issues.push('MISSING_GR');
    if (receivedValue > 0.0001 && postedGr <= 0.0001) issues.push('MISSING_GR_POSTING');
    if (invoicedAmount <= 0.0001) issues.push('MISSING_INVOICE');
    if (invoicedAmount > 0.0001 && matchStatusCode !== 3) issues.push(`NOT_MATCHED:${matchStatusCode}`);
    if (matchStatusCode === 3 && postedMatch <= 0.0001) issues.push('MISSING_MATCH_POSTING');
    if (paidAmount > 0.0001 && postedPayment <= 0.0001) issues.push('MISSING_PAYMENT_POSTING');
    if (Math.abs(diffAmount) > 0.01) issues.push('INVOICE_VS_PO_DIFF');
    if (Math.abs(balPoAccrualPending) > 0.01) issues.push('BAL_PO_ACCRUAL_PENDING_NOT_ZERO');
    if (Math.abs(balApGrni) > 0.01) issues.push('BAL_AP_GRNI_NOT_ZERO');
    if (Math.abs(balApTrade) > 0.01) issues.push('BAL_AP_TRADE_NOT_ZERO');

    const isClosed =
        receivedValue > 0.0001 &&
        postedAccrual > 0.0001 &&
        postedGr > 0.0001 &&
        matchStatusCode === 3 &&
        postedMatch > 0.0001 &&
        paidAmount > 0.0001 &&
        postedPayment > 0.0001 &&
        Math.abs(diffAmount) < 0.01 &&
        Math.abs(balPoAccrualPending) < 0.01 &&
        Math.abs(balApGrni) < 0.01 &&
        Math.abs(balApTrade) < 0.01;

    const snapId = snapshotIdForSource(finAgg, pid);
    const primaryAnchor: { type: P2PAnchorType; id: string } =
        snapId
            ? { type: 'FIN_CONTEXT_SNAPSHOT', id: snapId }
            : payment
                ? { type: 'PAYMENT_EVENT', id: String((payment as any).id) }
                : invoice
                    ? { type: 'INVOICE_EVENT', id: String((invoice as any).id) }
                    : grLog
                        ? { type: 'GR_EVENT', id: String((grLog as any).id) }
                        : approved
                            ? { type: 'PO_APPROVED_EVENT', id: String((approved as any).id) }
                            : { type: 'PO_ID', id: pid };

    const docs: Array<ProjectionDoc<P2PDocType>> = [];
    docs.push({
        docType: 'PURCHASE_ORDER',
        docId: pid,
        status: isClosed ? 'CLOSED' : 'OPEN',
        amount: contractAmount,
        currency: String(po.master.currency || 'CNY'),
        traceToken,
        evidence: { poId: pid, supplierId: String(po.master.supplierId || '') },
    });
    docs.push({
        docType: 'GOODS_RECEIPT',
        docId: grLog ? `GR-${String((grLog as any).id)}` : `GR-${pid}`,
        status: receivedValue > 0.0001 ? (postedGr > 0.0001 ? 'POSTED' : 'OPEN') : 'MISSING',
        amount: receivedValue,
        currency: String(po.master.currency || 'CNY'),
        traceToken,
        evidence: { poId: pid, grLogId: grLog ? String((grLog as any).id) : undefined },
    });
    docs.push({
        docType: 'AP_INVOICE',
        docId: invoice ? `IV-${String((invoice as any).id)}` : `IV-${pid}`,
        status: invoicedAmount > 0.0001 ? (matchStatusCode === 3 && postedMatch > 0.0001 ? 'POSTED' : 'OPEN') : 'MISSING',
        amount: invoicedAmount,
        currency: String(po.master.currency || 'CNY'),
        traceToken,
        evidence: { poId: pid, invoiceLogId: invoice ? String((invoice as any).id) : undefined },
    });
    docs.push({
        docType: 'AP_PAYMENT',
        docId: payment ? `PAY-${String((payment as any).id)}` : `PAY-${pid}`,
        status: paidAmount > 0.0001 ? (isClosed ? 'CLOSED' : postedPayment > 0.0001 ? 'POSTED' : 'OPEN') : 'MISSING',
        amount: postedPayment,
        currency: String(po.master.currency || 'CNY'),
        traceToken,
        evidence: { poId: pid, paymentEventId: payment ? String((payment as any).id) : undefined },
    });

    return {
        domainId: 'P2P',
        key: { type: 'PO_ID', id: pid },
        traceToken,
        anchor: {
            primary: primaryAnchor,
            related: {
                poApprovedEventId: approved ? String((approved as any).id) : undefined,
                grEventId: grLog ? String((grLog as any).id) : undefined,
                invoiceEventId: invoice ? String((invoice as any).id) : undefined,
                paymentEventId: payment ? String((payment as any).id) : undefined,
                snapshotId: snapId || undefined,
            },
        },
        docs,
        metrics: {
            contractAmount,
            receivedValue,
            receivedQty,
            invoicedAmount,
            paidAmount,
            postedAccrual,
            postedGr,
            postedMatch,
            postedPayment,
            balPoAccrualPending,
            balApGrni,
            balApTrade,
            diffAmount,
            matchStatusCode,
        },
        issues,
        isClosed,
    };
}


