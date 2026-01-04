
import { procurementService } from './ProcurementService';
import { logisticsModuleService } from './LogisticsModuleService';
import { inventoryService } from './InventoryService';
import { productionService } from './ProductionService';
import { salesService } from './SalesService';
import { financeService } from './FinanceService';

export interface ScmExecutionRow {
    poId: string;
    supplierName: string;
    amount: number;
    currency: string;
    status: string;
    hasShipment: boolean;
    trackingId?: string;
    carrier?: string;
    logisticsStatus?: string;
    eta?: string;
    isException: boolean;
    actionLabel: string;
}

export interface ScmKpi {
    openOrders: number;
    inTransit: number;
    networkRisks: number;
    freightSpend: number;
    assetTurnover: number; 
    outsourcingRatio: number; 
}

export interface DefenseLineData {
    line1_forecastAccuracy: number; 
    line2_safetyStockCoverage: number; 
    line3_expediteRatio: number; 
}

export interface MakeOrBuyAnalysis {
    skuId: string;
    skuName: string;
    internalCost: number; 
    externalCost: number; 
    recommendation: 'MAKE' | 'BUY';
    reason: string; 
}

/**
 * 🎼 供应链战略指挥大脑 (The Integrated Controller)
 * 职责：穿透底层 4-Table 结构，实现实绩数据对齐与战略决策仿真
 */
export class SupplyChainService {
    
    /**
     * 📊 动态 KPI 核算
     */
    async getKPIs(): Promise<ScmKpi> {
        // 1. 并发获取多域数据快照
        const [invItems, salesRows, shipments, pos] = await Promise.all([
            inventoryService.getFullInventoryView(),
            salesService.getCockpitView(),
            logisticsModuleService.getDashboardView(),
            procurementService.getAllOrders()
        ]);

        // 2. 计算资产周转率 (销售额 / 平均库存价值)
        const totalRevenue = salesRows.reduce((sum, s) => sum + s.financials.totalAmount, 0);
        const totalInvValue = invItems.reduce((sum, i) => sum + i.financials.totalValue, 0);
        const turnover = totalInvValue > 0 ? (totalRevenue / totalInvValue) : 0;

        // 3. 计算外包比例 (采购总额 / 销售总额)
        const totalPoAmount = pos.reduce((sum, p) => sum + p.master.totalAmount, 0);
        const outsourcingRatio = totalRevenue > 0 ? (totalPoAmount / totalRevenue) : 0;

        // 4. 计算运费开支 (从物流模块获取)
        // Fix: Use estimatedCost at root level as suggestions don't have a master property
        const freightSpend = shipments.reduce((sum, s) => sum + (s.estimatedCost || 0), 0);

        return {
            openOrders: salesRows.filter(s => ['AUDITED', 'PROTOTYPING', 'MASS_PRODUCTION'].includes(s.fulfillment.status)).length,
            inTransit: shipments.filter(s => (s.master?.status === 'IN_TRANSIT') || (s.status === 'IN_TRANSIT')).length,
            networkRisks: invItems.filter(i => i.pipeline.available < 0).length,
            freightSpend,
            assetTurnover: parseFloat(turnover.toFixed(1)),
            outsourcingRatio: parseFloat(outsourcingRatio.toFixed(2))
        };
    }

