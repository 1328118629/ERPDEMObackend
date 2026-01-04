import { customerRepo } from '../infrastructure/CustomerRepo';
import { salesRepo } from '../infrastructure/SalesRepo';
import { financeRepo } from '../infrastructure/FinanceRepo';

export interface AccountGroupRollup {
  rootCustomerId: string;
  rootName: string;
  memberCustomerIds: string[];
  memberCount: number;
  creditLimitTotal: number;
  openArTotal: number;
  utilizationPct: number;
  orderCount: number;
  shippedCount: number;
  totalOrderedAmount: number;
  openTicketCount: number;
}

function unique<T>(xs: T[]): T[] {
  return Array.from(new Set(xs));
}

export class CustomerRollupService {
  async listAccountGroups(): Promise<AccountGroupRollup[]> {
    const [customers, orders, fin] = await Promise.all([
      customerRepo.findAll(),
      salesRepo.findAll(),
      financeRepo.getFiscalPeriod('FY2024-LIVE'),
    ]);

    const byId = new Map(customers.map(c => [c.id, c]));
    const roots = customers.filter(c => !c.master.parentCustomerId);

    const childrenByParentId = new Map<string, string[]>();
    for (const c of customers) {
      const p = c.master.parentCustomerId;
      if (!p) continue;
      childrenByParentId.set(p, [...(childrenByParentId.get(p) || []), c.id]);
    }

    const groupForRoot = (rootId: string): AccountGroupRollup => {
      const root = byId.get(rootId)!;
      const children = childrenByParentId.get(rootId) || [];
      const memberCustomerIds = unique([rootId, ...children]);

      const creditLimitTotal = memberCustomerIds.reduce((s, id) => s + (byId.get(id)?.biz.creditLimit || 0), 0);
      const openArTotal = memberCustomerIds.reduce((s, id) => s + (byId.get(id)?.state.openAr || 0), 0);
      const utilizationPct = creditLimitTotal > 0 ? Math.round((openArTotal / creditLimitTotal) * 1000) / 10 : 0;

      const groupOrders = orders.filter(o => memberCustomerIds.includes(o.master.customerId));
      const orderCount = groupOrders.length;
      const shippedCount = groupOrders.filter(o => o.master.status === 'SHIPPED' || o.master.status === 'COMPLETED').length;
      const totalOrderedAmount = groupOrders.reduce((s, o) => s + (Number(o.master.totalAmount) || 0), 0);
      const orderIds = groupOrders.map(o => o.id);

      const openTicketCount = fin.tickets.filter((t: any) => {
        if (!t || t.status === 'VOID') return false;
        if (t.status === 'RESOLVED') return false;
        const desc = String(t.description || '');
        if (memberCustomerIds.some(cid => desc.includes(cid))) return true;
        return orderIds.some(oid => desc.includes(oid));
      }).length;

      return {
        rootCustomerId: rootId,
        rootName: root.master.name,
        memberCustomerIds,
        memberCount: memberCustomerIds.length,
        creditLimitTotal,
        openArTotal,
        utilizationPct,
        orderCount,
        shippedCount,
        totalOrderedAmount,
        openTicketCount,
      };
    };

    const groups = roots.map(r => groupForRoot(r.id));
    return groups.sort((a, b) => b.totalOrderedAmount - a.totalOrderedAmount);
  }
}

export const customerRollupService = new CustomerRollupService();





























