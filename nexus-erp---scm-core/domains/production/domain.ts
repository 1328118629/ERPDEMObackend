
import { AggregateRoot, Entity } from '../../types';

export type OrderType = 'SAMPLE' | 'MASS'; 
export type LineType = 'SAMPLE_STUDIO' | 'MASS_PRODUCTION';
export type ProductionStatus = 'CREATED' | 'SCHEDULED' | 'READY' | 'WIP' | 'PAUSED' | 'COMPLETED';

// --- Added for architectural alignment ---

/** 📋 Production Bill of Materials */
export interface ProductionBOM {
    skuId: string;
    materialName: string;
    requiredQty: number;
    isReady: boolean;
}

/** ⚙️ Process Method / SOP */
export class ProcessMethod implements Entity<ProcessMethod> {
    constructor(
        public readonly id: string,
        public name: string,
        public complexity: 'EASY' | 'NORMAL' | 'COMPLEX'
    ) {}
    equals(other: ProcessMethod): boolean { return this.id === other.id; }
}

/** 🏭 Production Line Definition */
export interface ProductionLine {
    id: string;
    name: string;
    type: LineType;
}

/** 🧪 Standard Operation (IE) */
export interface StandardOperation {
    id: string;
    name: string;
    smv: number;
}

/** ⚠️ Scheduling Constraint Violation */
export interface ConstraintViolation {
    type: string;
    message: string;
    blockingDate?: Date;
}

/** 🔴 3. State: 在制品价值向量 (WIP Financial Pulse) */
export interface WipFinancialState {
    accumulatedLaborCost: number; // 累计人工成本
    accumulatedMaterialCost: number; // 累计领料成本
    overheadAllocated: number; // 累计分摊制造费用
    lastAssetUpdate: Date;
}

export interface OperationProgress {
    id: string;
    name: string;
    targetQty: number;
    completedQty: number;
    orderIndex: number;
}

export interface WorkStationMachine {
    id: string;
    name: string;
    lineId: string;
    state: 'RUNNING' | 'IDLE' | 'MAINTENANCE' | 'OFFLINE';
    dailyCapacity: number;
    maintenanceSchedule?: { start: Date; end: Date };
}

export type WorkCenterType = 'CUT' | 'SEW' | 'QC' | 'PACK' | 'OTHER';

export interface WorkCenter {
    id: string;
    name: string;
    type: WorkCenterType;
    lineId: string | null;
    machineIds: string[];
    status: 'ACTIVE' | 'INACTIVE';
    scadaTag?: string;
    dailyCapacity?: number;
}

export interface OutsourcingPlan {
    mode: 'INHOUSE' | 'OUTSOURCED';
    vendorId?: string;
    vendorName?: string;
    eta?: Date;
    note?: string;
    status?: 'PLANNED' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED';
}

export class ProductionMaster implements Entity<ProductionMaster> {
  // Fixed: Expanded constructor to support more metadata and scheduling fields used in Repo and Service
  constructor(
    public readonly id: string,
    public productName: string,
    public orderType: OrderType,
    public skuId: string,
    public plannedQty: number,
    public completedQty: number,
    public status: ProductionStatus,
    public priority: 'NORMAL' | 'URGENT',
    public dueDate: Date,
    public styleNo: string = '',
    public customerName: string = '',
    // Additional legacy/metadata fields
    public contractNo: string = '',
    public factory: string = '',
    public location: string = '',
    public orderDate: Date = new Date(),
    public legacyRef: string = '',
    public smv: number = 0,
    public thumbnail?: string,
    public operations: OperationProgress[] = [],
    // Scheduling properties
    public scheduleStart?: Date,
    public scheduleEnd?: Date,
    public matrix: any[] = [],
    public plannedDailyCapacity: number = 0
  ) {}
  equals(other: ProductionMaster): boolean { return this.id === other.id; }
}

export class ProductionAggregate extends AggregateRoot<ProductionAggregate> {
  public readonly id: string;
  // Fixed: Added missing business fields (BOM, Method, Line) to support APS and Insight services
  constructor(
    public master: ProductionMaster,
    public finance: WipFinancialState, // 👈 业财一体化财务状态
    public assignedWorkerId: string | null = null, 
    public assignedMachineId: string | null = null,
    public assignedLineId: string | null = null,
    public bom: ProductionBOM[] = [],
    public method: ProcessMethod = new ProcessMethod('DEFAULT', 'Standard', 'NORMAL'),
    /**
     * How many finished units have been put away into WMS.
     * This prevents "one-click complete -> putaway" skipping the production middle layer.
     */
    public putawayQty: number = 0,
    public outsourcing: OutsourcingPlan | null = null,
    public assignedWorkCenterId: string | null = null,
  ) {
    super();
    this.id = master.id;
  }

  /** 计算单件实时成本 */
  public get unitWipValue(): number {
      const total = this.finance.accumulatedLaborCost + this.finance.accumulatedMaterialCost + this.finance.overheadAllocated;
      return total / (this.master.completedQty || 1);
  }

  public equals(other: ProductionAggregate): boolean { return this.id === other.id; }
}

export interface IProductionRepository {
  findAll(): Promise<ProductionAggregate[]>;
  findById(id: string): Promise<ProductionAggregate | null>;
  save(agg: ProductionAggregate): Promise<void>;
  // Support for APS Lookups
  findMachines(): Promise<WorkStationMachine[]>;
  findLines(): Promise<ProductionLine[]>;
  findSMVLibrary(): Promise<StandardOperation[]>;

  // Work centers (MES master data)
  findWorkCenters(): Promise<WorkCenter[]>;
  upsertWorkCenter(wc: WorkCenter): Promise<void>;
  deleteWorkCenter(id: string): Promise<void>;
}
