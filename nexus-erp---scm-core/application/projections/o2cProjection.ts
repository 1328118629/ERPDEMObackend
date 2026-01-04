import { causalEngine } from '../../core/CausalEngine';
import { financeRepo } from '../../infrastructure/FinanceRepo';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';
import { salesRepo } from '../../infrastructure/SalesRepo';
import type { ProjectionDoc, ProjectionResult } from './types';

export type O2CDocType = 'SALES_ORDER' | 'DELIVERY_GOODS_ISSUE' | 'AR_INVOICE' | 'CASH_RECEIPT';
export type O2CAnchorType = 'FIN_CONTEXT_SNAPSHOT' | 'SHIPMENT_LOG' | 'ORDER_ID';

export type O2CMetrics = {
    totalAmount: number;
    wmsOutboundCost: number;
    outboundMoves: number;
    outboundLotsUsed: number;
    postedRevenue: number;
    postedCogs: number;
    postedPayment: number;
    arBalance: number;
    cogsDelta: number;
};

export type O2CProjection = ProjectionResult<'O2C', 'ORDER_ID', O2CDocType, O2CAnchorType, O2CMetrics>;

function lastLogByTypeForOrder(history: any[], orderId: string, eventType: string): any | null {
    for (let i = history.length - 1; i >= 0; i--) {
        const h: any = history[i];
        if (String(h.eventType) !== eventType) continue;
        if (String(h.subjectId) === orderId) return h;
        const oid = String(h.decisionOutput?.orderId || '').trim();
        if (oid && oid === orderId) return h;
    }
    return null;
}

function sumLedger(finAgg: any, snapshotSourceById: Map<string, string>, orderId: string, ruleVersionId: string, account: string, direction: 'DR' | 'CR'): number {
    if (!ruleVersionId) return 0;
    return finAgg.ledger
        .filter((e: any) => e.direction === direction)
        .filter((e: any) => e.ruleVersionId === ruleVersionId)
        .filter((e: any) => snapshotSourceById.get(e.contextSnapshotId) === orderId)
        .filter((e: any) => e.account === account)
        .reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
}

function firstSnapshotIdForOrder(finAgg: any, orderId: string): string {
    for (const s of finAgg.snapshots || []) {
        if (String((s as any).sourceId || '') === orderId) return String((s as any).id || '');
    }
    return '';
}

