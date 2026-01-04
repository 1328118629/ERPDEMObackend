
import { Entity, AggregateRoot } from '../../types';

export interface PnLBreakdown {
    category: string;
    amount: number;
    trend: 'UP' | 'DOWN' | 'STABLE';
    variance: number; // 与预算偏差
}

// 1. 🟢 Master: 损益期间主表
export class PnLMaster implements Entity<PnLMaster> {
    constructor(
        public readonly id: string, // e.g., "FY2024-Q2-CORPORATE"
        public periodLabel: string,
        public totalRevenue: number,
        public totalCogs: number,
        public grossProfit: number,
        public operatingExpenses: number,
        public netIncome: number,
        public marginPct: number,
        public updatedAt: Date
    ) {}
    equals(other: PnLMaster): boolean { return this.id === other.id; }
}

// 2. 🔵 Business: 事业部贡献矩阵
export class UnitContribution implements Entity<UnitContribution> {
    constructor(
        public readonly id: string,
        public unitName: string,
        public revenue: number,
        public variableCost: number,
        public contributionMargin: number,
        public healthScore: number // 0-100
    ) {}
    equals(other: UnitContribution): boolean { return this.id === other.id; }
}

// 3. 🔴 State: 资金流水快照
export class CashFlowSnapshot implements Entity<CashFlowSnapshot> {
    constructor(
        public readonly id: string,
        public timestamp: Date,
        public type: 'IN' | 'OUT',
        public category: string,
        public amount: number,
        public sourceDomain: string
    ) {}
    equals(other: CashFlowSnapshot): boolean { return this.id === other.id; }
}

// 🌳 盈亏聚合根
export class PnLAggregate extends AggregateRoot<PnLAggregate> {
    public readonly id: string;
    constructor(
        public master: PnLMaster,
        public unitContributions: UnitContribution[],
        public history: CashFlowSnapshot[],
        public meta: any
    ) {
        super();
        this.id = master.id;
    }

    public get ebitda(): number {
        return this.master.netIncome + (this.master.totalRevenue * 0.05); // 模拟折旧摊销回填
    }

    public equals(other: PnLAggregate): boolean { return this.id === other.id; }
}
