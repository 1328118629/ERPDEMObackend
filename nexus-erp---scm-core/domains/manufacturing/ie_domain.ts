
import { AggregateRoot, Entity } from '../../types';

// 1. 🟢 Master: 工序定义主表
export class ProcessMaster implements Entity<ProcessMaster> {
    constructor(
        public readonly id: string, // 工序编码 e.g. "SEW-01"
        public name: string,
        public category: 'SEWING' | 'CUTTING' | 'FINISHING' | 'PACKING',
        public status: 'ACTIVE' | 'DRAFT' | 'DEPRECATED'
    ) {}
    equals(other: ProcessMaster): boolean { return this.id === other.id; }
}

// 2. 🔵 Business: 标准工时与策略 (SMV)
export class ProcessBusinessRule implements Entity<ProcessBusinessRule> {
    constructor(
        public readonly id: string,
        public standardSmv: number, // 标准工时 (分钟)
        public difficultyLevel: number, // 1-10 难度
        public requiredMachineType: string,
        public basePieceRate: number // 基础计件单价
    ) {}
    equals(other: ProcessBusinessRule): boolean { return this.id === other.id; }
}

// 3. 🔴 State: 全厂实绩统计 (State Trace)
export class ProcessGlobalState implements Entity<ProcessGlobalState> {
    constructor(
        public readonly id: string,
        public avgActualSmv: number, // 全厂实绩平均耗时
        public defectRate: number, // 该工序的历史不良率
        public sampleCount: number, // 样本量
        public lastUpdatedAt: Date
    ) {}
    equals(other: ProcessGlobalState): boolean { return this.id === other.id; }
}

// 4. 🟡 Extension: 动作分解与 AI 增强 (Context)
export interface MotionAtom {
    action: string;
    description: string;
    tmueScore: number; // 动作时间衡量值
}

export class ProcessExtension implements Entity<ProcessExtension> {
    constructor(
        public readonly processId: string,
        public motions: MotionAtom[],
        public aiOptimizationAdvice: string
    ) {}
    get id() { return this.processId; }
    equals(other: ProcessExtension): boolean { return this.processId === other.processId; }
}

// 🌳 IE 聚合根
export class IeAggregate extends AggregateRoot<IeAggregate> {
    public readonly id: string;
    constructor(
        public master: ProcessMaster,
        public business: ProcessBusinessRule,
        public state: ProcessGlobalState,
        public extension: ProcessExtension
    ) {
        super();
        this.id = master.id;
    }

    // 核心逻辑：计算惊奇值（标准 vs 实绩偏离）
    get efficiencySurprise(): number {
        const deviation = Math.abs(this.state.avgActualSmv - this.business.standardSmv);
        return Math.min(1.0, deviation / this.business.standardSmv);
    }

    public equals(other: IeAggregate): boolean { return this.id === other.id; }
}
