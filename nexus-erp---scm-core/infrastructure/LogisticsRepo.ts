
import { 
  ILogisticsRepository, 
  LogisticsAggregate, 
  ShipmentMaster, 
  FreightOption, 
  TrackingEvent, 
  WaybillConfig 
} from '../domains/logistics/domain';

class LogisticsRepository implements ILogisticsRepository {
  private shipments = new Map<string, LogisticsAggregate>();

  constructor() {
    this.seed();
  }

  private seed() {
    const now = new Date();
    
    // 1. 顺丰：高定旗袍发运中
    const id1 = 'SF-VIP-1024';
    const m1 = new ShipmentMaster(
        id1, 'SO-OFFLINE-VIP-01', `TRC-LOG-${id1}`, 'SF_EXPRESS', 'TRUCK', 'IN_TRANSIT', 22.00, null, 
        'Suzhou Atelier', 'Suzhou Distribution', new Date(now.getTime() - 3600000 * 4), new Date(now.getTime() + 3600000 * 20)
    );
    const trk1 = [
        new TrackingEvent('e1', 'Suzhou Warehouse', 'PICKUP', new Date(now.getTime() - 3600000 * 4), '揽收成功', '货物已揽收', 'SF_OPERATOR'),
        new TrackingEvent('e2', 'Suzhou Distribution', 'SORTING', new Date(now.getTime() - 3600000 * 1), '分拣中心作业中', '分拣中', 'SF_OPERATOR')
    ];
    this.shipments.set(id1, new LogisticsAggregate(m1, [], trk1, new WaybillConfig(id1)));

    // 2. DHL：镀金狮头扣（紧急空运 - 异常延误）
    const id2 = 'DHL-SURPRISE-99';
    const m2 = new ShipmentMaster(
        id2, 'MO-TIKTOK-01', `TRC-LOG-${id2}`, 'DHL', 'AIR', 'EXCEPTION', 450.00, null, 
        'Milan Airport', 'Shanghai Port', new Date(now.getTime() - 86400000 * 3), new Date(now.getTime() - 3600000 * 2)
    );
    const trk2 = [
        new TrackingEvent('e3', 'Milan Airport', 'EXPORT_CLEARANCE', new Date(now.getTime() - 86400000 * 2), '导出清关延误: 贸易合规检查', '清关异常', 'DHL_OFFICER'),
        new TrackingEvent('e4', 'Global Transit Hub', 'DELAYED', now, '突发：因红海局势导致航路变更', '路线调整中', 'DHL_DISPATCHER')
    ];
    this.shipments.set(id2, new LogisticsAggregate(m2, [], trk2, new WaybillConfig(id2)));
  }

  async findAll(): Promise<LogisticsAggregate[]> {
    return Array.from(this.shipments.values());
  }

  async findById(id: string): Promise<LogisticsAggregate | null> {
    return this.shipments.get(id) || null;
  }

  async save(agg: LogisticsAggregate): Promise<void> {
    this.shipments.set(agg.id, agg);
  }
}

export const logisticsRepo = new LogisticsRepository();
