
import { AggregateRoot, Entity, UserRole } from '../../types';

export type CompensationScheme = 'SALARY' | 'PIECE_RATE' | 'MIXED';
export type Department = 'Production' | 'Human Resources' | 'IT' | 'Logistics' | 'Sales' | 'Management' | 'Design' | 'Finance';
export type OrgLevel = 'L1_JUNIOR' | 'L2_SENIOR' | 'L3_MASTER' | 'L4_LEAD' | 'L5_EXECUTIVE';

/** 💰 劳务收益资产 (The Monetary Value of Labor) */
export interface EarningsAsset {
    id: string;
    sourceWorkOrderId: string;
    processId: string;
    amount: number;
    timestamp: Date;
    status: 'ACCRUED' | 'SETTLED' | 'VOID';
    traceToken: string;
}

/** 📊 Performance Metrics for settlement */
export interface PerformanceMetric {
    earnedAmount: number;
    efficiency: number;
}

export interface SkillNode {
    skillId: string;
    level: number;
    exp: number;     
    lastVerifiedAt: Date;
    fpyContribution: number; 
}

/** 🟢 1. Master: 身份主档 */
export class UserMaster implements Entity<UserMaster> {
  constructor(
    public readonly id: string,
    public username: string,
    public fullName: string,
    public role: UserRole,
    public department: Department,
    public jobTitle: string,
    public orgLevel: OrgLevel,
    public status: 'ACTIVE' | 'SUSPENDED' | 'LEAVE'
  ) {}
  equals(other: UserMaster): boolean { return this.id === other.id; }
}

/** 🔴 3. State: 实时绩效与资产水位 */
export class UserEarningsState implements Entity<UserEarningsState> {
    constructor(
        public readonly userId: string,
        public unsettledAmount: number, // 待结算总额 (已干活未发钱)
        public monthToDateAmount: number, // 本月累计已确认收益
        public recentAssets: EarningsAsset[]
    ) {}
    get id() { return this.userId; }
    equals(other: UserEarningsState): boolean { return this.userId === other.userId; }
}

/** 🌳 人才与绩效聚合根 */
export class UserAggregate extends AggregateRoot<UserAggregate> {
  public readonly id: string;
  constructor(
    public master: UserMaster,
    public earnings: UserEarningsState,
    public skillTree: SkillNode[],
    public profile: any
  ) {
    super();
    this.id = master.id;
  }

  /** 💰 铸造劳务收益 */
  public accrueLabor(asset: EarningsAsset) {
      this.earnings.recentAssets.unshift(asset);
      this.earnings.unsettledAmount += asset.amount;
  }

  /** 🧬 Get real-time performance summary */
  public getCurrentPerformance(): PerformanceMetric {
      return {
          earnedAmount: this.earnings.monthToDateAmount,
          efficiency: 0.95 // Default or calculated based on state
      };
  }

  public equals(other: UserAggregate): boolean { return this.id === other.id; }
}

export interface IIamRepository {
  findById(id: string): Promise<UserAggregate | null>;
  findAll(): Promise<UserAggregate[]>;
  save(agg: UserAggregate): Promise<void>;
}
