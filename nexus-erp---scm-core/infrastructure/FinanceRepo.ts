
import { 
  IFinanceRepository, 
  FinanceAggregate, 
  PostingRuleMaster, 
  PostingRuleBusiness,
  FinancialContextSnapshot,
  FinancialAssetAggregate,
  LedgerEntry,
  FinancialInvoice,
  ArbitrationTicket,
  CostCenterAggregate,
  CostCenterBusiness,
  CostCenterExtension,
  CostCenterMaster,
  CostCenterState,
  BudgetPlanAggregate,
  BudgetPlanBusiness,
  BudgetPlanExtension,
  BudgetPlanMaster,
  BudgetPlanState
} from '../domains/finance/domain';

class FinanceRepository implements IFinanceRepository {
  private aggregate: FinanceAggregate;
  private assets = new Map<string, FinancialAssetAggregate>();

  constructor() { 
    this.seed(); 
  }

  private seed() {
    const now = new Date();
    const oneMonthAgo = new Date(now.getTime() - 30 * 86400000);

    // 1. 记账规则定义 (P2P + O2C)
    const rules = [
        { master: new PostingRuleMaster('R-ACCR-V1', 'P2P_ACCRUAL', '1.0.0', 'ACTIVE', now), biz: new PostingRuleBusiness('R-ACCR-V1', 'PO_ACCRUAL_PENDING', 'ACCOUNTS_PAYABLE_GRNI', 'VAL', {}) },
        { master: new PostingRuleMaster('R-GR-V1', 'P2P_GR', '1.0.0', 'ACTIVE', now), biz: new PostingRuleBusiness('R-GR-V1', 'INVENTORY_RAW', 'PO_ACCRUAL_PENDING', 'VAL', {}) },
        { master: new PostingRuleMaster('R-MATCH-V1', 'P2P_MATCH', '1.0.0', 'ACTIVE', now), biz: new PostingRuleBusiness('R-MATCH-V1', 'ACCOUNTS_PAYABLE_GRNI', 'ACCOUNTS_PAYABLE_TRADE', 'VAL', {}) },
        { master: new PostingRuleMaster('R-PAY-V1', 'P2P_PAYMENT', '1.0.0', 'ACTIVE', now), biz: new PostingRuleBusiness('R-PAY-V1', 'ACCOUNTS_PAYABLE_TRADE', 'CASH_AT_BANK', 'VAL', {}) },
        { master: new PostingRuleMaster('R-O2C-FUL-V1', 'O2C_FULFILL', '1.0.0', 'ACTIVE', now), biz: new PostingRuleBusiness('R-O2C-FUL-V1', 'COST_OF_GOODS_SOLD', 'INVENTORY_FINISHED', 'VAL', {}) },
        { master: new PostingRuleMaster('R-O2C-REV-V1', 'O2C_REVENUE', '1.0.0', 'ACTIVE', now), biz: new PostingRuleBusiness('R-O2C-REV-V1', 'ACCOUNTS_RECEIVABLE', 'SALES_REVENUE', 'VAL', {}) },
        { master: new PostingRuleMaster('R-O2C-PAY-V1', 'O2C_PAYMENT', '1.0.0', 'ACTIVE', now), biz: new PostingRuleBusiness('R-O2C-PAY-V1', 'CASH_AT_BANK', 'ACCOUNTS_RECEIVABLE', 'VAL', {}) },

        // --- WIP manufacturing loop (Production) ---
        { master: new PostingRuleMaster('R-WIP-MAT-V1', 'WIP_MATERIAL_ISSUE', '1.0.0', 'ACTIVE', now), biz: new PostingRuleBusiness('R-WIP-MAT-V1', 'WORK_IN_PROGRESS', 'INVENTORY_RAW', 'VAL', {}) },
        { master: new PostingRuleMaster('R-WIP-LAB-V1', 'WIP_LABOR_APPLY', '1.0.0', 'ACTIVE', now), biz: new PostingRuleBusiness('R-WIP-LAB-V1', 'WORK_IN_PROGRESS', 'WAGES_PAYABLE', 'VAL', {}) },
        { master: new PostingRuleMaster('R-WIP-OH-V1', 'WIP_OVERHEAD_APPLY', '1.0.0', 'ACTIVE', now), biz: new PostingRuleBusiness('R-WIP-OH-V1', 'WORK_IN_PROGRESS', 'MANUFACTURING_OVERHEAD', 'VAL', {}) },
        { master: new PostingRuleMaster('R-WIP-CLOSE-V1', 'WIP_CLOSE_TO_FG', '1.0.0', 'ACTIVE', now), biz: new PostingRuleBusiness('R-WIP-CLOSE-V1', 'INVENTORY_FINISHED', 'WORK_IN_PROGRESS', 'VAL', {}) }
    ];

    // 2. 初始历史分录 (为了让 CCC 引擎启动就有波形)
    const historicalLedger = [
        new LedgerEntry('H1', oneMonthAgo, 'TRC-HIST-01', 'INIT', 'R-O2C-REV-V1', 'SNAP-INIT', 'SALES_REVENUE', 'CR', 500000, '历史收入初始化', 'COMMITTED'),
        new LedgerEntry('H2', oneMonthAgo, 'TRC-HIST-01', 'INIT', 'R-O2C-REV-V1', 'SNAP-INIT', 'ACCOUNTS_RECEIVABLE', 'DR', 500000, '历史应收初始化', 'COMMITTED'),
        new LedgerEntry('H3', oneMonthAgo, 'TRC-HIST-02', 'INIT', 'R-GR-V1', 'SNAP-INIT', 'INVENTORY_RAW', 'DR', 200000, '历史库存初始化', 'COMMITTED'),
        new LedgerEntry('H4', oneMonthAgo, 'TRC-HIST-02', 'INIT', 'R-GR-V1', 'SNAP-INIT', 'PO_ACCRUAL_PENDING', 'CR', 200000, '历史暂估初始化', 'COMMITTED')
    ];

    // 3. 初始发票 (用于 P2P 对账模拟)
    const historicalInvoices = [
        new FinancialInvoice('IV-SEED-01', 'INV-2024-001', 'PO-2024-055', 'SUP-001', 12500, 1625, now, 'PENDING', 0)
    ];

    const snapshots = [
        new FinancialContextSnapshot('SNAP-PO-2024-055', 'PO-2024-055', 0.13, 'CNY', 1.0, 'AVG', now)
    ];

    const cc = new CostCenterAggregate(
      new CostCenterMaster('CC-UNASSIGNED', 'Unassigned', 'ACTIVE', now, now),
      new CostCenterBusiness('CC-UNASSIGNED', 'SYSTEM', ['DEFAULT'], 'Fallback cost center when none is resolved.'),
      new CostCenterExtension('CC-UNASSIGNED', []),
      new CostCenterState('CC-UNASSIGNED', 0, 0, now),
    );

    const budgetPlan = new BudgetPlanAggregate(
      new BudgetPlanMaster('BUDGET-FY2024-V1', 'FY2024', '1.0.0', 'ACTIVE', now, now),
      new BudgetPlanBusiness('BUDGET-FY2024-V1', []),
      new BudgetPlanExtension('BUDGET-FY2024-V1', []),
      new BudgetPlanState('BUDGET-FY2024-V1', now),
    );
    
    this.aggregate = new FinanceAggregate('FY2024-LIVE', historicalLedger, rules, snapshots, historicalInvoices, [], [], [cc], [], [budgetPlan]);
  }

  async getFiscalPeriod(periodId: string): Promise<FinanceAggregate> { return this.aggregate; }
  async save(agg: FinanceAggregate): Promise<void> { this.aggregate = agg; }
  async saveAsset(agg: FinancialAssetAggregate): Promise<void> { this.assets.set(agg.id, agg); }
  async findAllAssets(): Promise<FinancialAssetAggregate[]> { return Array.from(this.assets.values()); }
}

export const financeRepo = new FinanceRepository();
