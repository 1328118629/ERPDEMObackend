
import { 
  ISalesRepository, 
  SalesOrderAggregate, 
  SalesOrderMaster, 
  SalesLineItem, 
  OrderExtension,
  OrderAuditLog
} from '../domains/sales/domain';

class SalesRepository implements ISalesRepository {
  private orders = new Map<string, SalesOrderAggregate>();

  constructor() {
    this.seed();
  }

  private seed() {
    const now = new Date();
    
    // 1. TikTok 爆单：导致辅料缺口 (Lion Gold Buttons)
    const id1 = 'SO-TIKTOK-VIRAL-01';
    const m1 = new SalesOrderMaster(id1, 'TK-889922', 'TIKTOK', 'Vibe_Studio', 'CUST-888', 'Global Influencer', 'PENDING_AUDIT', 225000.00, 'CNY', new Date(now.getTime() - 3600000 * 2), now);
    const i1 = [new SalesLineItem('L1', id1, 'MAT-ACC-BUTTON-GOLD', 'BUTTON-GOLD', '爆款: 镀金狮头夹克', 500, 450.00)];
    const e1 = new OrderExtension(id1, '{}', '网红联名，极速交付', 'SHANGHAI_HUB', '139-8888-0000', '由于视频点赞超百万，需求激增。');
    this.orders.set(id1, new SalesOrderAggregate(m1, i1, e1, []));

    // 2. 天猫 618 预售：大批量
    const id2 = 'SO-TMALL-618-PRE';
    const m2 = new SalesOrderMaster(id2, 'TM-618-001', 'TMALL', 'Brand_Flagship', 'CUST-999', 'Multiple Consumers', 'AUDITED', 1500000.00, 'CNY', new Date(now.getTime() - 86400000), now);
    const i2 = [new SalesLineItem('L2', id2, 'SKU-TEE-001', 'TEE-BLACK', '基础款圆领T', 10000, 150.00)];
    const e2 = new OrderExtension(id2, '{}', '618 官方活动', 'HANGZHOU_WMS', 'N/A', '批量发货，关注库容。');
    this.orders.set(id2, new SalesOrderAggregate(m2, i2, e2, []));

    // 3. 线下高定：使用桑蚕丝 (Silk)
    const id3 = 'SO-OFFLINE-VIP-01';
    const m3 = new SalesOrderMaster(id3, 'VIP-2024-001', 'OFFLINE', 'Atelier_Suzhou', 'CUST-007', 'Madame Zhang', 'PROTOTYPING', 12800.00, 'CNY', new Date(now.getTime() - 172800000), now);
    const i3 = [new SalesLineItem('L3', id3, 'MAT-TEX-SILK', 'SILK-GOLD', '高定桑蚕丝旗袍', 1, 12800.00)];
    const e3 = new OrderExtension(id3, '{}', '需量体裁衣', 'SUZHOU_STUDIO', '135-0000-1111', '使用 19姆米桑蚕丝，需手工绣花。');
    this.orders.set(id3, new SalesOrderAggregate(m3, i3, e3, []));
  }

  async findAll(): Promise<SalesOrderAggregate[]> {
    return Array.from(this.orders.values()).sort((a,b) => b.master.createdAt.getTime() - a.master.createdAt.getTime());
  }

  async findById(id: string): Promise<SalesOrderAggregate | null> {
    return this.orders.get(id) || null;
  }

  async save(agg: SalesOrderAggregate): Promise<void> {
    this.orders.set(agg.id, agg);
  }

  async clone(id: string): Promise<string> {
      const original = this.orders.get(id);
      if (!original) throw new Error("Order not found");
      const newId = `SO-COPY-${Date.now().toString().slice(-6)}`;
      const newMaster = new SalesOrderMaster(newId, `CP-${original.master.platformOrderId}`, original.master.platform, original.master.storeName, original.master.customerId, `${original.master.customerName} (副本)`, 'PENDING_AUDIT', original.master.totalAmount, original.master.currency, new Date(), null);
      this.orders.set(newId, new SalesOrderAggregate(newMaster, [], new OrderExtension(newId, ''), []));
      return newId;
  }

  async delete(id: string): Promise<void> {
      this.orders.delete(id);
  }
}

export const salesRepo = new SalesRepository();