export async function buildO2CProjection(orderId: string): Promise<O2CProjection | null> {
    const oid = String(orderId || '').trim();
    if (!oid) return null;

    const [order, finAgg] = await Promise.all([salesRepo.findById(oid), financeRepo.getFiscalPeriod('FY2024-LIVE')]);
    if (!order) return null;

    const history = causalEngine.getFullHistory();
    const invAggs = await inventoryRepo.findAll();

    const traceTokenDefault = `TRC-SALES-${oid}`;
    const ship = lastLogByTypeForOrder(history, oid, 'ShipmentDelivered@v1');
    const pay = lastLogByTypeForOrder(history, oid, 'OrderPaymentReceived@v1');
    const traceToken = String(ship?.traceToken || pay?.traceToken || traceTokenDefault);

    const snapshotSourceById = new Map<string, string>(finAgg.snapshots.map((s: any) => [String(s.id), String(s.sourceId)]));
    const ruleByCode = new Map<string, string>(finAgg.rules.map((r: any) => [String(r.master.code), String(r.master.id)]));
    const ruleIdRevenue = ruleByCode.get('O2C_REVENUE') || '';
    const ruleIdFulfill = ruleByCode.get('O2C_FULFILL') || '';
    const ruleIdPayment = ruleByCode.get('O2C_PAYMENT') || '';

    const outbound = invAggs.flatMap(a => a.movements).filter(m => m.type === 'OUTBOUND_SO' && m.referenceId === oid);
    const wmsOutboundCost = outbound.reduce((s, m) => s + Math.abs(Number(m.totalValueChange) || 0), 0);
    const outboundMoves = outbound.length;
    const outboundLotsUsed = outbound.filter(m => Boolean(String((m as any).lotId || '').trim())).length;

    const postedCogs = sumLedger(finAgg, snapshotSourceById, oid, ruleIdFulfill, 'COST_OF_GOODS_SOLD', 'DR');
    const postedRevenue = sumLedger(finAgg, snapshotSourceById, oid, ruleIdRevenue, 'SALES_REVENUE', 'CR');
    const postedPayment = sumLedger(finAgg, snapshotSourceById, oid, ruleIdPayment, 'CASH_AT_BANK', 'DR');

    const arDr = sumLedger(finAgg, snapshotSourceById, oid, ruleIdRevenue, 'ACCOUNTS_RECEIVABLE', 'DR');
    const arCr = sumLedger(finAgg, snapshotSourceById, oid, ruleIdPayment, 'ACCOUNTS_RECEIVABLE', 'CR');
    const arBalance = Number(arDr) - Number(arCr);

    const totalAmount = Number(order.master.totalAmount) || 0;
    const currency = String(order.master.currency || 'CNY');
    const cogsDelta = Number(wmsOutboundCost) - Number(postedCogs);

    const snapshotId = firstSnapshotIdForOrder(finAgg, oid);
    const shipLogId = ship ? String((ship as any).id) : '';
    const paymentLogId = pay ? String((pay as any).id) : '';
    const shippedAtIso = ship ? new Date((ship as any).occurredOn).toISOString() : '';
    const paidAtIso = pay ? new Date((pay as any).occurredOn).toISOString() : '';

    const primaryAnchor: { type: O2CAnchorType; id: string } =
        snapshotId
            ? { type: 'FIN_CONTEXT_SNAPSHOT', id: snapshotId }
            : shipLogId
                ? { type: 'SHIPMENT_LOG', id: shipLogId }
                : { type: 'ORDER_ID', id: oid };

    const issues: string[] = [];
    const hasShipment = Boolean(ship);
    const hasPayment = Boolean(pay);
    if (!hasShipment) issues.push('MISSING_SHIPMENT');
    if (hasShipment && !(wmsOutboundCost > 0)) issues.push('MISSING_WMS_OUTBOUND');
    if (hasShipment && outboundMoves > 0 && outboundLotsUsed === 0) issues.push('MISSING_LOT_EVIDENCE');
    if (hasShipment && !(postedCogs > 0)) issues.push('MISSING_COGS_POSTING');
    if (hasShipment && Math.abs(cogsDelta) > 1e-6) issues.push('COGS_MISMATCH');
    if (hasShipment && !(postedRevenue > 0)) issues.push('MISSING_REVENUE_POSTING');
    if (hasPayment && !(postedPayment > 0)) issues.push('MISSING_PAYMENT_POSTING');
    if (hasShipment && Math.abs(totalAmount - Number(postedRevenue)) > 0.01) issues.push('REVENUE_MISMATCH');
    if (hasShipment && Math.abs(arBalance) > 0.01 && hasPayment) issues.push('AR_NOT_CLEARED');

    const lotEvidenceOk = outboundMoves === 0 || outboundLotsUsed > 0;
    const isClosed =
        hasShipment &&
        hasPayment &&
        wmsOutboundCost > 0 &&
        postedCogs > 0 &&
        Math.abs(cogsDelta) < 1e-6 &&
        postedRevenue > 0 &&
        Math.abs(totalAmount - Number(postedRevenue)) < 0.01 &&
        postedPayment > 0 &&
        lotEvidenceOk &&
        Math.abs(arBalance) < 0.01;

    const docs: Array<ProjectionDoc<O2CDocType>> = [];
    docs.push({
        docType: 'SALES_ORDER',
        docId: oid,
        status: 'OPEN',
        amount: totalAmount,
        currency,
        traceToken,
        evidence: { orderId: oid },
    });

    const deliveryReady = hasShipment && wmsOutboundCost > 0 && lotEvidenceOk;
    docs.push({
        docType: 'DELIVERY_GOODS_ISSUE',
        docId: ship ? `DN-${String((ship as any).id)}` : `DN-${oid}`,
        status: ship ? (deliveryReady ? 'POSTED' : 'OPEN') : 'MISSING',
        amount: wmsOutboundCost,
        currency,
        traceToken,
        evidence: { orderId: oid, shipLogId: shipLogId || undefined },
    });

    const invOk = postedRevenue > 0 && Math.abs(postedRevenue - totalAmount) < 0.01;
    docs.push({
        docType: 'AR_INVOICE',
        docId: snapshotId ? `ARIV-${snapshotId}` : `ARIV-${oid}`,
        status: postedRevenue > 0 ? (invOk ? 'POSTED' : 'OPEN') : 'MISSING',
        amount: postedRevenue,
        currency,
        traceToken,
        evidence: { orderId: oid, snapshotId: snapshotId || undefined },
    });

    const receiptClears = postedPayment > 0 && Math.abs(arBalance) < 0.01;
    docs.push({
        docType: 'CASH_RECEIPT',
        docId: pay ? `RCPT-${String((pay as any).id)}` : `RCPT-${oid}`,
        status: pay || postedPayment > 0 ? (receiptClears ? 'CLOSED' : 'POSTED') : 'MISSING',
        amount: postedPayment,
        currency,
        traceToken,
        evidence: { orderId: oid, paymentLogId: paymentLogId || undefined },
    });

    return {
        domainId: 'O2C',
        key: { type: 'ORDER_ID', id: oid },
        traceToken,
        anchor: {
            primary: primaryAnchor,
            related: {
                shipLogId: shipLogId || undefined,
                paymentLogId: paymentLogId || undefined,
                snapshotId: snapshotId || undefined,
                shippedAtIso: shippedAtIso || undefined,
                paidAtIso: paidAtIso || undefined,
            },
        },
        docs,
        metrics: {
            totalAmount,
            wmsOutboundCost,
            outboundMoves,
            outboundLotsUsed,
            postedRevenue,
            postedCogs,
            postedPayment,
            arBalance,
            cogsDelta,
        },
        issues,
        isClosed,
    };
}


