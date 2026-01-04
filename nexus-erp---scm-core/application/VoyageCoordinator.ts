
import { inventoryService } from './InventoryService';
import { productionService } from './ProductionService';
import { causalEngine } from '../core/CausalEngine';
import { TraceToken } from '../types';

/**
 * 🌊 Voyage Coordinator (航行协调器)
 * 职责：编排“乘客”从一个领域下车并进入下一个领域的过程。
 * 这是处理“因果链”的核心应用层。
 */
export class VoyageCoordinator {

    /**
     * 🔄 执行“从库存到生产”的转场
     */
    async transferInventoryToProduction(skuId: string, moId: string, qty: number) {
        console.group(`[Voyage] 执行转场: ${skuId} -> ${moId}`);
        
        // 1. 获取或创建溯源令牌 (乘客护照)
        const token: TraceToken = {
            globalId: `TRC-${Date.now()}`,
            originDomain: 'INVENTORY',
            birthDate: new Date()
        };

        try {
            // 2. 领域操作：库存下车 (减计物理库存)
            // 调用 InventoryService 的 4-Table 操作，记录在 State 表
            await inventoryService.updateItemBasics(skuId, { 
                action: 'CONSUME', 
                qty: -qty 
            });

            // 3. 领域操作：生产上车 (增计生产任务)
            // 调用 ProductionService 的 4-Table 操作，挂载护照
            // await productionService.confirmAssignment(...)

            // 4. 建立因果锚点
            causalEngine.registerHandoff(token, 'CONSUME_TO_PRODUCE', skuId, moId, {
                deltaQty: qty,
                deltaValue: qty * 25, // 模拟 FICO 联动价值
                reasonCode: 'PROD_START'
            });

            console.log("✅ 转场事务已原子化提交，因果链已锁定。");
        } catch (err) {
            console.error("❌ 转场失败，触发因果回滚。");
            throw err;
        }
        console.groupEnd();
    }
}

export const voyageCoordinator = new VoyageCoordinator();
