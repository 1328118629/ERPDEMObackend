
import { 
  IProductionRepository, 
  ProductionAggregate, 
  ProductionMaster, 
  ProductionBOM,
  ProcessMethod,
  WorkStationMachine,
  ProductionLine,
  StandardOperation,
  WipFinancialState,
  WorkCenter,
  WorkCenterType
} from '../domains/production/domain';

class ProductionRepository implements IProductionRepository {
  private orders = new Map<string, ProductionAggregate>();
  private workCenters: WorkCenter[] = [];
  
  private machines: WorkStationMachine[] = [
      { id: 'M1-SEW-01', name: 'JUKI 平缝 01', lineId: 'LINE-01', state: 'RUNNING', dailyCapacity: 50 },
      { id: 'M1-SEW-02', name: 'JUKI 平缝 02', lineId: 'LINE-01', state: 'IDLE', dailyCapacity: 50 },
      { id: 'M1-CUT-01', name: '全自动裁床 X', lineId: 'LINE-01', state: 'RUNNING', dailyCapacity: 200 }
  ];

  private lines: ProductionLine[] = [
      { id: 'LINE-01', name: '大货一组 (MASS-A)', type: 'MASS_PRODUCTION' },
      { id: 'LINE-02', name: '快反样衣组 (RAPID)', type: 'SAMPLE_STUDIO' }
  ];

  constructor() {
    this.seed();
  }

  private seed() {
    const now = new Date();
    const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 86400000);

    // Initial state for 4-table finance
    const initialFinance: WipFinancialState = {
        accumulatedLaborCost: 0,
        accumulatedMaterialCost: 0,
        overheadAllocated: 0,
        lastAssetUpdate: now
    };

    // 1. 案例：连衣裙大货单
    const id1 = 'MO-2405-7333';
    const m1 = new ProductionMaster(
        id1, '法式复古碎花连衣裙', 'MASS', 'SKU-DRS-001', 100, 80, 'WIP', 'URGENT', addDays(now, 10),
        'SO-9982', '1904049', 'MO20240424013', '仓苏', '白洲', now, 'hzlm20240331', 100,
        'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&q=80&w=600'
    );
    // Fixed: Properly initialize matrix and schedule properties on master
    m1.scheduleStart = addDays(now, -1);
    m1.scheduleEnd = addDays(now, 4);
    m1.matrix = [{ color: '白色', size: 'S', plannedQty: 100, completedQty: 80 }];
    m1.operations = [
        { id: 'OP1', name: '裁床', targetQty: 100, completedQty: 100, orderIndex: 1 },
        { id: 'OP2', name: '埋夹', targetQty: 100, completedQty: 40, orderIndex: 2 }
    ];

    // Fixed: Align aggregate construction with WipFinancialState and added business properties
    const agg1 = new ProductionAggregate(m1, initialFinance);
    agg1.assignedMachineId = 'M1-SEW-01';
    agg1.assignedLineId = 'LINE-01';
    agg1.method = new ProcessMethod('SOP-01', '连衣裙标准工艺', 'COMPLEX');
    
    // 2. 案例：基础款T恤
    const id2 = 'MO-2405-TEE';
    const m2 = new ProductionMaster(
        id2, '基础款圆领T', 'MASS', 'SKU-TEE-001', 500, 0, 'SCHEDULED', 'NORMAL', addDays(now, 15),
        'SO-8821', 'TEE-01', 'MO-TEE-001', '天猫旗舰店', '李强', now, 'CONT-102', 100,
        'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&q=80&w=400'
    );
    m2.scheduleStart = addDays(now, 5);
    m2.scheduleEnd = addDays(now, 10);
    
    const agg2 = new ProductionAggregate(m2, { ...initialFinance });
    agg2.assignedMachineId = 'M1-SEW-02';
    agg2.assignedLineId = 'LINE-01';
    agg2.method = new ProcessMethod('SOP-02', 'T恤标准工艺', 'EASY');

    this.orders.set(id1, agg1);
    this.orders.set(id2, agg2);
  }

  async findAll(): Promise<ProductionAggregate[]> { return Array.from(this.orders.values()); }
  async findById(id: string): Promise<ProductionAggregate | null> { return this.orders.get(id) || null; }
  async save(agg: ProductionAggregate): Promise<void> { this.orders.set(agg.id, agg); }
  async findMachines(): Promise<WorkStationMachine[]> { return this.machines; }
  async findLines(): Promise<ProductionLine[]> { return this.lines; }
  async findSMVLibrary(): Promise<StandardOperation[]> { return []; }

  async findWorkCenters(): Promise<WorkCenter[]> {
      return [...this.workCenters];
  }

  async upsertWorkCenter(wc: WorkCenter): Promise<void> {
      const id = String(wc?.id || '').trim();
      if (!id) return;
      const next: WorkCenter = {
          id,
          name: String(wc.name || id).trim(),
          type: (String(wc.type || 'OTHER').toUpperCase() as WorkCenterType),
          lineId: wc.lineId ? String(wc.lineId) : null,
          machineIds: Array.isArray(wc.machineIds) ? wc.machineIds.map(x => String(x)).filter(Boolean) : [],
          status: wc.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
          scadaTag: wc.scadaTag ? String(wc.scadaTag) : undefined,
          dailyCapacity: Number.isFinite(Number(wc.dailyCapacity)) ? Number(wc.dailyCapacity) : undefined,
      };
      const idx = this.workCenters.findIndex(x => x.id === id);
      if (idx >= 0) this.workCenters[idx] = next;
      else this.workCenters.unshift(next);
  }

  async deleteWorkCenter(id: string): Promise<void> {
      const wid = String(id || '').trim();
      if (!wid) return;
      this.workCenters = this.workCenters.filter(x => x.id !== wid);
  }
}

export const productionRepo = new ProductionRepository();
