
import { AggregateRoot, Entity, DomainEvent } from '../../types';

// ============================================================================
// 🔷 Procurement Domain - 全生命周期状态定义
// ============================================================================

export type OrderStatus = 
    | 'DRAFT'
    | 'SUBMITTED'
    | 'APPROVED'
    | 'REJECTED'
    | 'WAITING_PAYMENT' 
    | 'PAID'              
    | 'SHIPPING'          
    | 'PARTIAL_RECEIPT'   
    | 'COMPLETED'         
    | 'CONSUMED'          
    | 'CANCELLED'
    | 'EXCEPTION';

export type RequirementSource = 'MRP_RUN' | 'MANUAL' | 'SAFETY_STOCK' | string;

export type InvoiceType = 'VAT_SPECIAL' | 'VAT_NORMAL' | 'NONE';
export type Incoterms = 'EXW' | 'FOB' | 'CIF' | 'DAP' | 'DDP';
export type PaymentTermCode = 'PREPAID' | 'PARTIAL_PREPAID' | 'NET30' | 'NET60' | 'COD';
export type PriceBasis = 'TAX_INCLUDED' | 'TAX_EXCLUDED';

// 1. Master: Purchase Order
export class ProcurementMaster implements Entity<ProcurementMaster> {
  constructor(
    public readonly id: string,
    public supplierId: string,
    public supplierName: string,
    public totalAmount: number,
    public currency: string,
    public status: OrderStatus,
    public paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID',
    public orderDate: Date,
    public expectedDeliveryDate: Date,
    // --- ERP-like commercial terms (kept in master for now; can be moved to extension later) ---
    public taxRate: number = 0.13,
    public invoiceType: InvoiceType = 'VAT_NORMAL',
    public incoterms: Incoterms = 'DDP',
    public paymentTermCode: PaymentTermCode = 'PREPAID',
    public priceBasis: PriceBasis = 'TAX_INCLUDED',
    // Receiving party (who receives the goods)
    public receivingAddress: string = '',
    public receivingContactName: string = '',
    public receivingContactPhone: string = '',
    // Buyer / requester info (who placed the PO)
    public buyerId: string = '',
    public buyerName: string = '',
    // Free text
    public remarks: string = '',
  ) {}
  equals(other: ProcurementMaster): boolean { return this.id === other.id; }
}

// 2. 🔵 Business: Purchase Request / Requirement
export class MaterialRequirement implements Entity<MaterialRequirement> {
    constructor(
        public readonly id: string,
        public sourceOrderId: string,
        public traceToken: string,
        public skuId: string,
        public skuName: string,
        public requiredQty: number,
        public requiredDate: Date,
        public source: RequirementSource,
        public linkedPoId: string | null,
        public urgency: 'HIGH' | 'NORMAL',
        public suggestedSupplierId: string | null = null,
        public suggestedSupplierName: string | null = null,
        public note: string = ''
    ) {}
    equals(other: MaterialRequirement): boolean { return this.id === other.id; }
}

// 4. 🔴 State: PO Lines
export class ProcurementLineItem implements Entity<ProcurementLineItem> {
  constructor(
    public readonly id: string,
    public skuId: string,
    public productName: string,
    public orderedQty: number,
    public receivedQty: number,
    public unitPrice: number,
    public unitWeightKg: number = 0.5
  ) {}
  get isOpen(): boolean { return this.receivedQty < this.orderedQty; }
  equals(other: ProcurementLineItem): boolean { return this.id === other.id; }
}

// 🌳 Aggregate Root
export class ProcurementAggregate extends AggregateRoot<ProcurementAggregate> {
  public readonly id: string;
  
  constructor(
    public master: ProcurementMaster,
    public lines: ProcurementLineItem[],
    public requirements: MaterialRequirement[],
    public aiInsight: any | null
  ) {
    super();
    this.id = master.id;
  }

  get status() { return this.master.status; }

  get leadTimeDays(): number {
    return Math.ceil((this.master.expectedDeliveryDate.getTime() - this.master.orderDate.getTime()) / (1000 * 3600 * 24));
  }
  
  public confirmPayment() {
      if (this.master.status === 'WAITING_PAYMENT' || this.master.status === 'APPROVED') {
          this.master.status = 'PAID';
          this.master.paymentStatus = 'PAID';
      }
  }

  public receiveGoods(lineId: string, qty: number) {
      const line = this.lines.find(l => l.id === lineId);
      if(line) {
          line.receivedQty += qty;
          if(this.lines.every(l => !l.isOpen)) {
              this.master.status = 'COMPLETED';
          } else {
              this.master.status = 'PARTIAL_RECEIPT';
          }
      }
  }

  public equals(other: ProcurementAggregate): boolean { return this.id === other.id; }
}

export interface IProcurementRepository {
  save(aggregate: ProcurementAggregate): Promise<void>;
  findById(id: string): Promise<ProcurementAggregate | null>;
  findAll(): Promise<ProcurementAggregate[]>;
  findPendingRequirements(): Promise<MaterialRequirement[]>;
  addPendingRequirement(req: MaterialRequirement): Promise<void>;
  linkRequirementToPo(requirementId: string, poId: string): Promise<void>;
  clearRequirementLink(requirementId: string): Promise<void>;
  removePendingRequirement(requirementId: string): Promise<void>;
  delete(id: string): Promise<void>; // 👈 新增：支持物理删除
  clone(id: string): Promise<string>; // 👈 新增：支持克隆
}
