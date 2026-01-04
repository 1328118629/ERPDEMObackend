
import { AggregateRoot, Entity, DomainEvent } from '../../types';

export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'DISCONTINUED';
export type InventoryCategory = 'MATERIAL' | 'ACCESSORY' | 'PRODUCT';
export type ValuationStrategy = 'STANDARD_COST' | 'MOVING_AVERAGE' | 'FIFO';

// 1. 🟢 Master Table: SKU Core Identity
export class InventoryMaster implements Entity<InventoryMaster> {
  constructor(
    public readonly id: string,
    public name: string,
    public category: InventoryCategory,
    public subCategory: string,
    public uom: string, 
    public minStockLevel: number,
    public movingAverageCost: number,
    public standardCost: number,
    public totalValue: number,
    public updatedAt: Date
  ) {}
  equals(other: InventoryMaster): boolean { return this.id === other.id; }
}

// 2. 🔵 Business Table: Warehouse Stock Levels
export class StockLevel implements Entity<StockLevel> {
  constructor(
    public readonly id: string, 
    public readonly warehouseId: string,
    public quantityOnHand: number,
    public quantitySoftLocked: number,
    public quantityHardLocked: number,
    public binLocation: string
  ) {}
  public get quantityAllocated(): number { return this.quantitySoftLocked + this.quantityHardLocked; }
  get available(): number { return Math.max(0, this.quantityOnHand - this.quantityAllocated); }
  equals(other: StockLevel): boolean { return this.id === other.id; }
}

// 3. 🟡 Extension Table: Strategy & Config
export class InventoryExtension implements Entity<InventoryExtension> {
  constructor(
    public readonly skuId: string,
    public valuationStrategy: ValuationStrategy = 'MOVING_AVERAGE', 
    public abcClass: 'A' | 'B' | 'C' = 'B', 
    public specs: Record<string, string> = {}
  ) {}
  get id() { return this.skuId; }
  equals(other: InventoryExtension): boolean { return this.skuId === other.skuId; }
}

// 4. 🔴 State Table: Movement & Audit Logs
export type MovementType = 'INBOUND_PO' | 'INBOUND_PRODUCTION' | 'OUTBOUND_SO' | 'PRODUCTION_ISSUE' | 'ADJUSTMENT';

export class InventoryMovement implements Entity<InventoryMovement> {
  constructor(
    public readonly id: string,
    public readonly skuId: string,
    public readonly type: MovementType,
    public readonly quantity: number,
    public readonly unitCostSnapshot: number, 
    public readonly totalValueChange: number,
    public readonly referenceId: string,
    public readonly timestamp: Date,
    public readonly actor: string,
    public readonly remark: string,
    public readonly locationId: string = '',
    public readonly lotId: string = ''
  ) {}
  equals(other: InventoryMovement): boolean { return this.id === other.id; }
}

// 🌳 Aggregate Root
export class InventoryAggregate extends AggregateRoot<InventoryAggregate> {
  public readonly id: string;
  constructor(
    public master: InventoryMaster,
    public stocks: StockLevel[],
    public extension: InventoryExtension,
    public movements: InventoryMovement[]
  ) {
    super();
    this.id = master.id;
  }

  public get totalOnHand(): number { return this.stocks.reduce((sum, stock) => sum + stock.quantityOnHand, 0); }
  public get totalAvailable(): number { return this.stocks.reduce((sum, stock) => sum + stock.available, 0); }

  /**
   * 🖊️ 领域动作：人工深度干预资料
   * 严格遵循 4-Table 写入规范，修改主表的同时必须在状态表产生日志。
   */
  public applyDeepIntervention(data: any, reason: string, user: string): void {
      if (data.name) this.master.name = data.name;
      if (data.category) this.master.category = data.category;
      if (data.uom) this.master.uom = data.uom;
      if (data.minStockLevel !== undefined) this.master.minStockLevel = Number(data.minStockLevel);
      // UI schema uses minStock/valuation keys; keep backward compatibility.
      if (data.minStock !== undefined && data.minStockLevel === undefined) this.master.minStockLevel = Number(data.minStock);
      
      if (data.binLocation && this.stocks.length > 0) {
          this.stocks[0].binLocation = data.binLocation;
      }

      if (data.valuationStrategy) this.extension.valuationStrategy = data.valuationStrategy;
      if (data.valuation && !data.valuationStrategy) this.extension.valuationStrategy = data.valuation;
      if (data.abcClass) this.extension.abcClass = data.abcClass;

      // --- Master data governance fields (stored in Extension.specs to avoid breaking Master table contracts) ---
      // Keys are stable so we can migrate them to a backend table later.
      const specs = this.extension.specs || {};
      const uomCode = typeof data.uomCode === 'string' ? data.uomCode.trim() : '';
      const taxCode = typeof data.taxCode === 'string' ? data.taxCode.trim() : '';
      const currencyCode = typeof data.currencyCode === 'string' ? data.currencyCode.trim() : '';
      if (uomCode) specs.uomCode = uomCode;
      if (taxCode) specs.taxCode = taxCode;
      if (currencyCode) specs.currencyCode = currencyCode;
      this.extension.specs = specs;

      this.master.updatedAt = new Date();

      // 🔴 强制记录状态轨迹
      this.movements.push(new InventoryMovement(
          `ADJ-${Date.now()}`, 
          this.id, 
          'ADJUSTMENT', 
          0, 
          this.master.movingAverageCost, 
          0, 
          'MANUAL_INTERVENTION', 
          new Date(), 
          user, 
          `人工深度干预: ${reason || '修改基础资料'}`
      ));
  }

