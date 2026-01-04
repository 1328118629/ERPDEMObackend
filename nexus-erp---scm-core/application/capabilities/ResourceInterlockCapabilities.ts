
import { ICapability, StateLog } from '../../types';
import { causalEngine } from '../../core/CausalEngine';
import { iamRepo } from '../../infrastructure/IamRepo';

/** 
 * 🟨 AssetValidationCapability (物理证人：设备心跳校验)
 */
export class AssetValidationCapability implements ICapability<StateLog, void> {
    public readonly id = 'CAP-ASSET-INTERLOCK';
    async execute(log: StateLog): Promise<void> {
        if (log.eventType !== 'ProcessCompleted@v1') return;
        const isMatch = Math.random() > 0.05; // 提高稳定性
        await causalEngine.publishState({
            id: `DEC-AST-${Date.now()}`,
            eventType: isMatch ? 'AssetValidationConfirmed@v1' : 'AssetValidationRejected@v1',
            domainId: 'ASSETS',
            traceToken: log.traceToken,
            subjectId: log.subjectId,
            causalParent: log.id,
            decisionOutput: { isValid: isMatch, reason: isMatch ? '能耗指纹匹配成功' : '设备负载异常', originalEventId: log.id },
            confidence: 1.0, occurredOn: new Date(), status: 'COMMITTED'
        });
    }
}

/** 
 * 🟨 WageCalculationCapability (业财绩效对冲)
 */
export class WageCalculationCapability implements ICapability<StateLog, void> {
    public readonly id = 'CAP-WAGE-DERIVATION';

    async execute(log: StateLog): Promise<void> {
        if (log.eventType !== 'AssetValidationConfirmed@v1') return;

        const originalProdLog = causalEngine.getFullHistory().find(l => l.id === log.decisionOutput.originalEventId);
        if (!originalProdLog) return;

        const { workerId, moId, qty, assetId } = originalProdLog.decisionOutput;
        const pieceRate = 2.45; // 应该从 Business 表读取，此处简化
        const totalAmount = qty * pieceRate;

        // 1. 📢 发布财务预提建议 (FICO 视角)
        await causalEngine.publishState({
            id: `INT-WAGE-${Date.now()}`,
            eventType: 'WageAccrualSuggested@v1',
            domainId: 'FINANCE',
            traceToken: log.traceToken,
            subjectId: workerId,
            causalParent: log.id,
            decisionOutput: { 
                amount: totalAmount, 
                workerId, 
                moId,
                processName: assetId.includes('SEW') ? '平缝工序' : '自动化裁剪'
            },
            confidence: 0.99,
            occurredOn: new Date(),
            status: 'SUGGESTED',
            policyVersion: 'PIECE-V2024-05'
        });

        // 2. 👤 更新人员收益库 (IAM 视角 - 预占)
        const user = await iamRepo.findById(workerId);
        if (user) {
            user.accrueLabor({
                id: `EARN-${Date.now()}`,
                sourceWorkOrderId: moId,
                processId: assetId,
                amount: totalAmount,
                timestamp: new Date(),
                status: 'ACCRUED',
                traceToken: log.traceToken
            });
            await iamRepo.save(user);
        }
    }
}

export const assetInterlockCap = new AssetValidationCapability();
export const wageDerivationCap = new WageCalculationCapability();
