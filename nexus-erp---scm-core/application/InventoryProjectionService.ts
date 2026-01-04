
import { causalEngine } from '../core/CausalEngine';

/**
 * 🛰️ IP-PROC-07: Inventory Projection Assembler (库存投影组装器)
 */
export class InventoryProjectionService {
    
    /**
     * 计算特定 SKU 的在途总量 (In-Transit Position)
     * 数据源：PO 事实脉冲 - 物流到货脉冲
     */
    async getInTransitPosition(skuId: string): Promise<number> {
        const history = causalEngine.getFullHistory();
        let position = 0;

        history.forEach(log => {
            // 1. 采购核准事实 -> 增加在途
            if (log.eventType === 'OrderApproved@v1') {
                const item = log.decisionOutput.items?.find((i: any) => i.skuId === skuId);
                if (item) position += item.qty;
            }

            // 2. 供应商承诺变更事实 -> 修正偏差
            if (log.eventType === 'SupplierCommitmentUpdated@v1') {
                const change = log.decisionOutput.changes?.find((c: any) => c.skuId === skuId);
                if (change) position += change.deltaQty;
            }

            // 3. 物流到货事实 (或 WMS 实绩入库) -> 扣减在途
            if (log.eventType === 'ShipmentArrived@v1' || log.eventType === 'PhysicalStockAdjusted@v1') {
                const inbound = log.decisionOutput.skuId === skuId ? log.decisionOutput.qtyChange : 0;
                position -= inbound;
            }
        });

        return Math.max(0, position);
    }
}

export const inventoryProjectionService = new InventoryProjectionService();
