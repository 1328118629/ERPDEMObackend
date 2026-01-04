
import { 
  ISupplierRepository, 
  SupplierAggregate, 
  SupplierProfile, 
  SupplierStatus, 
  SupplierMetrics 
} from '../domains/supplier/domain';

class SupplierRepository implements ISupplierRepository {
  private suppliers = new Map<string, SupplierAggregate>();

  constructor() {
    this.seed();
  }

  private seed() {
    const s1 = new SupplierAggregate(
      new SupplierProfile('SUP-001', '鲁泰纺织', 'SRM', '面料/梭织', '张经理', '0533-5558', '月结60天', 'LT'),
      new SupplierStatus('SUP-001', 'Tier S', true, false),
      new SupplierMetrics('SUP-001', 99, 0.996, 1.0, 0, [
        { category: 'MATERIAL', rate: 0.998 },
        { category: 'ACCESSORY', rate: 1.0 }
      ], [
        { stage: 'SOURCING', rate: 0.004 },
        { stage: 'QUALITY', rate: 0.002 }
      ])
    );
    const s2 = new SupplierAggregate(
      new SupplierProfile('SUP-002', 'YKK吉田拉链', 'SRM', '拉链/辅料', 'Kenji', '+81-3-3333', '月结30天', 'YK'),
      new SupplierStatus('SUP-002', 'Tier S', true, false),
      new SupplierMetrics('SUP-002', 99, 1.0, 1.0, 2200, [], [])
    );
    this.suppliers.set(s1.id, s1);
    this.suppliers.set(s2.id, s2);
  }

  async findAll(): Promise<SupplierAggregate[]> {
    return Array.from(this.suppliers.values());
  }

  async findByType(type: string): Promise<SupplierAggregate[]> {
    const all = Array.from(this.suppliers.values());
    if (type === 'ALL') return all;
    return all.filter(s => s.master.type === type);
  }

  async findById(id: string): Promise<SupplierAggregate | null> {
    return this.suppliers.get(id) || null;
  }

  async save(agg: SupplierAggregate): Promise<void> {
    this.suppliers.set(agg.id, agg);
    console.log(`[Repo] Supplier ${agg.id} persisted.`);
  }
}

export const supplierRepo = new SupplierRepository();
