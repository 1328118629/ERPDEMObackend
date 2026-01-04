
import { AggregateRoot, Entity } from '../../types';

export type P2PMatchStatus = 
    | 'MATCHED' | 'GR_PENDING' | 'INV_PENDING' | 'QTY_MISMATCH' 
    | 'PRICE_MISMATCH' | 'OVER_RECEIPT' | 'BLOCKED';

/** ⚖️ 治理仲裁工单 (Governance Fact) */
export class ArbitrationTicket implements Entity<ArbitrationTicket> {
    constructor(
        public readonly id: string,
        public readonly sourceTraceToken: string,
        public readonly triggerLogId: string,
        public readonly domainId: string,
        public category: 'MATCH_GAP' | 'SURPRISE_OFFSET' | 'RISK_ALERT',
        public description: string,
        public status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED' | 'VOID',
        public severity: 'LOW' | 'MED' | 'HIGH' | 'CRITICAL',
        public createdAt: Date,
        public resolvedAt: Date | null = null,
        public resolutionAction?: string, // 放行/补单/调整
        public responsibleActor?: string
    ) {}
    equals(other: ArbitrationTicket): boolean { return this.id === other.id; }
}

/** 📸 财务情境快照 */
export class FinancialContextSnapshot implements Entity<FinancialContextSnapshot> {
    constructor(
        public readonly id: string,
        public readonly sourceId: string,
        public readonly taxRate: number,
        public readonly currency: string,
        public readonly exchangeRate: number,
        public readonly valuationMethod: 'FIFO' | 'AVG' | 'STD',
        public readonly timestamp: Date,
        public readonly metadata: any = {}
    ) {}
    equals(other: FinancialContextSnapshot): boolean { return this.id === other.id; }
}

// -----------------------------
// Cost Management (Phase 1)
// -----------------------------

export type CostCenterStatus = 'ACTIVE' | 'ARCHIVED';

export class CostCenterMaster implements Entity<CostCenterMaster> {
    constructor(
        public readonly id: string,
        public name: string,
        public status: CostCenterStatus,
        public createdAt: Date,
        public updatedAt: Date,
    ) {}
    equals(other: CostCenterMaster): boolean { return this.id === other.id; }
}

export class CostCenterBusiness implements Entity<CostCenterBusiness> {
    constructor(
        public readonly costCenterId: string,
        public owner: string,
        public tags: string[] = [],
        public description: string = '',
    ) {}
    equals(other: CostCenterBusiness): boolean { return this.costCenterId === other.costCenterId; }
}

export class CostCenterState implements Entity<CostCenterState> {
    constructor(
        public readonly costCenterId: string,
        public ytdActual: number,
        public ytdBudget: number,
        public lastUpdatedAt: Date,
    ) {}
    equals(other: CostCenterState): boolean { return this.costCenterId === other.costCenterId; }
}

export class CostCenterExtension implements Entity<CostCenterExtension> {
    constructor(
        public readonly costCenterId: string,
        public notes: { id: string; traceToken: string; author: string; text: string; createdAt: Date }[] = [],
    ) {}
    equals(other: CostCenterExtension): boolean { return this.costCenterId === other.costCenterId; }
}

export class CostCenterAggregate extends AggregateRoot<CostCenterAggregate> {
    public readonly id: string;
    constructor(
        public master: CostCenterMaster,
        public biz: CostCenterBusiness,
        public ext: CostCenterExtension,
        public state: CostCenterState,
    ) {
        super();
        this.id = master.id;
    }
    equals(other: CostCenterAggregate): boolean { return this.id === other.id; }
}

export type StandardCostStatus = 'ACTIVE' | 'ARCHIVED';

export class StandardCostMaster implements Entity<StandardCostMaster> {
    constructor(
        public readonly id: string,
        public skuId: string,
        public version: string,
        public status: StandardCostStatus,
        public effectiveFrom: Date,
        public createdAt: Date,
        public updatedAt: Date,
    ) {}
    equals(other: StandardCostMaster): boolean { return this.id === other.id; }
}

export class StandardCostBusiness implements Entity<StandardCostBusiness> {
    constructor(
        public readonly standardCostId: string,
        public currency: string,
        public uom: string,
        public materialUnitCost: number,
        public laborUnitCost: number,
        public overheadUnitCost: number,
        public assumptions: { key: string; value: string }[] = [],
    ) {}
    equals(other: StandardCostBusiness): boolean { return this.standardCostId === other.standardCostId; }
}

export class StandardCostState implements Entity<StandardCostState> {
    constructor(
        public readonly standardCostId: string,
        public lastCalculatedAt: Date,
    ) {}
    equals(other: StandardCostState): boolean { return this.standardCostId === other.standardCostId; }
}

