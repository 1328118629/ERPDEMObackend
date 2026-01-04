
import { 
  IProcurementRepository, 
  ProcurementAggregate, 
  ProcurementMaster, 
  ProcurementLineItem, 
  MaterialRequirement
} from '../domains/procurement/domain';

class ProcurementRepository implements IProcurementRepository {
  private orders = new Map<string, ProcurementAggregate>();
  private pendingRequirements: MaterialRequirement[] = [];

  constructor() {
    this.seed();
  }

  private seed() {
    const now = new Date();
    const poId = 'PO-2024-055';
    // Seed PO in draft state for approval flow.
    const master = new ProcurementMaster(
        poId, 'SUP-001', '鲁泰纺织', 12500, 'CNY', 
        'DRAFT', 'UNPAID', now, new Date(now.getTime() + 86400000 * 5)
    );
    const lines = [
        new ProcurementLineItem('L1', 'MAT-1001', '60S长绒棉坯布', 500, 0, 25.0)
    ];
    this.orders.set(poId, new ProcurementAggregate(master, lines, [], null));
  }

  async findAll(): Promise<ProcurementAggregate[]> {
    return Array.from(this.orders.values());
  }

  async findById(id: string): Promise<ProcurementAggregate | null> {
    return this.orders.get(id) || null;
  }

  async save(agg: ProcurementAggregate): Promise<void> {
    this.orders.set(agg.id, agg);
  }

  async findPendingRequirements(): Promise<MaterialRequirement[]> {
      return [...this.pendingRequirements];
  }

  async addPendingRequirement(req: MaterialRequirement): Promise<void> {
      // Idempotency at repo layer: same requirement id overwrites.
      const idx = this.pendingRequirements.findIndex(r => r.id === req.id);
      if (idx >= 0) this.pendingRequirements[idx] = req;
      else this.pendingRequirements.unshift(req);
  }

  async linkRequirementToPo(requirementId: string, poId: string): Promise<void> {
      const id = String(requirementId || '').trim();
      const pid = String(poId || '').trim();
      if (!id || !pid) return;
      const r = this.pendingRequirements.find(x => x.id === id);
      if (!r) return;
      r.linkedPoId = pid;
  }

  async clearRequirementLink(requirementId: string): Promise<void> {
      const id = String(requirementId || '').trim();
      if (!id) return;
      const r = this.pendingRequirements.find(x => x.id === id);
      if (!r) return;
      r.linkedPoId = null;
  }

  async removePendingRequirement(requirementId: string): Promise<void> {
      const id = String(requirementId || '').trim();
      if (!id) return;
      this.pendingRequirements = this.pendingRequirements.filter(r => r.id !== id);
  }

  async delete(id: string): Promise<void> {
      this.orders.delete(id);
  }

  async clone(id: string): Promise<string> {
      const original = this.orders.get(id);
      if (!original) throw new Error("Order not found");
      const newId = `${original.id}-COPY-${Date.now().toString().slice(-4)}`;
      const newMaster = new ProcurementMaster(newId, original.master.supplierId, `${original.master.supplierName} (COPY)`, original.master.totalAmount, original.master.currency, 'DRAFT', 'UNPAID', new Date(), original.master.expectedDeliveryDate);
      const lines = original.lines.map(l => new ProcurementLineItem(`L-${newId}`, l.skuId, l.productName, l.orderedQty, 0, l.unitPrice));
      this.orders.set(newId, new ProcurementAggregate(newMaster, lines, [], null));
      return newId;
  }
}

export const procurementRepo = new ProcurementRepository();
