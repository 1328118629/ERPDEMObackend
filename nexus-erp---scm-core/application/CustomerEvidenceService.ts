import { financeRepo } from '../infrastructure/FinanceRepo';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { salesRepo } from '../infrastructure/SalesRepo';
import { customerRepo } from '../infrastructure/CustomerRepo';
import { causalEngine } from '../core/CausalEngine';

export interface EvidenceLedgerLine {
  id: string;
  date: string;
  account: string;
  direction: 'DR' | 'CR';
  amount: number;
  description: string;
  triggerEventId: string;
  traceToken: string;
}

export interface EvidenceWmsMove {
  skuId: string;
  type: string;
  referenceId: string;
  quantity: number;
  totalValueChange: number;
  occurredAt: string;
  uom?: string;
  currency?: string;
  reason?: string;
}

export interface EvidenceEvent {
  id: string;
  eventType: string;
  domainId: string;
  traceToken: string;
  subjectId: string;
  occurredOn: string;
  payload: any;
}

export interface EvidenceOrder {
  orderId: string;
  customerId: string;
  customerName: string;
  status: string;
  totalAmount: number;
  currency: string;
  createdAt: string;
  items: { skuId: string; qty: number; unitPrice: number }[];
}

export interface CaseEvidenceBundle {
  customerId: string;
  ticketId: string;
  triggerLogId: string;
  traceToken: string;
  linkedOrderIds: string[];
  orders: EvidenceOrder[];
  events: EvidenceEvent[];
  wms: EvidenceWmsMove[];
  ledger: EvidenceLedgerLine[];
}

function toIso(d: any): string {
  try {
    return new Date(d).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

export class CustomerEvidenceService {
  async buildEvidence(params: { customerId: string; ticketId: string; triggerLogId: string; traceToken: string }): Promise<CaseEvidenceBundle> {
    const customerId = String(params.customerId || '').trim();
    const ticketId = String(params.ticketId || '').trim();
    const triggerLogId = String(params.triggerLogId || '').trim();
    const traceToken = String(params.traceToken || '').trim();
    if (!customerId) throw new Error('customerId is required.');
    if (!ticketId) throw new Error('ticketId is required.');
    if (!triggerLogId) throw new Error('triggerLogId is required.');
    if (!traceToken) throw new Error('traceToken is required.');

    const customer = await customerRepo.findById(customerId);
    if (!customer) throw new Error('Customer not found.');

    // Include child accounts when investigating a parent account case.
    const allCustomers = await customerRepo.findAll();
    const childIds = allCustomers.filter(c => c.master.parentCustomerId === customerId).map(c => c.id);
    const scopeCustomerIds = [customerId, ...childIds];

    const allOrders = await salesRepo.findAll();
    const ordersAgg = allOrders.filter(o => scopeCustomerIds.includes(o.master.customerId));
    const linkedOrderIds = ordersAgg.map(o => o.id);
    const orders: EvidenceOrder[] = ordersAgg.map(o => ({
      orderId: o.id,
      customerId: o.master.customerId,
      customerName: o.master.customerName,
      status: o.master.status,
      totalAmount: Number(o.master.totalAmount) || 0,
      currency: String(o.master.currency || 'CNY'),
      createdAt: toIso(o.master.createdAt),
      items: o.items.map(it => ({ skuId: it.skuId, qty: it.quantity, unitPrice: it.unitPrice })),
    }));

    const history = causalEngine.getFullHistory();

    const directlyMatched = history.filter(h => {
      const subjectId = String(h.subjectId || '').trim();
      const out: any = h.decisionOutput || {};
      const outOrderId = String(out.orderId || out.soId || out.salesOrderId || '').trim();
      const outCustomerId = String(out.customerId || '').trim();

      if (subjectId && linkedOrderIds.includes(subjectId)) return true;
      if (outOrderId && linkedOrderIds.includes(outOrderId)) return true;
      if (outCustomerId && scopeCustomerIds.includes(outCustomerId)) return true;
      return false;
    });

    // Expand by trace token once we have any matched anchors: this is what truly links departments.
    const traceTokens = Array.from(
      new Set(
        directlyMatched
          .map(h => String(h.traceToken || '').trim())
          .filter(Boolean),
      ),
    );

    const events: EvidenceEvent[] = history
      .filter(h => {
        const tt = String(h.traceToken || '').trim();
        if (tt && traceTokens.includes(tt)) return true;

        // Fallback for older pulses that might not have traceToken: link by order/customer anchors.
        const subjectId = String(h.subjectId || '').trim();
        const out: any = h.decisionOutput || {};
        const outOrderId = String(out.orderId || out.soId || out.salesOrderId || '').trim();
        const outCustomerId = String(out.customerId || '').trim();
        if (subjectId && linkedOrderIds.includes(subjectId)) return true;
        if (outOrderId && linkedOrderIds.includes(outOrderId)) return true;
        if (outCustomerId && scopeCustomerIds.includes(outCustomerId)) return true;
        return false;
      })
      .slice(-350)
      .map(h => ({
        id: String(h.id),
        eventType: String(h.eventType),
        domainId: String(h.domainId),
        traceToken: String(h.traceToken),
        subjectId: String(h.subjectId),
        occurredOn: toIso(h.occurredOn),
        payload: h.decisionOutput,
      }))
      .reverse();

    const invAggs = await inventoryRepo.findAll();
    const wms: EvidenceWmsMove[] = invAggs
      .flatMap(a => a.movements.map(m => ({ skuId: a.id, move: m, inv: a })))
      .filter(x => {
        const ref = String(x.move.referenceId || '').trim();
        const reason = String((x.move as any).reason || '').trim();
        if (ref && linkedOrderIds.includes(ref)) return true;
        if (reason && linkedOrderIds.some(oid => reason.includes(oid))) return true;
        return false;
      })
      .map(x => ({
        skuId: x.skuId,
        type: String(x.move.type),
        referenceId: String(x.move.referenceId),
        quantity: Number(x.move.quantity) || 0,
        totalValueChange: Number(x.move.totalValueChange) || 0,
        occurredAt: toIso(x.move.timestamp || new Date()),
        uom: (x.move as any).uom || x.inv.master.uom,
        currency: (x.move as any).currency || 'CNY',
        reason: (x.move as any).reason,
      }));

    const fin = await financeRepo.getFiscalPeriod('FY2024-LIVE');
    const snapshotSourceById = new Map<string, string>();
    fin.snapshots.forEach(s => snapshotSourceById.set(s.id, s.sourceId));

    const ledger: EvidenceLedgerLine[] = fin.ledger
      .filter(e => {
        const sourceId = snapshotSourceById.get(e.contextSnapshotId);
        if (sourceId && linkedOrderIds.includes(sourceId)) return true;
        if (e.traceToken && traceTokens.includes(String(e.traceToken))) return true;
        if (e.triggerEventId && events.some(ev => ev.id === String(e.triggerEventId))) return true;
        return false;
      })
      .slice(0, 300)
      .map(e => ({
        id: e.id,
        date: toIso(e.date),
        account: e.account,
        direction: e.direction,
        amount: Number(e.amount) || 0,
        description: e.description,
        triggerEventId: e.triggerEventId,
        traceToken: e.traceToken,
      }));

    return {
      customerId,
      ticketId,
      triggerLogId,
      traceToken,
      linkedOrderIds,
      orders,
      events,
      wms,
      ledger,
    };
  }
}

export const customerEvidenceService = new CustomerEvidenceService();


