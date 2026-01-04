
import { AggregateRoot, Entity } from '../../types';

// 1. 🟢 Master: 归因会话主表
export class GovernanceSession implements Entity<GovernanceSession> {
    constructor(
        public readonly id: string,
        public title: string,
        public sourceDomain: string,
        public status: 'COLLECTING' | 'AI_REASONING' | 'CONSENSUS' | 'ARCHIVED',
        public createdAt: Date,
        public urgency: 1 | 2 | 3
    ) {}
    equals(other: GovernanceSession): boolean { return this.id === other.id; }
}

// 🧠 Titans: 神经记忆节点
export class NeuralExperience implements Entity<NeuralExperience> {
    constructor(
        public readonly id: string,
        public readonly surpriseScore: number, // 惊奇值
        public readonly domain: string,
        public readonly featureVector: string, // 环境特征摘要
        public readonly rootCause: string,
        public readonly resolution: string,
        public readonly successful: boolean,
        public readonly createdAt: Date
    ) {}
    equals(other: NeuralExperience): boolean { return this.id === other.id; }
}

export class EvidenceNode implements Entity<EvidenceNode> {
    constructor(
        public readonly id: string,
        public domain: string,
        public type: 'IOT_SIGNAL' | 'LEDGER_ENTRY' | 'FIELD_PHOTO' | 'HUMAN_NOTE',
        public content: string,
        public weight: number
    ) {}
    equals(other: EvidenceNode): boolean { return this.id === other.id; }
}

export class AttributionExtension implements Entity<AttributionExtension> {
    constructor(
        public readonly sessionId: string,
        public aiConfidence: number,
        public inferredRootCause: string,
        public crossDepartmentImpact: string,
        public resonanceId?: string // 关联的历史记忆ID
    ) {}
    get id() { return this.sessionId; }
    equals(other: AttributionExtension): boolean { return this.sessionId === other.sessionId; }
}

// 🌳 治理聚合根 (Titans 增强版)
export class GovernanceAggregate extends AggregateRoot<GovernanceAggregate> {
    public readonly id: string;
    constructor(
        public master: GovernanceSession,
        public evidence: EvidenceNode[],
        public extension: AttributionExtension,
        public historicalResonance: NeuralExperience[] = [] 
    ) {
        super();
        this.id = master.id;
    }
    public equals(other: GovernanceAggregate): boolean { return this.id === other.id; }
}
