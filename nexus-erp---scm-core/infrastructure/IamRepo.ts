
import { IIamRepository, UserAggregate, UserMaster, UserEarningsState, Department, OrgLevel } from '../domains/iam/domain';

class IamRepository implements IIamRepository {
  private users = new Map<string, UserAggregate>();

  constructor() {
    this.seed();
  }

  private create(
      id: string, user: string, name: string, role: any, dept: Department, 
      title: string, level: OrgLevel, unsettled: number, mtd: number
  ) {
      const m = new UserMaster(id, user, name, role, dept, title, level, 'ACTIVE');
      const e = new UserEarningsState(id, unsettled, mtd, []);
      this.users.set(id, new UserAggregate(m, e, [], {}));
  }

  private seed() {
    const now = new Date();
    // 模拟生产线工人的收益资产
    this.create('EMP-101', 'worker_zhang', '张秀英', 'OPERATOR', 'Production', '高级车位工', 'L3_MASTER', 1240.50, 4500.00);
    this.create('EMP-102', 'worker_li', '李强', 'OPERATOR', 'Production', '裁剪技师', 'L2_SENIOR', 850.20, 3200.00);
    this.create('EMP-001', 'ceo_lee', '李振华', 'ADMIN', 'Management', '总经理', 'L5_EXECUTIVE', 0, 50000);
    this.create('EMP-000', 'admin', '系统管理员', 'ADMIN', 'IT', '架构师', 'L4_LEAD', 0, 15000);
    this.create('EMP-301', 'cfo_wang', '王雪琴', 'ADMIN', 'Finance', '财务总监', 'L5_EXECUTIVE', 0, 35000);
  }

  async findAll(): Promise<UserAggregate[]> { return Array.from(this.users.values()); }
  async findById(id: string): Promise<UserAggregate | null> { return this.users.get(id) || null; }
  async save(agg: UserAggregate): Promise<void> { this.users.set(agg.id, agg); }
}

export const iamRepo = new IamRepository();
