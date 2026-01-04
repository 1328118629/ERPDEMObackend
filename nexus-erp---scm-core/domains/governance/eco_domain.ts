
import { AggregateRoot, Entity } from '../../types';

// 1. 🟢 Master: ECO 身份
export class ChangeOrderMaster implements Entity<ChangeOrderMaster> {
    constructor(
        public readonly id: string, // ECO-2025-001
        public title: string,
        public severity: 'CRITICAL' | 'NORMAL',
        public status: 'PROPOSED' | 'IMPACT_ANALYSIS' | 'RELEASED' | 'LOCKED',
        public createdAt: Date
    ) {}
    equals(other: ChangeOrderMaster): boolean { return this.id === other.id; }
}

// 2. 🔵 Business: 影响范围与变更策略
export class ImpactMatrixRule implements Entity<ImpactMatrixRule> {
    constructor(
        public readonly id: string,
        public targetSkuIds: string[],
        public bomChangeType: 'REPLACE' | 'ADD' | 'DELETE',
        public stopProductionImmediately: boolean = false
    ) {}
    equals(other: ImpactMatrixRule): boolean { return this.id === other.id; }
}

// 3. 🔴 State: 执行轨迹日志
export class EcoStatePulse implements Entity<EcoStatePulse> {
    constructor(
        public readonly id: string,
        public timestamp: Date,
        public action: string,
        public result: string,
        public operator: string
    ) {}
    equals(other: EcoStatePulse): boolean { return this.id === other.id; }
}

// 4. 🟡 Extension: AI 风险与因果增强
export class EcoExtension implements Entity<EcoExtension> {
    constructor(
        public readonly ecoId: string,
        public financialRiskScore: number, // 0-1
        public reasoning: string,
        public suggestedBufferDays: number
    ) {}
    get id() { return this.ecoId; }
    equals(other: EcoExtension): boolean { return this.ecoId === other.ecoId; }
}

export class EcoAggregate extends AggregateRoot<EcoAggregate> {
    public readonly id: string;
    constructor(
        public master: ChangeOrderMaster,
        public business: ImpactMatrixRule,
        public states: EcoStatePulse[],
        public extension: EcoExtension
    ) {
        super();
        this.id = master.id;
    }
    public equals(other: EcoAggregate): boolean { return this.id === other.id; }
}
