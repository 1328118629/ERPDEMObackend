import { z } from 'zod';
import { customerRepo } from '../infrastructure/CustomerRepo';
import { financeRepo } from '../infrastructure/FinanceRepo';
import { buildO2CProjection } from './projections/o2cProjection';
import { productionRepo } from '../infrastructure/ProductionRepo';
import { buildWipProjection } from './projections/wipProjection';

export type BizFinanceCommissionPolicy = {
  version: string;
  rateByTier: Record<'VIP' | 'STANDARD' | 'RISK', number>;
};

const DEFAULT_COMMISSION_POLICY: BizFinanceCommissionPolicy = {
  version: 'COMM-1.0.0',
  rateByTier: { VIP: 0.02, STANDARD: 0.01, RISK: 0.005 },
};

export type BizFinanceOrderResult = {
  orderId: string;
  traceToken: string;
  customerId: string;
  customerName: string;
  customerTier: 'VIP' | 'STANDARD' | 'RISK';
  creditLimit: number;
  openArCustomer: number;

  evidence: {
    hasShipment: boolean;
    hasPayment: boolean;
    outboundMoves: number;
    outboundLotsUsed: number;
    postedRevenue: number;
    postedCogs: number;
    postedPayment: number;
    arBalance: number;
  };

  profitability: {
    revenue: number;
    cogs: number;
    grossMargin: number;
    grossMarginPct: number;
  };

  commission: {
    policy: BizFinanceCommissionPolicy;
    commissionRate: number;
    commissionBaseCash: number;
    commissionDue: number;
  };

  risk: {
    score01: number;
    drivers: string[];
    openTicketCount: number;
    creditUtilizationPct: number;
    overdueDays: number;
  };

  costContext: {
    wmsOutboundCost: number;
    wipTotalCost: number;
    wipMoIds: string[];
  };
};

export class BusinessFinanceService {
  private commissionPolicy: BizFinanceCommissionPolicy = { ...DEFAULT_COMMISSION_POLICY };

  async getCommissionPolicy(): Promise<BizFinanceCommissionPolicy> {
    return this.commissionPolicy;
  }

