
import { AggregateRoot, Entity } from '../../types';

export type SupplierType = 'SRM' | 'PROCUREMENT' | 'OUTSOURCING' | 'LOGISTICS';

export class SupplierProfile implements Entity<SupplierProfile> {
  constructor(
    public readonly id: string,
    public name: string,
    public type: SupplierType,
    public category: string,
    public contactPerson: string,
    public phone: string,
    public paymentTerm: string,
    public logoInitials: string,
    public settlementTermCode: string = '',
    public reconciliationCycleDays: number = 30,
    public taxId: string = '',
    public invoiceType: string = 'VAT_NORMAL'
  ) {}
  equals(other: SupplierProfile): boolean { return this.id === other.id; }
}

export class SupplierStatus implements Entity<SupplierStatus> {
  constructor(
    public readonly id: string,
    public tier: 'Tier S' | 'Tier A' | 'Tier B' | 'Tier C',
    public isStrategic: boolean,
    public isRiskWarning: boolean,
    public riskType: string = 'NONE',
    public riskReason: string = '',
    public riskSolution: string = '',
    public qualificationStatus: 'APPROVED' | 'PENDING' | 'SUSPENDED' = 'APPROVED',
    public isQualified: boolean = true,
    public qualificationExpiresAt: string = '',
    public qualificationNote: string = ''
  ) {}
  equals(other: SupplierStatus): boolean { return this.id === other.id; }
}

export class SupplierMetrics implements Entity<SupplierMetrics> {
  constructor(
    public readonly id: string,
    public totalScore: number,
    public qualityRate: number,
    public onTimeRate: number,
    public costExposure: number,
    public onTimeBreakdown: { category: string; rate: number }[] = [],
    public defectBreakdown: { stage: string; rate: number }[] = []
  ) {}
  equals(other: SupplierMetrics): boolean { return this.id === other.id; }
}

export class SupplierAggregate extends AggregateRoot<SupplierAggregate> {
  public readonly id: string;
  constructor(
    public master: SupplierProfile,
    public status: SupplierStatus,
    public metrics: SupplierMetrics
  ) {
    super();
    this.id = master.id;
  }

  get tierColor(): string {
    const colors = { 'Tier S': '#6366f1', 'Tier A': '#10b981', 'Tier B': '#f59e0b', 'Tier C': '#f43f5e' };
    return colors[this.status.tier];
  }

  get riskLabel(): string {
    return this.status.isRiskWarning ? '高风险' : '低风险';
  }

  equals(other: SupplierAggregate): boolean { return this.id === other.id; }
}

export interface ISupplierRepository {
  findAll(): Promise<SupplierAggregate[]>;
  findByType(type: string): Promise<SupplierAggregate[]>;
  findById(id: string): Promise<SupplierAggregate | null>;
  save(agg: SupplierAggregate): Promise<void>;
}
