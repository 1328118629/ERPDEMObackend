
import { ICapability, StateLog } from '../../types';
import { causalEngine } from '../../core/CausalEngine';
import { productionRepo } from '../../infrastructure/ProductionRepo';
import { ProductionMaster, ProductionAggregate } from '../../domains/production/domain';

/**
 * 🟨 ProductionDemandCapability (需求拉动引擎)
 * 监听: OrderSubmitted@v1 (销售域)
 * 产出: ProductionTaskCreated@v1 (生产域)
 */
export class ProductionDemandCapability implements ICapability<StateLog, void> {
    public readonly id = 'CAP-PROD-DEMAND-PULL';

    async execute(log: StateLog): Promise<void> {
        if (log.eventType !== 'OrderSubmitted') return;

        const { items, customerTier } = log.decisionOutput;
        const salesOrderId = log.subjectId;

        console.log(`[Capability] 捕获销售单 ${salesOrderId}，启动生产需求转化...`);

        for (const item of items) {
            const moId = `MO-${salesOrderId.split('-').pop()}-${item.skuId.split('-').pop()}`;
            
            // 1. 在生产域物理落库 (B 表策略初始化)
            const master = new ProductionMaster(
                moId, 
                `生产任务: ${item.skuId}`, 
                'MASS', 
                item.skuId, 
                item.qty, 
                0, 
                'CREATED', 
                customerTier === 'VIP' ? 'URGENT' : 'NORMAL',
                new Date(Date.now() + 86400000 * 7),
                '', 
                'N/A', 
                'https://images.unsplash.com/photo-1556905055-8f358a7a4bb4?auto=format&fit=crop&q=80&w=400'
            );
            
            const agg = new ProductionAggregate(master, {
                accumulatedLaborCost: 0,
                accumulatedMaterialCost: 0,
                overheadAllocated: 0,
                lastAssetUpdate: new Date()
            });
            
            await productionRepo.save(agg);

            // 2. 📢 广播因果脉冲：生产单已由于销售订单而创建
            await causalEngine.publishState({
                id: `PROD-TASK-${Date.now()}`,
                eventType: 'ProductionTaskCreated@v1',
                domainId: 'PRODUCTION',
                traceToken: log.traceToken, // 🧬 继承销售单令牌，实现全链路穿透
                subjectId: moId,
                causalParent: log.id,
                decisionOutput: { skuId: item.skuId, qty: item.qty, sourceOrder: salesOrderId },
                confidence: 1.0,
                occurredOn: new Date(),
                status: 'COMMITTED'
            });
        }
    }
}

export const prodDemandCap = new ProductionDemandCapability();
