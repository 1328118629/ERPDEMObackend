
import { inventoryService } from './InventoryService';
import { procurementService } from './ProcurementService';
import { productionService } from './ProductionService';
import { salesService } from './SalesService';
import { designService } from './DesignService';
import { financeService } from './FinanceService';

export interface IdentityPassport {
    id: string;
    name: string;
    born: Date;
    status: string;
    category: string;
    domains: {
        design?: any;
        supply?: any;
        inventory?: any;
        production?: any;
        finance?: any;
    };
    totalEconomicValue: number;
    surpriseHistory: number;
}

export class IdentityVaultService {
    
    /**
     * 🧬 穿透全域聚合一个 SKU 的完整基因
     */
    async getIdentityPassport(skuId: string): Promise<IdentityPassport | null> {
        const [invs, pos, mos, sales, designs] = await Promise.all([
            inventoryService.getAllItems(),
            procurementService.getAllOrders(),
            productionService.getAllOrdersRaw(),
            salesService.getCockpitView(),
            designService.getMatrix()
        ]);

        const masterInv = invs.find(i => i.id === skuId);
        const designData = designs.find(d => d.id === skuId || d.master.name.includes(skuId));
        
        if (!masterInv && !designData) return null;

        const relatedPos = pos.filter(p => p.lines.some(l => l.skuId === skuId));
        const relatedMos = mos.filter(m => m.master.skuId === skuId);
        const relatedSales = sales.filter(s => s.productSummary.includes(skuId));

        return {
            id: skuId,
            name: masterInv?.master.name || designData?.master.name || '未知资产',
            born: designData?.master.createdAt || new Date(),
            status: masterInv?.master.updatedAt ? 'ACTIVE' : 'IDEATION',
            category: masterInv?.master.category || 'TBD',
            domains: {
                design: designData ? { version: 'V1.2', smv: designData.techPack.totalSmv } : null,
                supply: { poCount: relatedPos.length, lastPrice: relatedPos[0]?.lines[0].unitPrice || 0 },
                inventory: masterInv ? { onHand: masterInv.totalOnHand, bin: masterInv.stocks[0]?.binLocation } : null,
                production: { moCount: relatedMos.length, activeWip: relatedMos.filter(m => m.master.status !== 'COMPLETED').length },
                finance: { totalRevenue: relatedSales.reduce((a, b) => a + b.financials.totalAmount, 0) }
            },
            totalEconomicValue: relatedSales.reduce((a, b) => a + b.financials.totalAmount, 0),
            surpriseHistory: masterInv?.extension.abcClass === 'A' ? 0.05 : 0.45
        };
    }

    /**
     * 🗄️ 获取全量 ID 列表（去重聚合）
     */
    async getAllIdentities(): Promise<Partial<IdentityPassport>[]> {
        const invs = await inventoryService.getAllItems();
        return invs.map(i => ({
            id: i.id,
            name: i.master.name,
            category: i.master.category,
            status: 'REGISTERED',
            totalEconomicValue: i.master.totalValue
        }));
    }
}

export const identityVaultService = new IdentityVaultService();