export class StandardCostExtension implements Entity<StandardCostExtension> {
    constructor(
        public readonly standardCostId: string,
        public traceToken: string,
        public reasoning: string,
        public createdAt: Date,
    ) {}
    equals(other: StandardCostExtension): boolean { return this.standardCostId === other.standardCostId; }
}

export class StandardCostAggregate extends AggregateRoot<StandardCostAggregate> {
    public readonly id: string;
    constructor(
        public master: StandardCostMaster,
        public biz: StandardCostBusiness,
        public ext: StandardCostExtension,
        public state: StandardCostState,
    ) {
        super();
        this.id = master.id;
    }
    get totalUnitCost(): number {
        return (Number(this.biz.materialUnitCost) || 0) + (Number(this.biz.laborUnitCost) || 0) + (Number(this.biz.overheadUnitCost) || 0);
    }
    equals(other: StandardCostAggregate): boolean { return this.id === other.id; }
}

// -----------------------------
// Budget Management (Phase 2)
// -----------------------------

export type BudgetPlanStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
export type BudgetControlMode = 'SOFT' | 'HARD';

export class BudgetPlanMaster implements Entity<BudgetPlanMaster> {
    constructor(
        public readonly id: string,
        public fiscalYear: string,
        public version: string,
        public status: BudgetPlanStatus,
        public createdAt: Date,
        public updatedAt: Date,
    ) {}
    equals(other: BudgetPlanMaster): boolean { return this.id === other.id; }
}

export class BudgetLine implements Entity<BudgetLine> {
    constructor(
        public readonly id: string,
        public costCenterId: string,
        public ruleCode: string,
        public period: string, // YYYY-MM
        public capAmount: number,
        public currency: string,
    ) {}
    equals(other: BudgetLine): boolean { return this.id === other.id; }
}

export class BudgetPlanBusiness implements Entity<BudgetPlanBusiness> {
    constructor(
        public readonly budgetPlanId: string,
        public lines: BudgetLine[] = [],
    ) {}
    equals(other: BudgetPlanBusiness): boolean { return this.budgetPlanId === other.budgetPlanId; }
}

export class BudgetPlanState implements Entity<BudgetPlanState> {
    constructor(
        public readonly budgetPlanId: string,
        public lastEvaluatedAt: Date,
    ) {}
    equals(other: BudgetPlanState): boolean { return this.budgetPlanId === other.budgetPlanId; }
}

export class BudgetPlanExtension implements Entity<BudgetPlanExtension> {
    constructor(
        public readonly budgetPlanId: string,
        public approvals: { id: string; actor: string; decision: 'APPROVE' | 'REJECT'; note: string; createdAt: Date }[] = [],
    ) {}
    equals(other: BudgetPlanExtension): boolean { return this.budgetPlanId === other.budgetPlanId; }
}

export class BudgetPlanAggregate extends AggregateRoot<BudgetPlanAggregate> {
    public readonly id: string;
    constructor(
        public master: BudgetPlanMaster,
        public biz: BudgetPlanBusiness,
        public ext: BudgetPlanExtension,
        public state: BudgetPlanState,
    ) {
        super();
        this.id = master.id;
    }
    equals(other: BudgetPlanAggregate): boolean { return this.id === other.id; }
}

/** 📜 PostingRule Master/Business (保持 4-Table 结构) */
export class PostingRuleMaster implements Entity<PostingRuleMaster> {
    constructor(
        public readonly id: string,
        public readonly code: string,
        public version: string,
        public status: 'ACTIVE' | 'ARCHIVED',
        public lastUpdatedAt: Date
    ) {}
    equals(other: PostingRuleMaster): boolean { return this.id === other.id; }
}

export class PostingRuleBusiness implements Entity<PostingRuleBusiness> {
    constructor(
        public readonly ruleId: string,
        public drAccount: string,
        public crAccount: string,
        public formula: string,
        public conditions: any
    ) {}
    equals(other: PostingRuleBusiness): boolean { return this.ruleId === other.ruleId; }
}

/** 🔴 LedgerEntry (携带快照与规则引用) */
export class LedgerEntry implements Entity<LedgerEntry> {
    constructor(
        public readonly id: string,
        public date: Date,
        public traceToken: string,
        public triggerEventId: string, 
        public ruleVersionId: string,     
        public contextSnapshotId: string, 
        public account: string,
        public direction: 'DR' | 'CR',
        public amount: number,
        public description: string,
        public status: 'COMMITTED' | 'PENDING_ARBITRATION' | 'REVERSED' = 'COMMITTED'
    ) {}
    equals(other: LedgerEntry): boolean { return this.id === other.id; }
}

export class FinancialInvoice implements Entity<FinancialInvoice> {
    constructor(
        public readonly id: string,
        public invoiceNo: string,
        public poId: string,
        public vendorId: string,
        public amount: number,
        public taxAmount: number,
        public receivedAt: Date,
        public status: 'PENDING' | 'MATCHED' | 'PARTIAL' | 'PAID',
        public paidAmount: number = 0
    ) {}
    equals(other: FinancialInvoice): boolean { return this.id === other.id; }
}

