
import { causalEngine } from '../core/CausalEngine';
import { procurementRepo } from '../infrastructure/ProcurementRepo';
import { financeRepo } from '../infrastructure/FinanceRepo';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { salesRepo } from '../infrastructure/SalesRepo';
import { P2PMatchStatus } from '../domains/finance/domain';
import { buildO2CProjection } from './projections/o2cProjection';
import type { O2CProjection } from './projections/o2cProjection';

export interface P2PReconRow {
    poId: string;
    supplierName: string;
    contractAmount: number;
    receivedValue: number;
    invoicedAmount: number;
    paidAmount: number;
    matchStatus: P2PMatchStatus;
    diffQuantity: number;
    diffAmount: number;
    isPayable: boolean;
    traceToken: string;
}

export interface O2CReconRow {
    orderId: string;
    customerId: string;
    customerName: string;
    orderStatus: string;
    totalAmount: number;
    currency: string;
    traceToken: string;

    hasShipment: boolean;
    shipLogId: string | null;
    shippedAtIso: string | null;
    hasPayment: boolean;
    paymentLogId: string | null;
    paidAtIso: string | null;

    outboundMoves: number;
    outboundLotsUsed: number;

    wmsOutboundCost: number;
    postedCogs: number;
    cogsDelta: number;

    postedRevenue: number;
    postedPayment: number;
    arBalance: number;

    isClosed: boolean;
    issues: string[];
}

export type O2CDocumentType = 'SALES_ORDER' | 'DELIVERY_GOODS_ISSUE' | 'AR_INVOICE' | 'CASH_RECEIPT';

export interface O2CDocumentNode {
    docType: O2CDocumentType;
    docId: string;
    status: 'MISSING' | 'OPEN' | 'POSTED' | 'CLOSED';
    amount: number;
    currency: string;
    traceToken: string;
    evidence: {
        orderId: string;
        shipLogId?: string;
        paymentLogId?: string;
        snapshotId?: string;
        triggerEventId?: string;
    };
}

export type O2CAuditAnchorType = 'FIN_CONTEXT_SNAPSHOT' | 'SHIPMENT_LOG' | 'ORDER_ID';

export interface O2CAuditAnchor {
    orderId: string;
    traceToken: string;
    primary: { type: O2CAuditAnchorType; id: string };
    related: { shipLogId?: string; paymentLogId?: string; snapshotId?: string };
}

export class FinanceCausalService {
    
    async getP2PReconciliation(): Promise<P2PReconRow[]> {
        const pos = await procurementRepo.findAll();
        const history = causalEngine.getFullHistory();
        const financeAgg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
        const inventoryAggs = await inventoryRepo.findAll();

        return pos.map(po => {
            const traceToken = `TRC-PO-${po.id}`;
            
            // 1) Physical receipt (GR)
            // Primary source: Inventory movements (referenceId === po.id). This fixes inbound alignment.
            const grMovements = inventoryAggs
                .flatMap(a => a.movements)
                .filter(m => m.type === 'INBOUND_PO' && m.referenceId === po.id);
            const rollbackMovements = inventoryAggs
                .flatMap(a => a.movements)
                .filter(m =>
                    m.type === 'ADJUSTMENT' &&
                    m.referenceId === po.id &&
                    typeof (m as any).remark === 'string' &&
                    String((m as any).remark).includes('ROLLBACK_OF:')
                );
            const receivedValueFromMovements = grMovements.reduce((sum, m) => sum + (m.totalValueChange || 0), 0)
                + rollbackMovements.reduce((sum, m) => sum + (m.totalValueChange || 0), 0);
            const receivedQtyFromMovements = grMovements.reduce((sum, m) => sum + (m.quantity || 0), 0)
                + rollbackMovements.reduce((sum, m) => sum + (m.quantity || 0), 0);
            const hasMovement = grMovements.length > 0 || rollbackMovements.length > 0;

            // Fallback source: causal pulses (historical runs before we added referenceId alignment).
            const grLogs = history.filter(l =>
                l.eventType === 'PhysicalStockAdjusted@v1' &&
                (l.traceToken === traceToken || l.decisionOutput?.referenceId === po.id)
            );
            const receivedValueFromLogs = grLogs.reduce((sum, l) => sum + (Number(l.decisionOutput?.currentValue) || 0), 0);
            const receivedQtyFromLogs = grLogs.reduce((sum, l) => sum + (Number(l.decisionOutput?.qtyChange) || 0), 0);

            const receivedValue = hasMovement ? receivedValueFromMovements : receivedValueFromLogs;
            const receivedQty = hasMovement ? receivedQtyFromMovements : receivedQtyFromLogs;

            // 2) Invoice (IV)
            const invoices = financeAgg.invoices.filter(iv => iv.poId === po.id);
            const invoicedAmount = invoices.reduce((s, x) => s + (Number(x.amount) || 0), 0);
            const paidAmount = invoices.reduce((s, x) => s + (Number((x as any).paidAmount) || 0), 0);

            // 3) Reconciliation status machine
            const orderedQty = po.lines.reduce((s, l) => s + l.orderedQty, 0);
            const status = this.arbitrate(po.master.totalAmount, orderedQty, receivedQty, receivedValue, invoicedAmount);
            const payableOutstanding = Math.max(0, invoicedAmount - paidAmount);

            return {
                poId: po.id,
                supplierName: po.master.supplierName,
                contractAmount: po.master.totalAmount,
                receivedValue,
                invoicedAmount,
                paidAmount,
                diffQuantity: receivedQty - orderedQty,
                diffAmount: invoicedAmount - po.master.totalAmount,
                matchStatus: status,
                isPayable: status === 'MATCHED' && payableOutstanding > 0.0001,
                traceToken
            };
        });
    }

