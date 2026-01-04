
import { ICapability, StateLog, ContextSnapshot } from '../../types';
import { causalEngine } from '../../core/CausalEngine';
import { gateService } from '../GateService';

/**
 * 🟨 SlotDerivationCapability (Gated Attention Version)
 * Input: PlanningIntentDeclared (StateLog)
 * 职责：在 GateService 的“注意力稀疏门”监控下，将战略转化为研发坑位。
 */
export class SlotDerivationCapability implements ICapability<StateLog, void> {
    public readonly id = 'CAP-SLOT-DERIVE';

    async execute(log: StateLog): Promise<void> {
        if (log.eventType !== 'PlanningIntentDeclared') return;

        const { waves, planId } = log.decisionOutput;

        // 1. 构建当前决策的 ContextSnapshot (X)
        // 此处 surpriseBaseline 模拟当前全域的波动程度
        const context: ContextSnapshot = {
            id: `CTX-PLAN-${planId}-${Date.now()}`,
            domainId: 'PLANNING',
            policyVersion: '2025-V1',
            surpriseBaseline: 0.15, // 模拟值，实绩应从 AnalyticsService 获取
            rulesSnapshot: { maxBudgetPerSlot: 500000 },
            timestamp: new Date()
        };

        // 2. 准备所有候选动作 (Y)
        const candidates: any[] = [];
        waves.forEach((wave: any) => {
            wave.quotas.forEach((quota: any) => {
                for (let i = 1; i <= quota.targetSkuCount; i++) {
                    candidates.push({
                        id: `SLOT-${planId}-${wave.waveCode}-${quota.category}-${i}`,
                        type: 'SLOT_DERIVATION',
                        payload: { 
                            category: quota.category, 
                            budgetLimit: quota.budgetLimit / quota.targetSkuCount,
                            version: '2025-V1' // 携带版本信息，防止 Logic Sink
                        }
                    });
                }
            });
        });

        // 3. 执行非线性门控过滤 (Y' = Y ⊙ σ(XW))
        const { selected, trace } = await gateService.evaluate(
            `DEC-SLOT-GEN-${planId}`,
            'PLANNING',
            planId,
            log,
            candidates,
            context
        );

        // 4. 仅发布获准的状态 (Sparse Publishing)
        for (const candidateId of selected) {
            const original = candidates.find(c => c.id === candidateId);
            await causalEngine.publishState({
                id: `SLOT-ST-${Date.now()}-${candidateId}`,
                eventType: 'RndSlotCreated@v1',
                domainId: 'PLANNING',
                traceToken: log.traceToken,
                subjectId: candidateId,
                causalParent: planId,
                triggerEventId: log.id,
                gateTraceId: trace.id, // ⛓️ 关键：保留门控审计链接
                decisionOutput: original.payload,
                confidence: trace.gateScores[candidateId],
                occurredOn: new Date(),
                status: 'COMMITTED'
            });
        }

        console.log(`[GCG] 战略派生完成。通过门控: ${selected.length}, 拦截噪音: ${trace.rejectedIds.length}`);
    }
}

export const slotDerivationCap = new SlotDerivationCapability();
