
import { logisticsRepo } from '../infrastructure/LogisticsRepo';
import { procurementRepo } from '../infrastructure/ProcurementRepo';
import { LogisticsAggregate, ShipmentMaster, CarrierType, WaybillConfig, TrackingEvent, ShipmentStatus, CausalContextLinks } from '../domains/logistics/domain';
import { causalEngine } from '../core/CausalEngine';
import { NexusMinter } from './NexusMinter';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { inventoryService } from './InventoryService';

export class LogisticsModuleService {
    private repo = logisticsRepo;

    async getDashboardView(): Promise<any[]> {
        const history = causalEngine.getFullHistory();
        const formalShipments = await this.repo.findAll();
        
        // 建议态 (Intent)
        const suggestions = history.filter(l => 
            l.eventType === 'LogisticsBookingSuggested@v1' && l.status === 'SUGGESTED'
        ).map(s => ({
            isSuggestion: true, id: `SUG-${s.subjectId.split('-').pop()}`, orderId: s.subjectId, status: 'SUGGESTED',
            carrier: s.decisionOutput.carrier, mode: s.decisionOutput.mode || 'TRUCK',
            skuName: s.decisionOutput.skuName || '未知物料', supplierName: s.decisionOutput.supplierName || '未知供应商',
            eta: s.decisionOutput.eta, estimatedCost: s.decisionOutput.estimatedFee,
            origin: '等待供应商出库', destination: '待分配中心', traceToken: s.traceToken, originalLogId: s.id
        }));

        // 正式态 (Fact)
        const formattedFormal = formalShipments.map(agg => ({
            ...agg, isSuggestion: false, id: agg.master.id, orderId: agg.master.orderId,
            carrier: agg.master.carrier, mode: agg.master.mode, estimatedCost: agg.master.estimatedCost,
            origin: agg.master.origin, destination: agg.master.destination,
            eta: agg.master.eta.toISOString(), currentStatus: agg.master.status,
            latestNote: agg.latestLaypersonNote,
            contextLinks: agg.master.contextLinks,
            tracking: agg.tracking.sort((a,b) => b.timestamp.getTime() - a.timestamp.getTime()),
            traceToken: agg.master.traceToken
        }));

        return [...suggestions, ...formattedFormal];
    }

    /** 📝 更新跨域因果备注与链接 */
    async updateCausalLinks(shipmentId: string, links: CausalContextLinks): Promise<void> {
        const agg = await this.repo.findById(shipmentId);
        if (!agg) return;

        agg.master.contextLinks = { ...agg.master.contextLinks, ...links };
        
        // 记录在跟踪事件中
        const newEvent = new TrackingEvent(
            `E-CTX-${Date.now()}`,
            '管理中心',
            agg.master.status,
            new Date(),
            '因果备注更新',
            links.customRemark || '手动修正了全域因果链接关系。',
            'ADMIN_DISPATCH'
        );
        agg.tracking.push(newEvent);
        await this.repo.save(agg);

        // 产生脉冲，让其他模块知道关联关系已建立
        await causalEngine.publishState({
            id: `LOG-REMARK-${Date.now()}`,
            eventType: 'LogisticsContextUpdated@v1',
            domainId: 'LOGISTICS',
            traceToken: agg.master.traceToken,
            subjectId: shipmentId,
            decisionOutput: links,
            confidence: 1.0, occurredOn: new Date(), status: 'COMMITTED'
        });
    }

    /** 🏗️ IP-LOG-01: 从 PO 申请订舱 */
    async requestBookingFromPO(orderId: string, traceTokenOverride?: string): Promise<string> {
        const po = await procurementRepo.findById(orderId);
        if (!po) return '';

        const estimatedFee = po.master.totalAmount * 0.02 + 50; 
        const traceToken =
            typeof traceTokenOverride === 'string' && traceTokenOverride.trim()
                ? traceTokenOverride.trim()
                : `TRC-PO-${orderId}`;

        const logId = `SUG-BOOK-${Date.now()}`;
        await causalEngine.publishState({
            id: logId,
            eventType: 'LogisticsBookingSuggested@v1',
            domainId: 'LOGISTICS',
            traceToken,
            subjectId: orderId,
            decisionOutput: {
                carrier: 'SF_EXPRESS',
                estimatedFee,
                mode: 'TRUCK',
                skuName: po.lines[0]?.productName || '多项物料',
                supplierName: po.master.supplierName,
                eta: new Date(Date.now() + 86400000 * 3).toISOString(),
                legacyTraceToken: `TRC-PO-${orderId}`,
            },
            confidence: 0.95,
            occurredOn: new Date(),
            status: 'SUGGESTED'
        });
        return logId;
    }

