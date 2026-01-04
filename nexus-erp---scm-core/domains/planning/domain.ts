
import { AggregateRoot, Entity } from '../../types';

export type PlanningStatus = 'DRAFT' | 'PUBLISHED' | 'FROZEN' | 'CLOSED';

/** 🟢 Master: 企划主档 */
export class PlanningMaster implements Entity<PlanningMaster> {
    constructor(
        public readonly id: string,
        public code: string,
        public version: number,
        public totalBudget: number,
        public status: PlanningStatus,
        public createdAt: Date,
        public updatedAt: Date
    ) {}
    equals(other: PlanningMaster): boolean { return this.id === other.id; }
}

/** 🔵 Business: 波段与配额策略 */
export interface CategoryQuota {
    id: string;
    category: string;
    targetSkuCount: number;  // 计划 SKU 数 (坑位数)
    budgetLimit: number;     // 品类预算限额
    targetMargin: number;    // 目标毛利
}

export class WaveStrategy implements Entity<WaveStrategy> {
    constructor(
        public readonly id: string,
        public waveCode: string,
        public launchDate: Date,
        public quotas: CategoryQuota[]
    ) {}
    equals(other: WaveStrategy): boolean { return this.id === other.id; }
}

/** 🔴 State: OTB 预算实时水位 */
export class OtbSnapshot implements Entity<OtbSnapshot> {
    constructor(
        public readonly id: string,
        public timestamp: Date,
        public reservedAmount: number, // 预占 (研发中)
        public consumedAmount: number, // 已下大货
        public availableAmount: number, // 可用 OTB
        public riskBuffer: number = 0   // 👈 新增：基于趋势波动的风险拨备
    ) {}
    equals(other: OtbSnapshot): boolean { return this.id === other.id; }
}

/** 🟡 Extension: 趋势洞察与外部调研报告 */
export interface TrendSignal {
    source: string;
    content: string;
    confidence: number;
    impactCategory: string; // 受影响品类
    sentiment: 'HOT' | 'COOL' | 'STABLE';
}

export class PlanningExtension implements Entity<PlanningExtension> {
    constructor(
        public readonly planId: string,
        public insights: TrendSignal[],
        public surpriseScore: number,
        public researchReport: string = '', // 👈 新增：非结构化调研结论
        public divergenceReason: string = ''
    ) {}
    get id() { return this.planId; }
    equals(other: PlanningExtension): boolean { return this.planId === other.planId; }
}

/** 🌳 企划聚合根 (Aggregate Root) */
export class PlanningAggregate extends AggregateRoot<PlanningAggregate> {
    public readonly id: string;
    constructor(
        public master: PlanningMaster,
        public waves: WaveStrategy[],
        public snapshot: OtbSnapshot,
        public extension: PlanningExtension
    ) {
        super();
        this.id = master.id;
    }

    /** 🚀 业务动作：发布企划并产生战略派生信号 */
    public publish(): void {
        this.master.status = 'PUBLISHED';
        this.master.version += 1;
        this.master.updatedAt = new Date();
        
        this.addDomainEvent({
            eventName: 'Planning.Published',
            occurredOn: new Date(),
            aggregateId: this.id,
            payload: { version: this.master.version, waves: this.waves }
        });
    }

    /** 🧠 业务动作：注入外部研究洞察并重算风险拨备 */
    public applyResearch(signals: TrendSignal[], report: string): void {
        this.extension.insights = signals;
        this.extension.researchReport = report;
        
        // 核心逻辑：若检测到市场“HOT”趋势，自动从可用 OTB 中锁定 5% 作为快反拨备
        const hotCount = signals.filter(s => s.sentiment === 'HOT').length;
        if (hotCount > 0) {
            const buffer = this.master.totalBudget * 0.05;
            this.snapshot.riskBuffer = buffer;
            this.snapshot.availableAmount -= buffer;
        }

        this.addDomainEvent({
            eventName: 'RESEARCH_DATA_INJECTED',
            occurredOn: new Date(),
            aggregateId: this.id,
            payload: { hotCount, bufferAmount: this.snapshot.riskBuffer }
        });
    }

    public equals(other: PlanningAggregate): boolean { return this.id === other.id; }
}
