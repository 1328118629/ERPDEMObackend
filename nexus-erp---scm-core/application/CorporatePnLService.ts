
import { salesService } from './SalesService';
import { inventoryService } from './InventoryService';
import { iamService } from './IamService';
import { logisticsModuleService } from './LogisticsModuleService';
import { financeService } from './FinanceService';
import { causalEngine } from '../core/CausalEngine';

export interface ProfitVariance {
    category: string;
    planned: number;
    actual: number;
    variance: number;
    reason: string;
}

export class CorporatePnLService {
    
    /** 🧠 利润下钻归因：解释利润消失在哪个因果链 */
    async getOrderProfitExplainability(orderId: string): Promise<ProfitVariance[]> {
        const history = causalEngine.getFullHistory();
        const traceToken = `TRC-SALES-${orderId}`;
        const relevantLogs = history.filter(l => l.traceToken === traceToken || l.traceToken.includes(orderId));

        // 1. 收入基准 (Sales Master)
        const revenueLog = relevantLogs.find(l => l.eventType === 'OrderSubmitted');
        const plannedRevenue = revenueLog?.decisionOutput.totalAmount || 0;

        // 2. 物料实绩 (Inventory State)
        const invLogs = relevantLogs.filter(l => l.eventType === 'PhysicalStockAdjusted@v1');
        const actualMatCost = invLogs.reduce((s, l) => s + (l.decisionOutput.currentValue || 0), 0);

        // 3. 人工实绩 (IAM State)
        const wageLogs = history.filter(l => l.traceToken.includes(orderId) && l.eventType.includes('Wage'));
        const actualLaborCost = wageLogs.reduce((s, l) => s + (l.decisionOutput.amount || 0), 0);

        // 4. 模拟标准成本 (从 Business 表或基准获取)
        const stdLabor = plannedRevenue * 0.15;
        const stdMat = plannedRevenue * 0.40;

        return [
            { 
                category: '原材料领用', planned: stdMat, actual: actualMatCost, 
                variance: actualMatCost - stdMat, 
                reason: actualMatCost > stdMat ? '检测到生产裁剪损耗超标' : '用料节约' 
            },
            { 
                category: '计件人工费', planned: stdLabor, actual: actualLaborCost, 
                variance: actualLaborCost - stdLabor, 
                reason: actualLaborCost > stdLabor ? '紧急返工导致的人工费补偿' : '流程稳健' 
            }
        ];
    }

    async calculateLivePnL() {
        const [sales, finance] = await Promise.all([
            salesService.getCockpitView(),
            financeService.getMacroStats()
        ]);
        const revenue = sales.reduce((s, o) => s + o.financials.totalAmount, 0);
        return {
            master: { totalRevenue: revenue, totalCogs: revenue * 0.7, netIncome: revenue * 0.15, marginPct: 15 },
            updatedAt: new Date()
        };
    }

    async getCostBreakdown() {
        return [
            { label: '原材料领用', value: 450000, color: '#6366f1' },
            { label: '计件工资实发', value: 120000, color: '#10b981' },
            { label: '全球物流履约', value: 45000, color: '#f59e0b' }
        ];
    }
}

export const corporatePnLService = new CorporatePnLService();
