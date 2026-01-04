import { AggregateRoot, Entity } from '../../types';

// --- Fix: Added 'COMPLETED' to OrderStatus to allow final state transition in O2C workflow ---
export type OrderStatus = 
    | 'PENDING_AUDIT'
    | 'PROTOTYPING'
    | 'MASS_PRODUCTION'
    | 'AUDITED'
    | 'WMS_PUSHED'
    | 'SHIPPED'
    | 'COMPLETED'
    | 'CANCELLED'
    | 'EXCEPTION';

export type Platform = 'AMAZON' | 'SHOPIFY' | 'TIKTOK' | 'OFFLINE' | 'TMALL';

// 1. 🟢 Master: Sales Order
export class SalesOrderMaster implements Entity<SalesOrderMaster> {
  constructor(
    public readonly id: string,      
    public platformOrderId: string,  
    public platform: Platform,
    public storeName: string,        
    public customerId: string,
    public customerName: string,
    public status: OrderStatus,
    public totalAmount: number,
    public currency: string,
    public createdAt: Date,
    public paymentTime: Date | null
  ) {}
  equals(other: SalesOrderMaster): boolean { return this.id === other.id; }
}

// 2. 🔵 Business: Order Lines
export class SalesLineItem implements Entity<SalesLineItem> {
  constructor(
    public readonly id: string,
    public orderId: string,
    public skuId: string,
    public platformSku: string, 
    public productName: string,
    public quantity: number,
    public unitPrice: number,
    public isGift: boolean = false
  ) {}
  get total(): number { return this.quantity * this.unitPrice; }
  equals(other: SalesLineItem): boolean { return this.id === other.id; }
}

// 3. 🟡 Extension: Metadata
export class OrderExtension implements Entity<OrderExtension> {
  constructor(
    public readonly orderId: string,
    public readonly rawPayload: string, 
    public readonly buyerMessage: string = '',
    public readonly shippingAddress: string = '',
    public readonly customerPhone: string = '',
    public readonly demandSnapshot: string = '',
    public readonly logisticsCompany: string = '',
    public readonly trackingNumber: string = '',
    public readonly strategySnapshot: string = '{}' 
  ) {}
  get id() { return this.orderId; }
  equals(other: OrderExtension): boolean { return this.orderId === other.orderId; }
}

// 4. 🔴 State: Audit Logs
export class OrderAuditLog implements Entity<OrderAuditLog> {
    constructor(
        public readonly id: string,
        public readonly orderId: string,
        public checkName: string, 
        public passed: boolean,
        public message: string,
        public timestamp: Date
    ) {}
    // Fix: replaced undefined 'some_id' with 'other.id' to fix reference error
    equals(other: OrderAuditLog): boolean { return this.id === other.id; }
}

// 🌳 Aggregate Root
export class SalesOrderAggregate extends AggregateRoot<SalesOrderAggregate> {
  public readonly id: string;
  constructor(
    public master: SalesOrderMaster,
    public items: SalesLineItem[],
    public extension: OrderExtension,
    public auditLogs: OrderAuditLog[] 
  ) {
    super();
    this.id = master.id;
  }
  public equals(other: SalesOrderAggregate): boolean { return this.id === other.id; }
}

export interface ISalesRepository {
  findAll(): Promise<SalesOrderAggregate[]>;
  findById(id: string): Promise<SalesOrderAggregate | null>;
  save(agg: SalesOrderAggregate): Promise<void>;
  delete(id: string): Promise<void>; // 👈 补全定义
  clone(id: string): Promise<string>; // 👈 补全定义
}