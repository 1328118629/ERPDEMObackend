import { z } from 'zod';
import { financeRepo } from '../infrastructure/FinanceRepo';
import { FinanceAggregate, BudgetControlMode, BudgetLine, BudgetPlanAggregate } from '../domains/finance/domain';
import { financeService } from './FinanceService';

const setBudgetModeSchema = z.object({
  mode: z.enum(['SOFT', 'HARD']),
});

const upsertBudgetLineSchema = z.object({
  fiscalYear: z.string().trim().min(1).default('FY2024'),
  costCenterId: z.string().trim().min(1),
  ruleCode: z.string().trim().min(1),
  period: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}$/),
  capAmount: z.coerce.number().min(0),
  currency: z.string().trim().min(1).default('CNY'),
});

export type BudgetEvaluation = {
  status: 'OK' | 'BREACH';
  costCenterId: string;
  ruleCode: string;
  period: string;
  capAmount: number;
  usedAmount: number;
  remainingAmount: number;
  currency: string;
};

export class BudgetService {
  private readonly fiscalPeriodId = 'FY2024-LIVE';

  private getPeriodKey(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }

  private findActivePlan(agg: FinanceAggregate, fiscalYear: string): BudgetPlanAggregate | null {
    const fy = String(fiscalYear || '').trim();
    const plans = Array.isArray(agg.budgetPlans) ? agg.budgetPlans : [];
    return plans.find((p) => p.master.fiscalYear === fy && p.master.status === 'ACTIVE') || null;
  }

  async setBudgetControlMode(input: unknown): Promise<void> {
    const params = setBudgetModeSchema.parse(input);
    const agg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);
    agg.budgetControl.mode = params.mode as BudgetControlMode;
    await financeRepo.save(agg);
  }

  async getBudgetControlMode(): Promise<BudgetControlMode> {
    const agg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);
    return agg.budgetControl?.mode || 'SOFT';
  }

  async upsertBudgetLine(input: unknown): Promise<BudgetLine> {
    const params = upsertBudgetLineSchema.parse(input);
    const agg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);
    const plan = this.findActivePlan(agg, params.fiscalYear);
    if (!plan) {
      throw new Error(`No ACTIVE budget plan found for fiscalYear=${params.fiscalYear}`);
    }

    const existing = plan.biz.lines.find(
      (l) =>
        l.costCenterId === params.costCenterId &&
        l.ruleCode === params.ruleCode &&
        l.period === params.period &&
        l.currency === params.currency,
    );

    if (existing) {
      existing.capAmount = params.capAmount;
      agg.upsertBudgetPlan(plan);
      await financeRepo.save(agg);
      return existing;
    }

    const line = new BudgetLine(
      `BL-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      params.costCenterId,
      params.ruleCode,
      params.period,
      params.capAmount,
      params.currency,
    );
    plan.biz.lines.unshift(line);
    agg.upsertBudgetPlan(plan);
    await financeRepo.save(agg);
    return line;
  }

  async evaluate(params: {
    fiscalYear: string;
    costCenterId: string;
    ruleCode: string;
    when: Date;
    amount: number;
  }): Promise<BudgetEvaluation> {
    const when = params.when instanceof Date ? params.when : new Date();
    const period = this.getPeriodKey(when);

    const agg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);
    const plan = this.findActivePlan(agg, params.fiscalYear);
    if (!plan) {
      return {
        status: 'OK',
        costCenterId: params.costCenterId,
        ruleCode: params.ruleCode,
        period,
        capAmount: Infinity,
        usedAmount: 0,
        remainingAmount: Infinity,
        currency: 'CNY',
      };
    }

    const line =
      plan.biz.lines.find((l) => l.costCenterId === params.costCenterId && l.ruleCode === params.ruleCode && l.period === period) ||
      null;
    if (!line) {
      return {
        status: 'OK',
        costCenterId: params.costCenterId,
        ruleCode: params.ruleCode,
        period,
        capAmount: Infinity,
        usedAmount: 0,
        remainingAmount: Infinity,
        currency: 'CNY',
      };
    }

    const usedAmount = await this.sumUsedAmountForRuleAndCostCenter(agg, {
      costCenterId: params.costCenterId,
      ruleCode: params.ruleCode,
      period,
    });

    const nextUsed = usedAmount + (Number(params.amount) || 0);
    const remainingAmount = Math.max(0, line.capAmount - usedAmount);
    const status: BudgetEvaluation['status'] = nextUsed > line.capAmount ? 'BREACH' : 'OK';

    return {
      status,
      costCenterId: params.costCenterId,
      ruleCode: params.ruleCode,
      period,
      capAmount: line.capAmount,
      usedAmount,
      remainingAmount,
      currency: line.currency,
    };
  }

  private async sumUsedAmountForRuleAndCostCenter(
    agg: FinanceAggregate,
    params: { costCenterId: string; ruleCode: string; period: string },
  ): Promise<number> {
    const rule = agg.rules.find((r) => r.master.code === params.ruleCode);
    if (!rule) return 0;

    const snapshotById = new Map(agg.snapshots.map((s) => [s.id, s]));

    return agg.ledger
      .filter((e) => e.direction === 'DR')
      .filter((e) => e.ruleVersionId === rule.master.id)
      .filter((e) => {
        const snap = snapshotById.get(e.contextSnapshotId);
        const ccId = String(snap?.metadata?.dimensions?.costCenterId || 'CC-UNASSIGNED');
        if (ccId !== params.costCenterId) return false;
        const d = e.date instanceof Date ? e.date : new Date(e.date);
        return this.getPeriodKey(d) === params.period;
      })
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);
  }

  async enforceOrEscalate(params: {
    fiscalYear: string;
    costCenterId: string;
    ruleCode: string;
    when: Date;
    amount: number;
    traceToken: string;
    triggerEventId: string;
    actor: string;
  }): Promise<{ allowPost: boolean; evaluation: BudgetEvaluation }> {
    const evaluation = await this.evaluate({
      fiscalYear: params.fiscalYear,
      costCenterId: params.costCenterId,
      ruleCode: params.ruleCode,
      when: params.when,
      amount: params.amount,
    });

    if (evaluation.status === 'OK') {
      return { allowPost: true, evaluation };
    }

    const mode = await this.getBudgetControlMode();
    await financeService.ensureGovernanceTicketForTrigger({
      triggerEventId: params.triggerEventId,
      traceToken: params.traceToken,
      actor: params.actor,
      domainId: 'FINANCE',
      category: 'RISK_ALERT',
      severity: mode === 'HARD' ? 'HIGH' : 'MED',
      description: `[BUDGET] ${evaluation.costCenterId} ${evaluation.ruleCode} ${evaluation.period} cap=${evaluation.capAmount} used=${evaluation.usedAmount} add=${params.amount}`,
      kind: 'MANUAL_REVIEW_ESCALATION',
    });

    if (mode === 'HARD') {
      return { allowPost: false, evaluation };
    }

    return { allowPost: true, evaluation };
  }
}

export const budgetService = new BudgetService();




























