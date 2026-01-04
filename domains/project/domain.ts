
import { AggregateRoot, Entity } from '../../types';

export type ProjectType = 'OEM' | 'ODM' | 'CMT';
export type NodeStatus = 'LOCKED' | 'READY' | 'RUNNING' | 'COMPLETED' | 'EXCEPTION';

// --- ⚖️ 1. 商业契约实体 (Project Entry) ---
export class LegalContract implements Entity<LegalContract> {
    constructor(
        public readonly id: string,
        public contractNo: string,
        public totalValue: number,
        public downPaymentRatio: number, // 预付比例
        public signedAt: Date,
        public deliveryDeadline: Date,
        public status: 'SIGNED' | 'AMENDED' | 'TERMINATED'
    ) {}
    equals(other: LegalContract): boolean { return this.id === other.id; }
}

// --- 💰 2. 财务结算实体 (Project Exit) ---
export class FinancialSettlement implements Entity<FinancialSettlement> {
    constructor(
        public readonly id: string,
        public invoicedAmount: number,
        public receivedAmount: number,
        public lastPaymentAt: Date | null,
        public status: 'PENDING' | 'PARTIAL' | 'SETTLED' | 'BAD_DEBT'
    ) {}
    get isFullySettled(): boolean { return this.status === 'SETTLED'; }
    equals(other: FinancialSettlement): boolean { return this.id === other.id; }
}

export interface StrategicAdvice {
    id: string;
    domain: string;
    level: 'INFO' | 'WARNING' | 'CRITICAL' | string;
    title: string;
    content: string;
    actionLabel: string;
    actionType: string;
}

export class ContractBaseline implements Entity<ContractBaseline> {
    constructor(
        public readonly id: string,
        public readonly sealedAt: Date,
        public readonly version: string,
        public readonly techPackSnapshotId: string,
        public readonly agreedCost: number,
        public readonly promisedLeadTime: number,
        public readonly hashSignature: string
    ) {}
    equals(other: ContractBaseline): boolean { return this.id === other.id; }
}

export interface DeliveryMilestone {
    label: string;
    plannedDate: Date;
    estimatedDate: Date;
    actualDate: Date | null;
    stage: 'COMMERCIAL' | 'DESIGN' | 'SOURCING' | 'MFG' | 'LOGISTICS' | 'FINANCE';
}

export class WorkflowNode implements Entity<WorkflowNode> {
  constructor(
    public readonly id: string,
    public name: string,
    public track: 'TECH' | 'SUPPLY' | 'MFG' | 'GOV',
    public predecessorIds: string[],
    public status: NodeStatus,
    public progress: number,
    public assignedTo: string
  ) {}
  equals(other: WorkflowNode): boolean { return this.id === other.id; }
}

export class ProjectMaster implements Entity<ProjectMaster> {
  constructor(
    public readonly id: string,
    public skuCode: string,
    public skuName: string,
    public type: ProjectType,
    public manager: string,
    public dueDate: Date,
    public budget: number,
    public actualCost: number,
    public lifecycleStatus: 'CONTRACTING' | 'ACTIVE' | 'SETTLING' | 'CLOSED' = 'ACTIVE'
  ) {}
  equals(other: ProjectMaster): boolean { return this.id === other.id; }
}

export class ProjectAggregate extends AggregateRoot<ProjectAggregate> {
  public readonly id: string;

  constructor(
    public master: ProjectMaster,
    public nodes: WorkflowNode[],
    public contract: LegalContract | null = null,       // 👈 契约起点
    public settlement: FinancialSettlement | null = null, // 👈 货款终点
    public baseline: ContractBaseline | null = null,
    public milestones: DeliveryMilestone[] = [],
    public advices: StrategicAdvice[] = []
  ) {
    super();
    this.id = master.id;
  }

  // 计算 Cash-to-Cash 周期 (从签合同到收全款)
  public get cashCycleDays(): number {
      if (!this.contract || !this.settlement || !this.settlement.lastPaymentAt) return 0;
      return Math.ceil((this.settlement.lastPaymentAt.getTime() - this.contract.signedAt.getTime()) / 86400000);
  }

  public get scheduleVariance(): number {
      if (!this.baseline) return 0;
      const lastMilestone = this.milestones.find(m => m.actualDate === null);
      if (!lastMilestone) return 0;
      return Math.floor((lastMilestone.plannedDate.getTime() - lastMilestone.estimatedDate.getTime()) / 86400000);
  }

  public get networkProgress(): number {
      const completed = this.nodes.filter(n => n.status === 'COMPLETED').length;
      return Math.round((completed / this.nodes.length) * 100);
  }

  public equals(other: ProjectAggregate): boolean { return this.id === other.id; }
}