    /**
     * 🛡️ 三道防线实时评估
     */
    async getDefenseMetrics(): Promise<DefenseLineData> {
        const [invItems, prodCtx] = await Promise.all([
            inventoryService.getFullInventoryView(),
            productionService.getQuadContext()
        ]);

        // Line 1: 需求预测准确率 (基于物料可用性与库存水位的满足程度)
        const healthySkus = invItems.filter(i => i.pipeline.available > 0).length;
        const line1 = (healthySkus / (invItems.length || 1)) * 100;

        // Line 2: 安全库存覆盖率 (可用库存 > 安全水位)
        const overSafety = invItems.filter(i => i.pipeline.available >= (i.minStockLevel || 100)).length;
        const line2 = (overSafety / (invItems.length || 1)) * 100;

        // Line 3: 交付敏捷度 (通过分析生产领域的惊奇值：人工强行排产率)
        const totalMOs = prodCtx.aggregates.length;
        const interventionMOs = prodCtx.aggregates.filter((a: any) => 
            a.state.some((s: any) => s.event === 'MANUAL_INTERVENTION_OVERRIDE')
        ).length;
        // 惊奇值越高，说明被动“赶工”越多，虽然这提高了紧急响应度，但也反映了计划的脆弱性
        const line3 = totalMOs > 0 ? (interventionMOs / totalMOs) * 100 : 5;

        return {
            line1_forecastAccuracy: parseFloat(line1.toFixed(1)),
            line2_safetyStockCoverage: parseFloat(line2.toFixed(1)),
            line3_expediteRatio: parseFloat(line3.toFixed(1))
        };
    }

    /**
     * 🏭 TCO 自制与外包决策矩阵
     */
    async getMakeVsBuyAnalysis(): Promise<MakeOrBuyAnalysis[]> {
        const [invItems, pos] = await Promise.all([
            inventoryService.getFullInventoryView(),
            procurementService.getAllOrders()
        ]);

        // 筛选出成品或核心半成品进行分析
        return invItems.slice(0, 5).map(item => {
            const internalCost = item.biz.costPrice;
            
            // 尝试寻找历史采购单中的外部报价，如果没有，则模拟 1.15x 市场价
            const matchedPoLine = pos.flatMap(p => p.lines).find(l => l.skuId === item.id);
            const externalCost = matchedPoLine ? matchedPoLine.unitPrice : internalCost * 1.15;

            // 决策逻辑：
            // 1. 如果是 A 类核心物资，强制自制 (MAKE)
            // 2. 如果外部成本 < 内部成本 * 1.05，且非核心物资，建议外包 (BUY)
            const isCore = item.abcClass === 'A';
            const costSaving = (internalCost - externalCost) / internalCost;
            
            let recommendation: 'MAKE' | 'BUY' = isCore ? 'MAKE' : (costSaving > 0.05 ? 'BUY' : 'MAKE');
            let reason = isCore 
                ? "核心 A 类资产：保留核心工艺能力，防止供应链技术流失。" 
                : (recommendation === 'BUY' ? `外部报价优惠 ${ (costSaving*100).toFixed(1) }%，释放产能至高毛利订单。` : "内部成本更优：当前产能利用率充足。");

            return {
                skuId: item.id,
                skuName: item.name,
                internalCost,
                externalCost,
                recommendation,
                reason
            };
        });
    }

    /**
     * 🚚 采购与物流联动执行视图
     */
    async getExecutionView(): Promise<ScmExecutionRow[]> {
        const [orders, shipments] = await Promise.all([
            procurementService.getAllOrders(),
            logisticsModuleService.getDashboardView()
        ]);

        return orders.map(po => {
            // Fix: Access orderId at root level as suggestions don't have master
            const linkedShipment = shipments.find(s => s.orderId === po.id);
            return {
                poId: po.id,
                supplierName: po.master.supplierName,
                amount: po.master.totalAmount,
                currency: po.master.currency,
                status: po.master.status,
                hasShipment: !!linkedShipment,
                trackingId: linkedShipment?.id,
                carrier: linkedShipment?.carrier,
                logisticsStatus: linkedShipment?.status || linkedShipment?.master?.status,
                eta: linkedShipment?.eta ? new Date(linkedShipment.eta).toLocaleDateString() : undefined,
                isException: linkedShipment?.status === 'EXCEPTION' || linkedShipment?.master?.status === 'EXCEPTION',
                actionLabel: po.master.status === 'SUBMITTED' ? 'Approval pending' : 'Details'
            };
        });
    }
}

export const supplyChainService = new SupplyChainService();