/** 🌳 财务聚合根 (增强版) */
export class FinanceAggregate extends AggregateRoot<FinanceAggregate> {
    public readonly id: string;
    public budget = { totalCap: 15000000 };
    public budgetControl = { mode: 'SOFT' as BudgetControlMode };

    constructor(
        public readonly periodId: string, 
        public ledger: LedgerEntry[], 
        public rules: { master: PostingRuleMaster, biz: PostingRuleBusiness }[] = [],
        public snapshots: FinancialContextSnapshot[] = [],
        public invoices: FinancialInvoice[] = [],
        public tickets: ArbitrationTicket[] = [], // 👈 治理队列载体
        public acceptanceSuite: any[] = [],
        public costCenters: CostCenterAggregate[] = [],
        public standardCosts: StandardCostAggregate[] = [],
        public budgetPlans: BudgetPlanAggregate[] = []
    ) {
        super();
        this.id = periodId || 'CORP-FIN-AGG';
    }
    
    public recordEntry(entry: LedgerEntry) { this.ledger.unshift(entry); }
    public recordInvoice(iv: FinancialInvoice) { this.invoices.unshift(iv); }
    public recordSnapshot(snap: FinancialContextSnapshot) { this.snapshots.push(snap); }
    public addTicket(ticket: ArbitrationTicket) { this.tickets.unshift(ticket); }
    public upsertCostCenter(cc: CostCenterAggregate) {
        const idx = this.costCenters.findIndex(x => x.id === cc.id);
        if (idx >= 0) this.costCenters[idx] = cc;
        else this.costCenters.unshift(cc);
    }
    public upsertStandardCost(sc: StandardCostAggregate) {
        const idx = this.standardCosts.findIndex(x => x.id === sc.id);
        if (idx >= 0) this.standardCosts[idx] = sc;
        else this.standardCosts.unshift(sc);
    }
    public upsertBudgetPlan(bp: BudgetPlanAggregate) {
        const idx = this.budgetPlans.findIndex(x => x.id === bp.id);
        if (idx >= 0) this.budgetPlans[idx] = bp;
        else this.budgetPlans.unshift(bp);
    }
    
    public equals(other: FinanceAggregate): boolean { return this.id === other.id; }
}

// --- Fix: Adding Financial Asset types required by FinanceAssetService and FinanceRepo ---

/** 🏺 财务资产核心 (Financial Asset Core) */
export type FinancialAssetStatus = 'DRAFT' | 'CONFIRMED' | 'SETTLED' | 'VOID';
export type FinancialAssetCategory = 'TRADE_PAYABLE' | 'ACCRUED_WAGE' | 'SALES_REVENUE' | 'TAX_PROVISION';

export class FinancialAssetMaster implements Entity<FinancialAssetMaster> {
    constructor(
        public readonly id: string,
        public category: FinancialAssetCategory,
        public status: FinancialAssetStatus,
        public totalAmount: number,
        public currency: string,
        public counterpartyId: string,
        public createdAt: Date,
        public updatedAt: Date,
        public traceToken: string
    ) {}
    equals(other: FinancialAssetMaster): boolean { return this.id === other.id; }
}

export class SettlementPolicy implements Entity<SettlementPolicy> {
    constructor(
        public readonly assetId: string,
        public termCode: string,
        public dueDate: Date
    ) {}
    get id() { return this.assetId; }
    equals(other: SettlementPolicy): boolean { return this.assetId === other.assetId; }
}

export class AuditExtension implements Entity<AuditExtension> {
    constructor(
        public readonly assetId: string,
        public surpriseScore: number,
        public evidenceLinks: string[],
        public reasoning: string
    ) {}
    get id() { return this.assetId; }
    equals(other: AuditExtension): boolean { return this.assetId === other.assetId; }
}

export class FinancialAssetAggregate extends AggregateRoot<FinancialAssetAggregate> {
    public readonly id: string;
    constructor(
        public master: FinancialAssetMaster,
        public policy: SettlementPolicy,
        public movements: any[], 
        public audit: AuditExtension
    ) {
        super();
        this.id = master.id;
    }
    get remainingAmount(): number { return this.master.totalAmount; }
    equals(other: FinancialAssetAggregate): boolean { return this.id === other.id; }
}

export interface IFinanceRepository {
  getFiscalPeriod(periodId: string): Promise<FinanceAggregate>;
  save(agg: FinanceAggregate): Promise<void>;
  saveAsset(agg: FinancialAssetAggregate): Promise<void>;
  findAllAssets(): Promise<FinancialAssetAggregate[]>;
}
