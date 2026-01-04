
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { procurementRepo } from '../infrastructure/ProcurementRepo';
import { supplierRepo } from '../infrastructure/SupplierRepo';
import { causalEngine } from '../core/CausalEngine';
import { ProcurementAggregate, ProcurementMaster, ProcurementLineItem } from '../domains/procurement/domain';

/**
 * 🌀 Simulation Service (仿真与因果铸造)
 * 职责：作为“上帝模式”指令集，手动绕过常规流程创建闭合的因果事实链。
 */
export class SimulationService {
    
    /**
     * ⚡ 核心指令：一键铸造全域因果事实 (Indexed Genesis)
     * 用于处理“物理实物已到但单据缺失”的极端场景。
     */
    async createUnifiedChain(data: {
        supplierId: string;
        skuId: string;
        amount: number;
        qty: number;
        reason: string;
        operator: string;
    }): Promise<string> {
        const traceToken = `GENESIS-${Date.now()}`;
        const timestamp = new Date();

        // 1. 🔍 真实数据索引：从主档获取详情
        const supplier = await supplierRepo.findById(data.supplierId);
        const skuItem = await inventoryRepo.findById(data.skuId);
        
        if (!supplier || !skuItem) {
            throw new Error(`[Genesis] 索引失效：供应商或物料 ID 不存在 (SUP: ${data.supplierId}, SKU: ${data.skuId})`);
        }

        // 2. 🛒 生产正式采购合同 (SRM/PROC Domain)
        const poId = `PO-GEN-${Date.now().toString().slice(-6)}`;
        const poMaster = new ProcurementMaster(
            poId, supplier.id, supplier.master.name, data.amount, 'CNY', 
            'APPROVED', 'UNPAID', timestamp, new Date(timestamp.getTime() + 86400000 * 7)
        );
        const poLines = [
            new ProcurementLineItem(
                `L1-${poId}`, 
                skuItem.id, 
                skuItem.master.name, 
                data.qty, 
                0, 
                data.amount / (data.qty || 1)
            )
        ];
        const poAgg = new ProcurementAggregate(poMaster, poLines, [], null);
        await procurementRepo.save(poAgg);

        // 3. 💰 发布财务预提脉冲 (FICO Domain)
        await causalEngine.publishState({
            id: `PULSE-GEN-FIN-${Date.now()}`,
            eventType: 'APAccrualSuggested@v1',
            domainId: 'FINANCE',
            traceToken: traceToken,
            subjectId: poId,
            decisionOutput: { 
                amount: data.amount, 
                reason: `Genesis Indexing: ${data.reason}`,
                operator: data.operator,
                indexedSku: skuItem.master.name,
                indexedVendor: supplier.master.name
            },
            confidence: 1.0,
            occurredOn: timestamp,
            status: 'COMMITTED'
        });

        // 4. 📢 锚定全域因果存证 (Governance)
        await causalEngine.publishState({
            id: `GENESIS-LOG-${Date.now()}`,
            eventType: 'CausalGenesisCreated@v1',
            domainId: 'GOVERNANCE',
            traceToken: traceToken,
            subjectId: traceToken,
            decisionOutput: { 
                ...data, 
                poId, 
                supplierName: supplier.master.name,
                skuName: skuItem.master.name,
                genesisHash: `GEN_0x${Math.random().toString(16).slice(2)}`
            },
            confidence: 1.0,
            occurredOn: timestamp,
            status: 'COMMITTED'
        });

        console.log(`[Genesis] 因果链已固化并注入 4-Table 结构: ${traceToken}`);
        return traceToken;
    }
}

export const simulationService = new SimulationService();
