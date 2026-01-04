
import { AggregateRoot, Entity } from '../../types';

export type ShipmentStatus = 
    | 'PENDING' 
    | 'BOOKED' 
    | 'WAITING_LOAD' 
    | 'LOADING' 
    | 'DEPARTED' 
    | 'IN_TRANSIT' 
    | 'ARRIVED_HUB'
    | 'DELIVERING'
    | 'EXCEPTION' 
    | 'DELIVERED'
    | 'PICKUP'           
    | 'SORTING'          
    | 'EXPORT_CLEARANCE' 
    | 'DELAYED';

export type CarrierType = 'SF_EXPRESS' | 'UPS' | 'DHL' | 'FEDEX' | 'MAERSK' | 'JD_LOGISTICS';
export type TransportMode = 'AIR' | 'OCEAN' | 'TRUCK';

/** 🧩 全域因果链接快照 */
export interface CausalContextLinks {
    inventoryReason?: string; // 库存原因 (如：缺料补货)
    procurementId?: string;   // 关联采购单
    financeVoucherId?: string;// 关联财务凭证
    supplierId?: string;      // 关联供应商
    customRemark?: string;    // 人工深度备注
}

// 1. 🟢 Master: Shipment
export class ShipmentMaster implements Entity<ShipmentMaster> {
  constructor(
    public readonly id: string,      
    public orderId: string,          
    public traceToken: string,
    public carrier: CarrierType,
    public mode: TransportMode,
    public status: ShipmentStatus,
    public estimatedCost: number,
    public actualCost: number | null,
    public origin: string,           
    public destination: string,
    public createdAt: Date,
    public eta: Date,
    public contextLinks: CausalContextLinks = {}, // 👈 新增：全域因果锚点
    public currentDriver?: string    
  ) {}
  equals(other: ShipmentMaster): boolean { return this.id === other.id; }
}

// 2. 🔵 Business: (保持原样)
export class FreightOption implements Entity<FreightOption> {
  constructor(
    public readonly id: string,
    public carrier: CarrierType,
    public serviceLevel: string,
    public quotedPrice: number,
    public transitTimeDays: number,
    public score: number,
    public isSelected: boolean
  ) {}
  equals(other: FreightOption): boolean { return this.id === other.id; }
}

// 3. 🔴 State: Tracking Event
export class TrackingEvent implements Entity<TrackingEvent> {
  constructor(
    public readonly id: string,
    public location: string,
    public status: ShipmentStatus, 
    public timestamp: Date,
    public description: string,
    public laypersonNote: string, 
    public operatorName: string
  ) {}
  equals(other: TrackingEvent): boolean { return this.id === other.id; }
}

// 4. 🟡 Extension: (保持原样)
export class WaybillConfig implements Entity<WaybillConfig> {
  constructor(
    public readonly shipmentId: string,
    public labelFormat: 'ZPL' | 'PDF' | 'PNG' = 'PDF',
    public insuranceDeclaredValue: number = 0,
    public customNotes: string = ''
  ) {}
  get id() { return this.shipmentId; }
  equals(other: WaybillConfig): boolean { return this.shipmentId === other.shipmentId; }
}

// 🌳 Aggregate Root
export class LogisticsAggregate extends AggregateRoot<LogisticsAggregate> {
  public readonly id: string;

  constructor(
    public master: ShipmentMaster,
    public options: FreightOption[],
    public tracking: TrackingEvent[],
    public config: WaybillConfig
  ) {
    super();
    this.id = master.id;
  }

  public get latestLaypersonNote(): string {
      if (this.tracking.length === 0) return "物流单已创建，等待调度中心指派车辆。";
      return this.tracking[this.tracking.length - 1].laypersonNote;
  }

  public get deliveryProgress(): number {
      const statusOrder: ShipmentStatus[] = ['PENDING', 'BOOKED', 'WAITING_LOAD', 'LOADING', 'DEPARTED', 'IN_TRANSIT', 'ARRIVED_HUB', 'DELIVERING', 'DELIVERED'];
      const current = statusOrder.indexOf(this.master.status);
      if (current === -1) return this.master.status === 'DELIVERED' ? 100 : 0;
      return Math.round((current / (statusOrder.length - 1)) * 100);
  }

  public equals(other: LogisticsAggregate): boolean { return this.id === other.id; }
}

export interface ILogisticsRepository {
  findAll(): Promise<LogisticsAggregate[]>;
  findById(id: string): Promise<LogisticsAggregate | null>;
  save(agg: LogisticsAggregate): Promise<void>;
}