    async getO2CReconciliation(): Promise<O2CReconRow[]> {
        const orders = await salesRepo.findAll();
        const rows: O2CReconRow[] = [];
        for (const o of orders) {
            // eslint-disable-next-line no-await-in-loop
            const p = (await buildO2CProjection(o.id)) as O2CProjection | null;
            if (!p) continue;
            rows.push({
                orderId: o.id,
                customerId: o.master.customerId,
                customerName: o.master.customerName,
                orderStatus: String(o.master.status),
                totalAmount: p.metrics.totalAmount,
                currency: String(o.master.currency || 'CNY'),
                traceToken: p.traceToken,

                hasShipment: Boolean(p.anchor.related.shipLogId),
                shipLogId: p.anchor.related.shipLogId || null,
                shippedAtIso: p.anchor.related.shippedAtIso || null,
                hasPayment: Boolean(p.anchor.related.paymentLogId),
                paymentLogId: p.anchor.related.paymentLogId || null,
                paidAtIso: p.anchor.related.paidAtIso || null,

                outboundMoves: p.metrics.outboundMoves,
                outboundLotsUsed: p.metrics.outboundLotsUsed,

                wmsOutboundCost: p.metrics.wmsOutboundCost,
                postedCogs: p.metrics.postedCogs,
                cogsDelta: p.metrics.cogsDelta,
                postedRevenue: p.metrics.postedRevenue,
                postedPayment: p.metrics.postedPayment,
                arBalance: p.metrics.arBalance,

                isClosed: p.isClosed,
                issues: p.issues,
            });
        }
        return rows;
    }

    async getO2CDocumentView(orderId: string): Promise<O2CDocumentNode[]> {
        const p = await buildO2CProjection(orderId);
        if (!p) return [];
        return p.docs.map(d => ({
            docType: d.docType,
            docId: d.docId,
            status: d.status,
            amount: d.amount,
            currency: d.currency,
            traceToken: d.traceToken,
            evidence: { orderId: String((d.evidence as any)?.orderId || orderId) },
        }));
    }

    async getO2CAuditAnchor(orderId: string): Promise<O2CAuditAnchor | null> {
        const p = await buildO2CProjection(orderId);
        if (!p) return null;
        return {
            orderId: p.key.id,
            traceToken: p.traceToken,
            primary: p.anchor.primary as any,
            related: {
                shipLogId: p.anchor.related.shipLogId,
                paymentLogId: p.anchor.related.paymentLogId,
                snapshotId: p.anchor.related.snapshotId,
            },
        };
    }

    private arbitrate(poAmt: number, orderedQty: number, receivedQty: number, grAmt: number, ivAmt: number): P2PMatchStatus {
        // No receipt yet -> still waiting for GR.
        if (!grAmt || grAmt <= 0) return 'GR_PENDING';

        // Partial receipt is not a mismatch; it is simply incomplete.
        const qtyDiff = receivedQty - orderedQty;
        if (qtyDiff < -0.0001) return 'GR_PENDING';

        // Over-receipt (qty) is a hard block.
        if (qtyDiff > 0.0001) return 'OVER_RECEIPT';

        // No invoice yet -> waiting for IV.
        if (!ivAmt || ivAmt <= 0) return 'INV_PENDING';

        // Over-receipt by value tolerance (2%)
        if (grAmt > poAmt * 1.02) return 'OVER_RECEIPT';

        // Invoice vs GR mismatch (absolute 1 CNY tolerance)
        if (Math.abs(grAmt - ivAmt) > 1.0) return 'PRICE_MISMATCH';

        // Invoice vs PO match
        if (Math.abs(ivAmt - poAmt) < 0.01) return 'MATCHED';

        return 'BLOCKED';
    }
}

export const financeCausalService = new FinanceCausalService();
