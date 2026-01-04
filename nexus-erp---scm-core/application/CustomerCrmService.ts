import { customerRepo } from '../infrastructure/CustomerRepo';
import { salesRepo } from '../infrastructure/SalesRepo';
import { financeRepo } from '../infrastructure/FinanceRepo';
import { causalEngine } from '../core/CausalEngine';

export interface CustomerActivityItem {
  id: string;
  at: string;
  eventType: string;
  subjectId: string;
  traceToken: string;
  summary: string;
  payload: any;
}

export interface Customer360 {
  customerId: string;
  name: string;
  tier: string;
  status: string;
  parentCustomerId: string | null;
  childCustomerIds: string[];
  creditLimit: number;
  openAr: number;
  utilizationPct: number;
  orderCount: number;
  shippedCount: number;
  totalOrderedAmount: number;
  lastActivityAt: string;
  openTickets: any[];
  activity: CustomerActivityItem[];
}

function safeIso(d: any): string {
  try {
    return new Date(d).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

export class CustomerCrmService {
  async getCustomer360(customerId: string): Promise<Customer360 | null> {
    const id = String(customerId || '').trim();
    if (!id) return null;
    const c = await customerRepo.findById(id);
    if (!c) return null;

    const allCustomers = await customerRepo.findAll();
    const childCustomerIds = allCustomers.filter(x => x.master.parentCustomerId === id).map(x => x.id);

    const orders = (await salesRepo.findAll()).filter(o => o.master.customerId === id);
    const orderIds = new Set(orders.map(o => o.id));

    const orderCount = orders.length;
    const shippedCount = orders.filter(o => o.master.status === 'SHIPPED' || o.master.status === 'COMPLETED').length;
    const totalOrderedAmount = orders.reduce((s, o) => s + (Number(o.master.totalAmount) || 0), 0);

    const history = causalEngine.getFullHistory();
    const activityRaw = history
      .filter(h => orderIds.has(String(h.subjectId || '')) || (h.domainId === 'CRM' && h.subjectId === id))
      .slice(-200)
      .reverse();

    const activity: CustomerActivityItem[] = activityRaw.map(h => ({
      id: String(h.id),
      at: safeIso(h.occurredOn),
      eventType: String(h.eventType),
      subjectId: String(h.subjectId),
      traceToken: String(h.traceToken),
      summary: `${h.domainId} • ${h.eventType}`,
      payload: h.decisionOutput,
    }));

    const fin = await financeRepo.getFiscalPeriod('FY2024-LIVE');
    const openTickets = fin.tickets.filter((t: any) => {
      if (!t || t.status === 'VOID') return false;
      const desc = String(t.description || '');
      // correlate by order IDs or customer ID string presence
      if (desc.includes(id)) return true;
      return [...orderIds].some(oid => desc.includes(oid));
    });

    const lastActivityAt =
      activity.length > 0 ? activity[0].at : safeIso(c.master.updatedAt);

    const utilizationPct =
      c.biz.creditLimit > 0 ? Math.min(999, Math.round((c.state.openAr / c.biz.creditLimit) * 1000) / 10) : 0;

    return {
      customerId: id,
      name: c.master.name,
      tier: c.biz.tier,
      status: c.master.status,
      parentCustomerId: c.master.parentCustomerId,
      childCustomerIds,
      creditLimit: c.biz.creditLimit,
      openAr: c.state.openAr,
      utilizationPct,
      orderCount,
      shippedCount,
      totalOrderedAmount,
      lastActivityAt,
      openTickets,
      activity,
    };
  }
}

export const customerCrmService = new CustomerCrmService();


