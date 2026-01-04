
import { AggregateRoot, Entity } from '../../types';

// ============================================================================
// 📦 AI Inbound Domain (多模态入库领域)
// ============================================================================

export type MatchStatus = 'PENDING' | 'PASS' | 'MISMATCH' | 'ERROR';

// 1. 🟢 Master: Inbound Session (入库作业会话)
export class InboundSessionMaster implements Entity<InboundSessionMaster> {
    constructor(
        public readonly id: string, // 作业批次号
        public status: 'PROCESSING' | 'COMPLETED' | 'ABORTED',
        public operatorId: string,
        public startTime: Date,
        public endTime: Date | null = null
    ) {}
    equals(other: InboundSessionMaster): boolean { return this.id === other.id; }
}

// 2. 🔵 Business: Recognition Logic (识别与校验逻辑)
export class InboundValidationLogic implements Entity<InboundValidationLogic> {
    constructor(
        public readonly id: string,
        public targetPoId: string,
        public expectedSkuId: string,
        public weightToleranceGrams: number = 50, // 允许误差
        public minConfidence: number = 0.85      // AI 最低置信度
    ) {}
    equals(other: InboundValidationLogic): boolean { return this.id === other.id; }
}

// 3. 🔴 State: Perception Results (实时感知状态表)
export class PerceptionState implements Entity<PerceptionState> {
    constructor(
        public readonly id: string,
        public detectedSkuId: string | null,
        public detectedWeightKg: number,
        public trackingNo: string | null,
        public visionConfidence: number,
        public isWeightMatched: boolean,
        public isPoMatched: boolean,
        public isLogisticsMatched: boolean
    ) {}
    
    get isThreeWayMatch(): boolean {
        return this.isWeightMatched && this.isPoMatched && this.isLogisticsMatched;
    }
    
    equals(other: PerceptionState): boolean { return this.id === other.id; }
}

// 4. 🟡 Extension: AI Raw Metadata (多模态原始数据)
export class InboundAiMetadata implements Entity<InboundAiMetadata> {
    constructor(
        public readonly sessionId: string,
        public rawImageBase64: string | null,
        public iotSensorRaw: string, // 传感器原始报文
        public aiReasoning: string   // AI 推理逻辑过程记录
    ) {}
    get id() { return this.sessionId; }
    equals(other: InboundAiMetadata): boolean { return this.sessionId === other.sessionId; }
}

// 🌳 聚合根
export class InboundAggregate extends AggregateRoot<InboundAggregate> {
    public readonly id: string;
    constructor(
        public master: InboundSessionMaster,
        public logic: InboundValidationLogic,
        public state: PerceptionState,
        public extension: InboundAiMetadata
    ) {
        super();
        this.id = master.id;
    }
    public equals(other: InboundAggregate): boolean { return this.id === other.id; }
}
