
import { Entity } from '../../types';

// ============================================================================
// 💰 Profitability & Lifecycle Domain (v6.0 Enterprise)
// ============================================================================

export type LifecycleStage = 'DESIGN' | 'SOURCING' | 'PRODUCTION' | 'QUALITY' | 'LOGISTICS' | 'COMMERCIAL' | 'FINANCE' | 'MFG';

export interface CostBreakdown {
    category: 'MATERIAL' | 'DESIGN_LABOR' | 'PROD_LABOR' | 'POWER' | 'QUALITY_PENALTY' | 'OVERHEAD';
    planned: number;
    actual: number;
    variance: number;
    description: string;
    responsibleId?: string;
}

export interface MacroFinancialStats {
    totalAssets: number;
    totalRevenue: number;
    totalCogs: number;
    operatingExpenses: number;
    netIncome: number;
    cashOnHand: number;
}

// --- ⚓ 契约与结算模型 (由项目领域融合而来) ---

export class LegalContract implements Entity<LegalContract> {
    constructor(
        public readonly id: string,
        public contractNo: string,
        public totalValue: number,
        public downPaymentRatio: number,
        public signedAt: Date,
        public deliveryDeadline: Date,
        public status: 'SIGNED' | 'AMENDED' | 'TERMINATED'
    ) {}
    equals(other: LegalContract): boolean { return this.id === other.id; }
}

export class FinancialSettlement implements Entity<FinancialSettlement> {
    constructor(
        public readonly id: string,
        public invoicedAmount: number,
        public receivedAmount: number,
        public lastPaymentAt: Date | null,
        public status: 'PENDING' | 'PARTIAL' | 'SETTLED' | 'BAD_DEBT'
    ) {}
    equals(other: FinancialSettlement): boolean { return this.id === other.id; }
}

export interface DeliveryMilestone {
    label: string;
    plannedDate: Date;
    estimatedDate: Date;
    actualDate: Date | null;
    stage: LifecycleStage;
}

// 🔵 核心：基于状态表映射的单品“金钱之旅”节点
export interface SkuLifecycleNode {
    id: string;
    stage: LifecycleStage;
    activity: string;
    timestamp: Date;
    costImpact: number;
    detail: string;
    actor: string;
    isWarning: boolean;
}

export class OrderProfitSummary implements Entity<OrderProfitSummary> {
  constructor(
    public readonly id: string,
    public skuId: string,
    public revenue: number,
    public totalActualCost: number,
    public netProfit: number,
    public marginPct: number,
    public cycleTimeDays: number,
    public powerUsageKwh: number,
    public totalLaborHours: number
  ) {}
  equals(other: OrderProfitSummary): boolean { return this.id === other.id; }
}

export class ProfitAggregate {
  constructor(
    public master: OrderProfitSummary,
    public nodes: CostNode[],
    public lifecycle: SkuLifecycleNode[]
  ) {}
}

export class CostNode implements Entity<CostNode> {
    constructor(
        public readonly id: string,
        public orderId: string,
        public breakdown: CostBreakdown,
        public timestamp: Date,
        public sourceModule: string 
    ) {}
    equals(other: CostNode): boolean { return this.id === other.id; }
}
