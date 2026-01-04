
import { AggregateRoot, Entity } from '../../types';

// ============================================================================
// 🛡️ Quality Domain (QMS - Traceability & Accountability)
// ============================================================================

export type InspectionType = 'IQC' | 'IPQC' | 'OQC' | 'FQC';
export type InspectionStatus = 'PENDING' | 'PASS' | 'FAIL' | 'REWORK';

// 1. 🟢 Master: 检验任务定义
export class InspectionMaster implements Entity<InspectionMaster> {
  constructor(
    public readonly id: string,
    public type: InspectionType,
    public orderId: string,
    public skuId: string,
    public inspectorId: string,
    public status: InspectionStatus,
    public timestamp: Date
  ) {}
  equals(other: InspectionMaster): boolean { return this.id === other.id; }
}

// 2. 🔵 Business: 判定标准 (AQL) 与 计价扣罚逻辑
export class QualityBusinessRule implements Entity<QualityBusinessRule> {
    constructor(
        public readonly id: string,
        public defectCode: string,
        public processId: string,
        public severity: 'MINOR' | 'MAJOR' | 'CRITICAL',
        public penaltyPerUnit: number
    ) {}
    equals(other: QualityBusinessRule): boolean { return this.id === other.id; }
}

// 3. 🔴 State: 实际不良发现流水
export class DefectOccurrence implements Entity<DefectOccurrence> {
  constructor(
    public readonly id: string,
    public workerId: string,
    // Fix: Added missing properties defectCode and processId required by QualityPlugin
    public defectCode: string,
    public processId: string,
    public defectQty: number,
    public penaltyApplied: number,
    public remark: string
  ) {}
  equals(other: DefectOccurrence): boolean { return this.id === other.id; }
}

// 4. 🟡 Extension: 异常处置快照 (AI 建议等)
export class DispositionExtension implements Entity<DispositionExtension> {
    constructor(
        public readonly id: string,
        public aiReasoning: string,
        public rootCauseType: string
    ) {}
    equals(other: DispositionExtension): boolean { return this.id === other.id; }
}

// 🌳 Aggregate Root
export class QualityAggregate extends AggregateRoot<QualityAggregate> {
  public readonly id: string;
  constructor(
    public master: InspectionMaster,
    public rules: QualityBusinessRule[],
    public defects: DefectOccurrence[],
    public extension: DispositionExtension
  ) {
    super();
    this.id = master.id;
  }

  public get totalPenalty(): number {
      return this.defects.reduce((sum, d) => sum + d.penaltyApplied, 0);
  }

  // Fix: Added passRate getter to be used by the QualityPlugin UI
  public get passRate(): number {
      if (this.master.status === 'PASS') return 1.0;
      if (this.master.status === 'FAIL') return 0.0;
      if (this.master.status === 'REWORK') return 0.0;
      return 0.0;
  }

  public equals(other: QualityAggregate): boolean { return this.id === other.id; }
}

export interface IQualityRepository {
    findAll(): Promise<QualityAggregate[]>;
    save(agg: QualityAggregate): Promise<void>;
}
