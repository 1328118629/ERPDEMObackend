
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
export type MovementType = 'INBOUND_PO' | 'OUTBOUND_SO' | 'PRODUCTION_ISSUE' | 'ADJUSTMENT';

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
    public readonly remark: string 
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
      
      if (data.binLocation && this.stocks.length > 0) {
          this.stocks[0].binLocation = data.binLocation;
      }

      if (data.valuationStrategy) this.extension.valuationStrategy = data.valuationStrategy;
      if (data.abcClass) this.extension.abcClass = data.abcClass;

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

  public receive(qty: number, unitCost: number, referenceId: string, user: string): void {
    if (this.stocks.length > 0) this.stocks[0].quantityOnHand += qty;
    this.movements.push(new InventoryMovement(`MOV-${Date.now()}`, this.id, 'INBOUND_PO', qty, unitCost, qty * unitCost, referenceId, new Date(), user, `入库: ${referenceId}`));
    this.master.totalValue += (qty * unitCost);
    this.master.updatedAt = new Date();
  }

  public equals(other: InventoryAggregate): boolean { return this.id === other.id; }
}

export interface IInventoryRepository {
  save(agg: InventoryAggregate): Promise<void>;
  findById(id: string): Promise<InventoryAggregate | null>;
  findAll(): Promise<InventoryAggregate[]>;
}
