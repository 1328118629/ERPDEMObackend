
import { GoogleGenAI, Type } from "@google/genai";
import { inventoryService } from './InventoryService';
import { productionService } from './ProductionService';
import { causalAttributionService } from './CausalAttributionService';

/**
 * 🛰️ State Vector Monitor (状态向量监控器)
 * 职责：实现主表下的向量状态变化归因自动化
 */
export class StateVectorMonitor {

    /**
     * 🔍 扫描全域惊奇点并执行归因
     */
    async scanAndAttribute(): Promise<void> {
        console.log("[Monitor] 启动全域 4-Table 向量偏移扫描...");

        // 1. 采集生产领域的实绩偏差 (MOM State vs Business)
        const prodOrders = await productionService.getAllOrdersRaw();
        
        for (const order of prodOrders) {
            // 计算偏差：实绩完成率 vs 计划排产进度
            const plannedRate = 0.5; // 假设当前应完成 50%
            const actualRate = order.master.completedQty / (order.master.plannedQty || 1);
            
            const deviation = Math.abs(plannedRate - actualRate);

            // ⚡ 如果偏差过大，视为向量偏移，启动归因
            if (deviation > 0.2) {
                console.warn(`[Monitor] 检测到 ${order.id} 状态向量异常偏移 (${deviation.toFixed(2)})`);
                
                // 执行因果穿透归因
                const attribution = await causalAttributionService.analyzeStateChange(order.id);

                // 🟡 回填至 Extension 表 (模拟持久化)
                console.log(`[Monitor] 归因完成。结果已记入 Extension 表: ${attribution.summary}`);
                
                // 这里可以调用 repo.saveExtension(...)
                // 模拟为 Aggregate 添加一个特殊的领域事件
                order.addDomainEvent({
                    eventName: 'STATE_VECTOR_ATTRIBUTED',
                    occurredOn: new Date(),
                    aggregateId: order.id,
                    payload: attribution
                });
            }
        }
    }
}

export const stateVectorMonitor = new StateVectorMonitor();
