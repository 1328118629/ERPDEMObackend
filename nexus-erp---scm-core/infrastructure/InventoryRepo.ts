
import { 
  IInventoryRepository, 
  InventoryAggregate, 
  InventoryMaster, 
  StockLevel, 
  InventoryExtension, 
  InventoryMovement 
} from '../domains/inventory/domain';
import { isInventoryBackendEnabled, listInventorySummary } from '../application/services/InventoryApi';

class InventoryRepository implements IInventoryRepository {
  private masters = new Map<string, InventoryMaster>();
  private stocks = new Map<string, StockLevel[]>();
  private extensions = new Map<string, InventoryExtension>();
  private movements = new Map<string, InventoryMovement[]>();
  private lastBackendSync = 0;

  constructor() {
    this.seed();
  }

  private seed() {
    const now = new Date();
    const items = [
      // --- ✅ 战略储备类 (核心主面料) ---
      { id: 'MAT-1001', name: '60S长绒棉坯布', cat: 'MATERIAL', sub: '面料', cost: 25.0, stock: 5200, locked: 1200, bin: 'F-01', min: 1000 },
      { id: 'MAT-TEX-SILK', name: '桑蚕丝 19姆米', cat: 'MATERIAL', sub: '高级面料', cost: 185.0, stock: 85, locked: 80, bin: 'S-V-01', min: 100 },
      
      // --- ❌ 告警类 (爆单导致缺口) ---
      { id: 'MAT-ACC-BUTTON-GOLD', name: '24K 镀金狮头扣', cat: 'ACCESSORY', sub: '五金', cost: 45.0, stock: 12, locked: 500, bin: 'G-04', min: 200 },
      { id: 'MAT-TEX-RECYCLE', name: 'RPET 环保再生涤纶', cat: 'MATERIAL', sub: '功能面料', cost: 18.0, stock: 20, locked: 2500, bin: 'R-09', min: 500 },

      // --- 🧥 产成品类 ---
      { id: 'SKU-JACKET-001', name: '经典猎装夹克 V2', cat: 'PRODUCT', sub: '外套', cost: 450.0, stock: 320, locked: 50, bin: 'P-01', min: 50 },
      { id: 'SKU-TEE-001', name: '基础款圆领T (Black)', cat: 'PRODUCT', sub: '上装', cost: 15.0, stock: 12500, locked: 8000, bin: 'P-05', min: 1000 }
    ];

    items.forEach(i => {
      this.masters.set(i.id, new InventoryMaster(i.id, i.name, i.cat as any, i.sub, 'Pcs', i.min, i.cost, i.cost, i.stock * i.cost, now));
      this.stocks.set(i.id, [new StockLevel(`${i.id}-WH1`, 'WH-MAIN', i.stock, i.locked, 0, i.bin)]);
      this.extensions.set(i.id, new InventoryExtension(i.id, 'MOVING_AVERAGE', i.cost > 100 ? 'A' : 'B', { 'SPEC': 'Industrial_Standard' }));
      
      // 模拟一些状态行历史 (State Table)
      this.movements.set(i.id, [
          new InventoryMovement(`MOV-${i.id}-01`, i.id, 'INBOUND_PO', i.stock, i.cost, i.stock * i.cost, 'PO-HIST-01', new Date(now.getTime() - 86400000 * 5), 'SYSTEM', '初始库存导入')
      ]);
    });
  }

  private async refreshFromBackend(): Promise<void> {
    if (!isInventoryBackendEnabled()) return;
    const now = Date.now();
    if (now - this.lastBackendSync < 3000) return;
    this.lastBackendSync = now;
    const rows = await listInventorySummary();
    for (const row of rows) {
      const master = new InventoryMaster(
        row.skuId,
        row.name,
        row.category as any,
        String((row as any).subCategory || ''),
        row.uom,
        Number((row as any).minStockLevel || 0),
        Number(row.movingAverageCost || 0),
        Number(row.standardCost || 0),
        Number(row.totalValue || 0),
        row.updatedAt ? new Date(row.updatedAt) : new Date(),
      );
      const stocks = [
        new StockLevel(
          `${row.skuId}-WH-BACKEND`,
          'WH-BACKEND',
          Number(row.totalOnHand || 0),
          0,
          0,
          '',
        ),
      ];
      const extension = this.extensions.get(row.skuId) || new InventoryExtension(row.skuId);
      this.masters.set(row.skuId, master);
      this.stocks.set(row.skuId, stocks);
      this.extensions.set(row.skuId, extension);
      if (!this.movements.has(row.skuId)) this.movements.set(row.skuId, []);
    }
  }

  async findAll(): Promise<InventoryAggregate[]> {
    await this.refreshFromBackend();
    return Array.from(this.masters.keys()).map(id => this.reconstruct(id));
  }

  async findById(id: string): Promise<InventoryAggregate | null> {
    await this.refreshFromBackend();
    if (!this.masters.has(id)) return null;
    return this.reconstruct(id);
  }

  async save(agg: InventoryAggregate): Promise<void> {
    this.masters.set(agg.id, agg.master);
    this.stocks.set(agg.id, agg.stocks);
    this.extensions.set(agg.id, agg.extension);
    this.movements.set(agg.id, agg.movements);
  }

  async delete(id: string): Promise<void> {
      this.masters.delete(id); this.stocks.delete(id); this.extensions.delete(id); this.movements.delete(id);
  }

  async clone(id: string): Promise<string> {
      const original = this.reconstruct(id);
      const newId = `${original.id}-COPY-${Math.floor(Math.random()*999)}`;
      this.masters.set(newId, new InventoryMaster(newId, `${original.master.name} (副本)`, original.master.category, original.master.subCategory, original.master.uom, original.master.minStockLevel, original.master.standardCost, original.master.standardCost, 0, new Date()));
      this.stocks.set(newId, [new StockLevel(`${newId}-WH1`, 'WH-MAIN', 0, 0, 0, 'RX-NEW')]);
      this.extensions.set(newId, new InventoryExtension(newId));
      this.movements.set(newId, []);
      return newId;
  }

  private reconstruct(id: string): InventoryAggregate {
    return new InventoryAggregate(
      this.masters.get(id)!,
      this.stocks.get(id) || [],
      this.extensions.get(id) || new InventoryExtension(id),
      this.movements.get(id) || []
    );
  }
}

export const inventoryRepo = new InventoryRepository();
