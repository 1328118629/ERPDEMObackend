
import { AggregateRoot, Entity } from '../../types';

export type IELevel = 'ATOM' | 'PROCEDURE';

// --- 🧵 IE 标准资产 (仅限原子与工艺) ---
export class StandardOperation implements Entity<StandardOperation> {
    constructor(
        public readonly id: string,
        public name: string,
        public level: IELevel,
        public category: string, 
        public standardSmv: number, 
        public machineType: string,
        public difficulty: number
    ) {}
    equals(other: StandardOperation): boolean { return this.id === other.id; }
}

// Fix: Added LinkedOperation interface required by DataIngestionService and TechPack
export interface LinkedOperation {
    opId: string;
    opName: string;
    targetSmv: number;
}

// Fix: Added StyleModule entity required by DataIngestionService and modular IE design
export class StyleModule implements Entity<StyleModule> {
    constructor(
        public readonly id: string,
        public name: string,
        public ops: LinkedOperation[]
    ) {}
    equals(other: StyleModule): boolean { return this.id === other.id; }
}

// Fix: Added SampleIteration entity for tracking design state history (excel sync)
export class SampleIteration implements Entity<SampleIteration> {
    constructor(
        public readonly id: string,
        public version: string,
        public status: 'MAKING' | 'APPROVED' | 'REJECTED',
        public startDate: Date,
        public shipDate: Date | null,
        public fabricCost: number
    ) {}
    equals(other: SampleIteration): boolean { return this.id === other.id; }
}

// Fix: Renamed DesignDraft to StyleMaster and updated constructor to align with DataIngestionService calls
export class StyleMaster implements Entity<StyleMaster> {
  constructor(
    public readonly id: string,
    public name: string,
    public season: string,
    public leadDesigner: string,
    public status: 'IDEATION' | 'SAMPLING' | 'DONE',
    public complexityScore: number,
    public createdAt: Date,
    public silhouette: string = 'H-LINE', // Default value for backward compatibility
    public fabricCategory: string = 'COTTON' // Default value for backward compatibility
  ) {}
  equals(other: StyleMaster): boolean { return this.id === other.id; }
}

// 🔵 Business: 研发矩阵行 (Matrix Logic)
export interface SimilarityResult {
    targetId: string;
    score: number; // 相似百分比
    matchedReason: string;
}

// Fix: Expanded TechPack constructor to support multi-modal data ingestion (materials, linkedOps)
export class TechPack implements Entity<TechPack> {
  constructor(
    public readonly styleId: string,
    public operations: { opId: string, opName: string, targetSmv: number, order: number }[],
    public materials: string[] = [],
    public linkedOps: LinkedOperation[] = [],
    public metadata: any = {}
  ) {}
  get id() { return this.styleId; }
  get totalSmv(): number { 
      const opsSum = this.operations.reduce((s, o) => s + o.targetSmv, 0);
      const linkedSum = this.linkedOps.reduce((s, o) => s + o.targetSmv, 0);
      return opsSum + linkedSum;
  }
  equals(other: TechPack): boolean { return this.styleId === other.styleId; }
}

// Fix: Updated DesignAggregate to include state tracking (iterations) and insights properties
export class DesignAggregate extends AggregateRoot<DesignAggregate> {
  public readonly id: string;
  constructor(
      public master: StyleMaster, 
      public techPack: TechPack,
      public iterations: SampleIteration[] = [],
      public insights: any[] = []
  ) {
    super();
    this.id = master.id;
  }
  public equals(other: DesignAggregate): boolean { return this.id === other.id; }
}

// Fix: Added getModules to IDesignRepository interface to support modular IE lookup
export interface IDesignRepository {
  findAll(): Promise<DesignAggregate[]>;
  findById(id: string): Promise<DesignAggregate | null>;
  save(agg: DesignAggregate): Promise<void>;
  getIEAssets(level: IELevel): Promise<StandardOperation[]>;
  getModules(): Promise<StyleModule[]>;
}
