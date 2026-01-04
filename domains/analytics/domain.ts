
import { AggregateRoot, Entity } from '../../types';

// 1. 🟢 Master: KPI 定义 (保持不变)
export class KPIDefinition implements Entity<KPIDefinition> {
    constructor(
        public readonly id: string,
        public name: string,
        public unit: string,
        public domain: 'FINANCE' | 'PRODUCTION' | 'INVENTORY' | 'SCM' | 'SALES',
        public refreshFrequency: 'REALTIME' | 'HOURLY' | 'DAILY'
    ) {}
    equals(other: KPIDefinition): boolean { return this.id === other.id; }
}

// 2. 🔵 Business: 激励政策 (Incentive Policy) - 替换简单的 PerformanceTarget
export class StrategicPolicy implements Entity<StrategicPolicy> {
    constructor(
        public readonly id: string,
        public metricId: string,
        public targetValue: number,
        public rewardPerUnit: number, // 每超标一单位奖励金额
        public penaltyPerUnit: number, // 每欠标一单位扣罚金额
        public linkedFinanceCategory: string // 关联财务科目，如 "BONUS_POOL"
    ) {}
    equals(other: StrategicPolicy): boolean { return this.id === other.id; }
}

// 3. 🔴 State: 实绩时序 (保持不变)
export class MetricSnapshot implements Entity<MetricSnapshot> {
    constructor(
        public readonly id: string,
        public timestamp: Date,
        public value: number,
        public label: string
    ) {}
    equals(other: MetricSnapshot): boolean { return this.id === other.id; }
}

// 4. 🟡 Extension: 策略仿真配置 (Simulation & Constraints)
export class StrategyExtension implements Entity<StrategyExtension> {
    constructor(
        public readonly id: string,
        public confidenceThreshold: number,
        public simulationWeights: Record<string, number>, // 因子权重
        public aiSuggestionSnapshot: string // AI 建议的原始快照
    ) {}
    equals(other: StrategyExtension): boolean { return this.id === other.id; }
}

// 🌳 战略聚合根
export class StrategicAggregate extends AggregateRoot<StrategicAggregate> {
    public readonly id: string;
    constructor(
        public master: KPIDefinition,
        public policy: StrategicPolicy,
        public history: MetricSnapshot[],
        public extension: StrategyExtension
    ) {
        super();
        this.id = master.id;
    }

    /**
     * 🧠 核心：绩效对冲算法
     * 返回计算出的财务影响额
     */
    public calculateFinancialImpact(): number {
        if (this.history.length === 0) return 0;
        const latest = this.history[this.history.length - 1].value;
        const delta = latest - this.policy.targetValue;
        
        return delta > 0 
            ? delta * this.policy.rewardPerUnit 
            : delta * this.policy.penaltyPerUnit;
    }

    public equals(other: StrategicAggregate): boolean { return this.id === other.id; }
}