  public receive(qty: number, unitCost: number, referenceId: string, user: string, locationId: string = '', lotId: string = ''): void {
    if (this.stocks.length > 0) this.stocks[0].quantityOnHand += qty;
    this.movements.push(new InventoryMovement(`MOV-${Date.now()}`, this.id, 'INBOUND_PO', qty, unitCost, qty * unitCost, referenceId, new Date(), user, `Inbound: ${referenceId}`, locationId, lotId));
    this.master.totalValue += (qty * unitCost);
    this.master.updatedAt = new Date();
  }

  public putawayFromProduction(qty: number, unitCost: number, referenceId: string, user: string): void {
    if (qty <= 0) throw new Error('Putaway quantity must be positive.');
    if (this.stocks.length > 0) this.stocks[0].quantityOnHand += qty;
    this.movements.push(
      new InventoryMovement(
        `MOV-${Date.now()}`,
        this.id,
        'INBOUND_PRODUCTION',
        qty,
        unitCost,
        qty * unitCost,
        referenceId,
        new Date(),
        user,
        `Putaway from production: ${referenceId}`,
      ),
    );
    this.master.totalValue += qty * unitCost;
    this.master.updatedAt = new Date();
  }

  public issueToProduction(qty: number, unitCost: number, referenceId: string, user: string, locationId: string = '', lotId: string = ''): void {
    if (qty <= 0) throw new Error('Issue quantity must be positive.');
    if (this.stocks.length === 0) throw new Error('No warehouse stock found for this SKU.');
    const stock = this.stocks[0];
    const available = stock.available;
    if (available < qty) {
      throw new Error(`Insufficient stock. Available=${available}, requested=${qty}.`);
    }

    stock.quantityOnHand -= qty;
    this.movements.push(
      new InventoryMovement(
        `MOV-${Date.now()}`,
        this.id,
        'PRODUCTION_ISSUE',
        qty,
        unitCost,
        -qty * unitCost,
        referenceId,
        new Date(),
        user,
        `Issue to production: ${referenceId}`,
        locationId,
        lotId,
      ),
    );
    this.master.totalValue -= qty * unitCost;
    this.master.updatedAt = new Date();
  }

  public shipToSales(qty: number, unitCost: number, referenceId: string, user: string, locationId: string = '', lotId: string = ''): void {
    if (qty <= 0) throw new Error('Ship quantity must be positive.');
    if (this.stocks.length === 0) throw new Error('No warehouse stock found for this SKU.');
    const stock = this.stocks[0];
    const available = stock.available;
    if (available < qty) {
      throw new Error(`Insufficient stock for shipment. Available=${available}, requested=${qty}.`);
    }

    stock.quantityOnHand -= qty;
    this.movements.push(
      new InventoryMovement(
        `MOV-${Date.now()}`,
        this.id,
        'OUTBOUND_SO',
        qty,
        unitCost,
        -qty * unitCost,
        referenceId,
        new Date(),
        user,
        `Outbound shipment: ${referenceId}`,
        locationId,
        lotId,
      ),
    );
    this.master.totalValue -= qty * unitCost;
    this.master.updatedAt = new Date();
  }

  public manualAdjust(qtyDelta: number, unitCost: number, referenceId: string, user: string, remark: string, locationId: string = '', lotId: string = ''): void {
    if (!Number.isFinite(qtyDelta) || qtyDelta === 0) throw new Error('Adjustment quantity delta must be non-zero.');
    if (!remark || remark.trim().length === 0) throw new Error('Adjustment remark is required.');
    if (this.stocks.length === 0) throw new Error('No warehouse stock found for this SKU.');

    const stock = this.stocks[0];
    const nextOnHand = stock.quantityOnHand + qtyDelta;
    if (nextOnHand < 0) {
      throw new Error(`Adjustment would make on-hand negative. Current=${stock.quantityOnHand}, delta=${qtyDelta}.`);
    }

    stock.quantityOnHand = nextOnHand;
    const totalValueChange = qtyDelta * unitCost;
    this.movements.push(
      new InventoryMovement(
        `ADJ-${Date.now()}`,
        this.id,
        'ADJUSTMENT',
        qtyDelta,
        unitCost,
        totalValueChange,
        referenceId,
        new Date(),
        user,
        `Manual adjustment: ${remark}`,
        locationId,
        lotId,
      ),
    );
    this.master.totalValue += totalValueChange;
    this.master.updatedAt = new Date();
  }

  public equals(other: InventoryAggregate): boolean { return this.id === other.id; }
}

export interface IInventoryRepository {
  save(agg: InventoryAggregate): Promise<void>;
  findById(id: string): Promise<InventoryAggregate | null>;
  findAll(): Promise<InventoryAggregate[]>;
}
