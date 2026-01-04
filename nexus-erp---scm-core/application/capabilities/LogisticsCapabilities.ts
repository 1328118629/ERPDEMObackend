
import { ICapability, StateLog } from '../../types';
import { causalEngine } from '../../core/CausalEngine';
import { logisticsRepo } from '../../infrastructure/LogisticsRepo';

/** 
 * 🟨 LogisticsTemporalSyncCapability
 * 监听: SupplierCommitmentUpdated@v1
 * 职责: 当采购交期变更时，自动同步对应物流单的 ETA，消除信息不对称
 */
export class LogisticsTemporalSyncCapability implements ICapability<StateLog, void> {
    public readonly id = 'CAP-LOG-TEMPORAL-SYNC';

    async execute(log: StateLog): Promise<void> {
        if (log.eventType !== 'SupplierCommitmentUpdated@v1') return;

        const { orderId, newEta, reason } = log.decisionOutput;
        console.log(`[Logistics Capability] 感知到 PO ${orderId} 交期变更，启动物流链联动...`);

        // 寻找关联的运单事实 (M 表)
        const allShipments = await logisticsRepo.findAll();
        const target = allShipments.find(s => s.master.orderId === orderId);

        if (target) {
            // 物理同步更新
            target.master.eta = new Date(newEta);
            await logisticsRepo.save(target);

            // 发布同步成功事实
            await causalEngine.publishState({
                id: `LOG-SYNC-${Date.now()}`,
                eventType: 'LogisticsEtaSynced@v1',
                domainId: 'LOGISTICS',
                traceToken: log.traceToken,
                subjectId: target.id,
                causalParent: log.id,
                decisionOutput: {
                    orderId,
                    newEta,
                    reason: `跟随采购单变更自动对齐: ${reason}`
                },
                confidence: 1.0,
                occurredOn: new Date(),
                status: 'COMMITTED'
            });
        }
    }
}

export const logisticsTemporalSyncCap = new LogisticsTemporalSyncCapability();