  async computeOrder(input: unknown): Promise<BizFinanceOrderResult> {
    const schema = z.object({
      orderId: z.string().min(1),
    });
    const params = schema.parse(input);

    const orderId = String(params.orderId || '').trim();
    const projection = await buildO2CProjection(orderId);
    if (!projection) throw new Error(`O2C projection not found for orderId=${orderId}`);

    const finAgg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
    const customerId = String((projection as any).key?.id ? (projection as any).anchor?.related?.customerId : '') || '';

    // Source of truth for customer id/name is the Sales aggregate; projection already has orderId only.
    // Best-effort: derive customer via Sales aggregate embedded in reconciliation UI; here we lookup via SalesRepo would be circular.
    // We instead infer from CustomerRepo by scanning credits for trace token evidence.
    // If that fails, keep customerId empty but still return profitability numbers.
    const customerCandidates = await customerRepo.findAll();
    const customer = customerCandidates.find((c) => c.master.name === (projection as any).customerName) || null;

    const customerName = String((customer as any)?.master?.name || 'UNKNOWN');
    const customerIdResolved = String((customer as any)?.id || customerId || 'UNKNOWN');
    const tier = (String((customer as any)?.biz?.tier || 'STANDARD') as any) as 'VIP' | 'STANDARD' | 'RISK';
    const creditLimit = Number((customer as any)?.biz?.creditLimit || 0);
    const openArCustomer = Number((customer as any)?.state?.openAr || 0);
    const overdueDays = Math.max(0, Math.floor(Number((customer as any)?.state?.overdueDays || 0)));

    const postedRevenue = Number(projection.metrics.postedRevenue || 0);
    const postedCogs = Number(projection.metrics.postedCogs || 0);
    const postedPayment = Number(projection.metrics.postedPayment || 0);
    const arBalance = Number(projection.metrics.arBalance || 0);
    const wmsOutboundCost = Number(projection.metrics.wmsOutboundCost || 0);

    const revenue = postedRevenue > 0.0001 ? postedRevenue : Number(projection.metrics.totalAmount || 0);
    const cogs = wmsOutboundCost > 0.0001 ? wmsOutboundCost : postedCogs;
    const grossMargin = revenue - cogs;
    const grossMarginPct = revenue > 0.0001 ? Math.round((grossMargin / revenue) * 10000) / 10000 : 0;

    const commissionRate = Number(this.commissionPolicy.rateByTier[tier] || 0);
    const commissionBaseCash = Math.max(0, postedPayment);
    const commissionDue = Math.round(commissionBaseCash * commissionRate * 100) / 100;

    // Risk drivers: credit utilization, tier risk, overdue, and governance tickets.
    const creditUtilizationPct = creditLimit > 0 ? Math.round((openArCustomer / creditLimit) * 1000) / 10 : 0;
    const openTicketCount = finAgg.tickets.filter((t: any) => t.status === 'OPEN' && String(t.sourceTraceToken || '') === String(projection.traceToken || '')).length;

    const drivers: string[] = [];
    let score = 0;
    if (tier === 'RISK') {
      drivers.push('tier=RISK');
      score += 0.25;
    }
    if (creditUtilizationPct >= 80) {
      drivers.push(`creditUtilization>=80% (${creditUtilizationPct}%)`);
      score += 0.35;
    } else if (creditUtilizationPct >= 50) {
      drivers.push(`creditUtilization>=50% (${creditUtilizationPct}%)`);
      score += 0.2;
    }
    if (overdueDays > 0) {
      drivers.push(`overdueDays=${overdueDays}`);
      score += Math.min(0.25, overdueDays / 120);
    }
    if (openTicketCount > 0) {
      drivers.push(`openTickets=${openTicketCount}`);
      score += Math.min(0.25, openTicketCount * 0.08);
    }
    score = Math.max(0, Math.min(1, Math.round(score * 1000) / 1000));

    // Cost context: include WIP total cost for MOs linked to this order (styleNo === orderId).
    const mos = await productionRepo.findAll();
    const linkedMos = mos.filter((m: any) => String(m.master?.styleNo || '').trim() === orderId);
    const wipMoIds = linkedMos.map((m: any) => String(m.id));

    let wipTotalCost = 0;
    for (const moId of wipMoIds.slice(0, 8)) {
      // eslint-disable-next-line no-await-in-loop
      const w = await buildWipProjection(moId);
      if (w) {
        const wipBalance = Number(w.metrics.wipDebits || 0) - Number(w.metrics.wipCredits || 0);
        wipTotalCost += Math.max(0, wipBalance);
      }
    }
    wipTotalCost = Math.round(wipTotalCost * 100) / 100;

    return {
      orderId,
      traceToken: String(projection.traceToken || ''),
      customerId: customerIdResolved,
      customerName,
      customerTier: tier,
      creditLimit,
      openArCustomer,
      evidence: {
        hasShipment: Boolean((projection as any).isClosed ? true : (projection as any).anchor?.related?.shipLogId),
        hasPayment: Boolean((projection as any).anchor?.related?.paymentLogId),
        outboundMoves: Number(projection.metrics.outboundMoves || 0),
        outboundLotsUsed: Number(projection.metrics.outboundLotsUsed || 0),
        postedRevenue,
        postedCogs,
        postedPayment,
        arBalance,
      },
      profitability: { revenue, cogs, grossMargin, grossMarginPct },
      commission: {
        policy: this.commissionPolicy,
        commissionRate,
        commissionBaseCash,
        commissionDue,
      },
      risk: {
        score01: score,
        drivers,
        openTicketCount,
        creditUtilizationPct,
        overdueDays,
      },
      costContext: {
        wmsOutboundCost,
        wipTotalCost,
        wipMoIds,
      },
    };
  }
}

export const businessFinanceService = new BusinessFinanceService();


