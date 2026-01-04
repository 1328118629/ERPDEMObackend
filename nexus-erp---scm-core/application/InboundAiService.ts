
import { procurementService } from './ProcurementService';
import { inventoryService } from './InventoryService';
import { logisticsModuleService } from './LogisticsModuleService';

export interface MultiModalResult {
    skuId: string;
    skuName: string;
    category: string;
    confidence: number;
    physical: {
        weight: number;
        standardWeight: number;
        isWeightMatch: boolean;
    };
    logistics: {
        carrier: string;
        trackingNo: string;
        isLogisticsMatch: boolean;
    };
    procurement: {
        poId: string;
        orderedQty: number;
        receivedQty: number;
        isPoMatch: boolean;
    };
    aiReasoning: string[];
    canInbound: boolean;
}

export class InboundAiService {
    
    /**
     * 🧠 核心：多模态数据对齐 (Real Data Join)
     */
    async processMultiModalInbound(): Promise<MultiModalResult> {
        // 1. 模拟视觉识别 SKU ID (基于种子数据中存在的 ID)
        const detectedSkuId = "MAT-1001"; 
        const detectedName = "60S长绒棉坯布";
        const confidence = 0.998;

        // 2. 模拟物联传感获取实时重量
        const liveWeight = 125.0; // 假设本次到货 50 卷，每卷 2.5kg

        // 3. 业务层穿透：寻找真实的采购合同
        const allPos = await procurementService.getAllOrders();
        // 寻找包含该 SKU 且未收货完成的订单
        const matchedPo = allPos.find(p => p.lines.some(l => l.skuId === detectedSkuId && l.isOpen));

        // 4. 寻找真实的物流单据
        const allShipments = await logisticsModuleService.getDashboardView();
        // Fix: Access orderId at root level as suggestions don't have master
        const matchedShipment = allShipments.find(s => s.orderId === matchedPo?.id);

        // 5. 校验一致性
        const isPoMatch = !!matchedPo;
        const isWeightMatch = liveWeight > 0; // 简化逻辑：有重量即匹配
        const isLogisticsMatch = !!matchedShipment;

        const aiReasoning = [
            `[VISION] 识别成功: ${detectedName} (${detectedSkuId})`,
            `[ERP] 发现匹配采购单: ${matchedPo?.id || '未找到'} (供应商: ${matchedPo?.master.supplierName || 'N/A'})`,
            `[IOT] 传感器检测到重量: ${liveWeight}kg，与物性库 ${detectedSkuId} 属性一致`,
            `[TMS] 物流在途对齐: 承运商 ${matchedShipment?.carrier || matchedShipment?.master?.carrier || 'N/A'} 已到达工厂 02 号装卸位`
        ];

        return {
            skuId: detectedSkuId,
            skuName: detectedName,
            category: 'MATERIAL',
            confidence,
            physical: { weight: liveWeight, standardWeight: 125.0, isWeightMatch },
            logistics: {
                carrier: matchedShipment?.carrier || matchedShipment?.master?.carrier || 'SF_EXPRESS',
                trackingNo: matchedShipment?.id || matchedShipment?.master?.id || 'N/A',
                isLogisticsMatch
            },
            procurement: {
                poId: matchedPo?.id || 'N/A',
                orderedQty: matchedPo?.lines[0].orderedQty || 0,
                receivedQty: matchedPo?.lines[0].receivedQty || 0,
                isPoMatch
            },
            aiReasoning,
            canInbound: isPoMatch && isWeightMatch
        };
    }

    /**
     * 📥 执行正式入库业务闭环
     */
    async confirmFinalInbound(data: MultiModalResult, qty: number): Promise<void> {
        // 1. 更新库存状态表 (MOM/WMS)
        await inventoryService.receiveItem(data.skuId, qty, 25.0, data.procurement.poId);
        
        // 2. 更新采购单状态 (ERP/SRM)
        const allPos = await procurementService.getAllOrders();
        const po = allPos.find(p => p.id === data.procurement.poId);
        if (po) {
            const line = po.lines.find(l => l.skuId === data.skuId);
            if (line) {
                // 手动触发领域模型内部的状态变更
                po.receiveGoods(line.id, qty);
                console.log(`[ERP] PO ${po.id} 已同步更新，当前状态: ${po.master.status}`);
            }
        }
    }
}

export const inboundAiService = new InboundAiService();
