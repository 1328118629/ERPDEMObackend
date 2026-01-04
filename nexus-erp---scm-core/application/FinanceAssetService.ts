
import { 
    FinancialAssetAggregate, FinancialAssetMaster, SettlementPolicy, 
    AuditExtension, FinancialAssetCategory, FinancialAssetStatus 
} from '../domains/finance/domain';
import { financeRepo } from '../infrastructure/FinanceRepo';
import { causalEngine } from '../core/CausalEngine';

/**
 * 🏺 Finance Asset Service (财务资产库管理)
 * 职责：负责财务资产的全生命周期留存、价值重估与物理摆放。
 */
export class FinanceAssetService {
    
    /**
     * 🏺 核心：将意图铸造为资产 (Mint Intent into Asset)
     */
    async mintAssetFromLog(logId: string): Promise<string> {
        const log = causalEngine.getFullHistory().find(l => l.id === logId);
        if (!log) throw new Error("Log not found");

        const category = this.mapLogToCategory(log.eventType);
        const assetId = `${category.split('_')[0]}-${Date.now().toString().slice(-6)}`;
        
        // 1. 创建 Master
        const master = new FinancialAssetMaster(
            assetId,
            category,
            'CONFIRMED',
            log.decisionOutput.amount || 0,
            'CNY',
            log.decisionOutput.vendorId || log.decisionOutput.workerId || log.subjectId,
            new Date(),
            new Date(),
            log.traceToken
        );

        // 2. 创建 Strategy (Business)
        const policy = new SettlementPolicy(
            assetId,
            "NET-30",
            new Date(Date.now() + 86400000 * 30)
        );

        // 3. 创建 Audit Context (Extension)
        const audit = new AuditExtension(
            assetId,
            1 - log.confidence,
            [log.id, ...(log.causalParent ? [log.causalParent] : [])],
            "基于全域因果链自动确权。"
        );

        const agg = new FinancialAssetAggregate(master, policy, [], audit);
        await financeRepo.saveAsset(agg);

        console.log(`[Finance Vault] 资产已固化入库: ${assetId} (Token: ${log.traceToken})`);
        return assetId;
    }

    async getVaultOverview(): Promise<any[]> {
        const assets = await financeRepo.findAllAssets();
        return assets.map(agg => ({
            id: agg.id,
            category: agg.master.category,
            status: agg.master.status,
            amount: agg.master.totalAmount,
            remaining: agg.remainingAmount,
            dueDate: agg.policy.dueDate.toLocaleDateString(),
            traceToken: agg.master.traceToken,
            surprise: agg.audit.surpriseScore,
            evidenceCount: agg.audit.evidenceLinks.length
        }));
    }

    private mapLogToCategory(eventType: string): FinancialAssetCategory {
        if (eventType.includes('Revenue')) return 'SALES_REVENUE';
        if (eventType.includes('AP')) return 'TRADE_PAYABLE';
        if (eventType.includes('Wage')) return 'ACCRUED_WAGE';
        return 'TAX_PROVISION';
    }
}

export const financeAssetService = new FinanceAssetService();
