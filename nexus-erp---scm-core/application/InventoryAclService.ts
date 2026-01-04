
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { causalEngine } from '../core/CausalEngine';
import { StateLog } from '../types';
import { isInventoryBackendEnabled, listInventorySummary } from './services/InventoryApi';

export interface UnifiedInventoryView {
    id: string;
    name: string;
    category: string;
    physicalOnHand: number;
    inTransitQty: number; 
    lockedQty: number;    
    availableToPromise: number;
    totalAssetValue: number;
    surpriseScore: number;
}

export class InventoryAclService {
    
    async getStableInventorySnapshot(): Promise<UnifiedInventoryView[]> {
        if (isInventoryBackendEnabled()) {
            const rows = await listInventorySummary();
            const activeHistory = causalEngine.getPulseHistory();
            return rows.map(row => {
                const skuId = row.skuId;
                const inTransit = this.projectInTransit(skuId, activeHistory);
                const locked = this.projectLocked(skuId, activeHistory);
                const physical = Number(row.totalOnHand || 0);
                const atp = (physical + inTransit) - locked;
                return {
                    id: skuId,
                    name: row.name,
                    category: row.category,
                    physicalOnHand: physical,
                    inTransitQty: inTransit,
                    lockedQty: locked,
                    availableToPromise: atp,
                    totalAssetValue: Number(row.totalValue || 0),
                    surpriseScore: atp < 0 ? 0.9 : 0.05
                };
            });
        }
        const invs = await inventoryRepo.findAll();
        // 🧬 关键点：获取符合当前引擎版本的活动脉冲历史
        const activeHistory = causalEngine.getPulseHistory();
        const currentVersion = causalEngine.activeVersion;

        return invs.map(agg => {
            const skuId = agg.id;

            // 1. 🧬 计算在途 (仅统计当前版本的 OrderApproved 信号)
            // 如果你切换到 V2，由于现有信号都是 @v1，这里的计算结果会立刻归零
            const inTransit = this.projectInTransit(skuId, activeHistory);

            // 2. 🧬 计算锁定 (仅统计当前版本的 PlanningIntent 信号)
            const locked = this.projectLocked(skuId, activeHistory);

            const physical = agg.totalOnHand;
            const atp = (physical + inTransit) - locked;

            return {
                id: skuId,
                name: agg.master.name,
                category: agg.master.category,
                physicalOnHand: physical,
                inTransitQty: inTransit,
                lockedQty: locked,
                availableToPromise: atp,
                totalAssetValue: agg.master.totalValue,
                surpriseScore: atp < 0 ? 0.9 : 0.05
            };
        });
    }

    private projectInTransit(skuId: string, history: StateLog[]): number {
        let total = 0;
        history.forEach(log => {
            // 严格匹配：只有 eventType 符合当前版本的 OrderApproved@v1 或 @v2 才会进入计算
            if (log.eventType.startsWith('OrderApproved') && log.decisionOutput.items) {
                const item = log.decisionOutput.items.find((i: any) => i.skuId === skuId);
                if (item) total += item.qty;
            }
            // 物理入库信号也会冲抵在途
            if (log.eventType.startsWith('PhysicalStockAdjusted') && log.decisionOutput.skuId === skuId) {
                total -= log.decisionOutput.qtyChange;
            }
        });
        return Math.max(0, total);
    }

    private projectLocked(skuId: string, history: StateLog[]): number {
        // 同样，只有当前版本的企划意图才会锁定库存
        return history.some(l => l.eventType.startsWith('PlanningIntentDeclared')) ? 200 : 0;
    }
}

export const inventoryAclService = new InventoryAclService();