    async updateShipmentStep(shipmentId: string, nextStatus: ShipmentStatus): Promise<void> {
        const agg = await this.repo.findById(shipmentId);
        if (!agg) return;

        const noteMap: Record<string, string> = {
            'WAITING_LOAD': '货物已集结，正在进行数字化装箱核对。',
            'LOADING': '正在将物料装载至货车，已开启封条监控。',
            'DEPARTED': '车辆已驶离始发仓，正在前往主干道。',
            'IN_TRANSIT': '高速运输中，预计燃油费用已产生并同步至财务中心。',
            'ARRIVED_HUB': '到达分拨中心，准备执行末端派送任务。',
            'DELIVERED': '终端已签收，该采购周期正式闭环。'
        };

        agg.master.status = nextStatus;
        const newEvent = new TrackingEvent(
            `E-${Date.now()}`,
            nextStatus === 'DEPARTED' ? agg.master.origin : '转运途中',
            nextStatus,
            new Date(),
            `物流状态变更: ${nextStatus}`,
            noteMap[nextStatus] || '运输平稳运行中。',
            'SYSTEM_DISPATCHER'
        );
        agg.tracking.push(newEvent);
        await this.repo.save(agg);

        await causalEngine.publishState({
            id: `LOG-PULSE-${Date.now()}`,
            eventType: 'LogisticsStepUpdated@v1',
            domainId: 'LOGISTICS',
            traceToken: agg.master.traceToken,
            subjectId: shipmentId,
            decisionOutput: { status: nextStatus, note: noteMap[nextStatus] },
            confidence: 1.0, occurredOn: new Date(), status: 'COMMITTED'
        });

        if (nextStatus === 'DELIVERED') {
            await this.confirmDelivery(shipmentId);
        }
    }

    async confirmBooking(logId: string): Promise<string> {
        const history = causalEngine.getFullHistory();
        const log = history.find(l => l.id === logId);
        if (!log) return '';

        const shipmentId = NexusMinter.mintRequirementId('LOG', 'SF');
        const m = new ShipmentMaster(
            shipmentId, log.subjectId, log.traceToken, log.decisionOutput.carrier, 'TRUCK', 'WAITING_LOAD', 
            log.decisionOutput.estimatedFee, null, 
            log.decisionOutput.supplierName + ' 工厂仓',
            '中央配送中心', new Date(), new Date(log.decisionOutput.eta),
            { 
                procurementId: log.subjectId, 
                supplierId: 'AUTO_DETECTED', 
                inventoryReason: 'SCM 策略性补货' 
            }
        );
        const initialEvent = new TrackingEvent(`E-INIT-${Date.now()}`, m.origin, 'WAITING_LOAD', new Date(), '订单已指派', '系统已自动选择最优路径，等待装车。', 'AI_DISPATCH');
        const agg = new LogisticsAggregate(m, [], [initialEvent], new WaybillConfig(shipmentId));
        await this.repo.save(agg);

        await causalEngine.resolveIntent(logId, 'COMMIT', 'LOGISTICS_DISPATCHER');
        return shipmentId;
    }

    async confirmDelivery(shipmentId: string): Promise<void> {
        const agg = await this.repo.findById(shipmentId);
        if (!agg) return;

        // If this shipment is for a PO, delivery should trigger the GR (physical receipt) automatically.
        if (typeof agg.master.orderId === 'string' && agg.master.orderId.startsWith('PRO-')) {
            const po = await procurementRepo.findById(agg.master.orderId);
            if (po) {
                const invAggs = await inventoryRepo.findAll();
                for (const line of po.lines) {
                    const inv = invAggs.find(i => i.id === line.skuId);
                    const unitCost = Number(inv?.master?.movingAverageCost) || Number(inv?.master?.standardCost) || 0;
                    const remaining = Math.max(0, Number(line.orderedQty) - Number(line.receivedQty || 0));
                    if (remaining > 0) {
                        // eslint-disable-next-line no-await-in-loop
                        await inventoryService.receiveItem(line.skuId, remaining, unitCost, po.id, agg.master.traceToken);
                    }
                }
            }
        }

        await causalEngine.publishState({
            id: `FACT-DEL-${Date.now()}`,
            eventType: 'LogisticsShipmentDelivered@v1',
            domainId: 'LOGISTICS',
            traceToken: agg.master.traceToken,
            subjectId: shipmentId,
            decisionOutput: { orderId: agg.master.orderId, legacyTraceToken: `TRC-PO-${agg.master.orderId}` },
            confidence: 1.0, occurredOn: new Date(), status: 'COMMITTED'
        });
    }
}

export const logisticsModuleService = new LogisticsModuleService();
