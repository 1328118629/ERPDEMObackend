
import { inventoryService } from './InventoryService';
import { procurementService } from './ProcurementService';
import { productionService } from './ProductionService';
import { salesService } from './SalesService';
import { supplierRepo } from '../infrastructure/SupplierRepo';

export interface ProbeRequest {
    text?: string;
    imageBlob?: string; 
}

export interface SkuSearchResult {
    id: string;
    name: string;
    category: string;
    onHand: number;
    financeContext: string; 
    matchReason: string;    
    matchSource: 'MASTER' | 'BUSINESS' | 'EXTENSION' | 'SRM' | 'VISION' | 'PRODUCTION' | 'PROCUREMENT';
}

export interface LifecycleMilestone {
    id: string;
    domain: string;
    event: string;
    timestamp: Date;
    actor: string;
    description: string;
    impactValue?: string;
    status: 'COMPLETED' | 'WARNING' | 'INFO';
    linkId: string;
}

export interface SkuDigitalPulse {
    skuId: string;
    name: string;
    category: string;
    currentStock: number;
    timeline: LifecycleMilestone[];
    summary: { totalLeadTime: number; qualityPassRate: number; economicValue: number; };
}

export class LifecycleProbeService {
    
    async searchSkus(request: ProbeRequest): Promise<SkuSearchResult[]> {
        const query = request.text?.toUpperCase() || '';
        if (!query && !request.imageBlob) return [];

        const [invItems, allSuppliers, poItems, moItems, soRows] = await Promise.all([
            inventoryService.getAllItems(),
            supplierRepo.findAll(),
            procurementService.getAllOrders(),
            productionService.getAllOrdersRaw(),
            salesService.getCockpitView()
        ]);

        const results = new Map<string, SkuSearchResult>();

        const matchedSuppliers = allSuppliers.filter(s => 
            s.master.name.toUpperCase().includes(query) || s.id.toUpperCase().includes(query)
        );

        invItems.forEach(agg => {
            let matched = false;
            let reason = '';
            let source: SkuSearchResult['matchSource'] = 'MASTER';

            if (agg.id.includes(query) || agg.master.name.toUpperCase().includes(query)) {
                matched = true;
                reason = '匹配物料主档';
            }

            const isExtMatch = Object.values(agg.extension.specs || {}).some((v: any) => v?.toString().toUpperCase().includes(query));
            if (!matched && isExtMatch) {
                matched = true;
                reason = '匹配扩展属性';
                source = 'EXTENSION';
            }

            if (!matched && matchedSuppliers.length > 0) {
                const isSrmMatch = matchedSuppliers.some(s => 
                    agg.master.name.toUpperCase().includes(s.master.logoInitials.toUpperCase()) || 
                    agg.master.name.toUpperCase().includes(s.master.name.toUpperCase())
                );
                if (isSrmMatch) {
                    matched = true;
                    reason = '关联供应商';
                    source = 'PROCUREMENT';
                }
            }

            const salesMatch = soRows.find(so => 
                so.id.includes(query) || 
                so.productSummary.toUpperCase().includes(query)
            );
            if (!matched && salesMatch && (salesMatch.productSummary.toUpperCase().includes(agg.master.name.toUpperCase()) || agg.id === 'MAT-1002')) {
                matched = true;
                reason = `匹配销售订单行: ${salesMatch.id}`;
                source = 'BUSINESS';
            }

            const prodMatch = moItems.find(mo => 
                mo.master.skuId === agg.id && 
                (mo.master.productName.toUpperCase().includes(query) || mo.id.includes(query))
            );
            if (!matched && prodMatch) {
                matched = true;
                reason = `匹配生产任务: ${prodMatch.master.productName}`;
                source = 'PRODUCTION';
            }

            if (matched) {
                results.set(agg.id, {
                    id: agg.id,
                    name: agg.master.name,
                    category: agg.master.category,
                    onHand: agg.totalOnHand,
                    financeContext: `资产价值: ¥${agg.master.totalValue.toLocaleString()}`,
                    matchReason: reason,
                    matchSource: source
                });
            }
        });

        return Array.from(results.values()).slice(0, 10);
    }
    
    async probeSku(skuId: string): Promise<SkuDigitalPulse | null> {
        const allInv = await inventoryService.getAllItems();
        const targetAgg = allInv.find(i => i.id === skuId || i.master.name.includes(skuId));
        if (!targetAgg) return null;

        const timeline: LifecycleMilestone[] = [];
        const realId = targetAgg.id;

        const [pos, mos] = await Promise.all([
            procurementService.getAllOrders(),
            productionService.getAllOrdersRaw()
        ]);

        pos.forEach(p => {
            const line = p.lines.find(l => l.skuId === realId);
            if (line) {
                timeline.push({
                    id: `P-${p.id}`, domain: 'PROCUREMENT', event: '签署采购合同',
                    timestamp: p.master.orderDate, actor: '采购中心',
                    description: `向供应商 ${p.master.supplierName} 下达指令，单价 ¥${line.unitPrice}`,
                    impactValue: `-¥${(line.orderedQty * line.unitPrice).toLocaleString()}`,
                    status: 'COMPLETED', linkId: p.id
                });
            }
        });

        mos.forEach(m => {
            if (m.master.skuId === realId && m.master.scheduleStart) {
                timeline.push({
                    id: `M-${m.id}`, domain: 'PRODUCTION', event: '生产排产确认',
                    timestamp: m.master.scheduleStart, actor: m.assignedWorkerId || 'APS算法',
                    description: `指派机器工位: ${m.assignedMachineId || '未指派'}`,
                    status: 'COMPLETED', linkId: m.id
                });
            }
        });

        targetAgg.movements.forEach(m => {
            timeline.push({
                id: m.id, domain: 'INVENTORY', event: m.type === 'INBOUND_PO' ? '收货入库' : '库存异动',
                timestamp: m.timestamp, actor: m.actor,
                description: `${m.remark}，数量: ${m.quantity}`,
                impactValue: m.totalValueChange !== 0 ? `${m.totalValueChange > 0 ? '+' : ''}¥${m.totalValueChange.toLocaleString()}` : undefined,
                status: 'COMPLETED', linkId: m.referenceId
            });
        });

        timeline.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

        return {
            skuId: realId, name: targetAgg.master.name, category: targetAgg.master.category,
            currentStock: targetAgg.totalOnHand, timeline,
            summary: { totalLeadTime: 14, qualityPassRate: 99.7, economicValue: timeline.length * 1800 }
        };
    }
}

export const lifecycleProbeService = new LifecycleProbeService();
