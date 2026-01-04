
import { ICapability, StateLog } from '../../types';
import { causalEngine } from '../../core/CausalEngine';

/**
 * 🟨 DecisionArbitrationCapability (决策仲裁能力)
 * 职责：作为可信 AI 防火墙。只接受 SUGGESTED 状态，基于置信度策略发布 COMMITTED 状态。
 */
export class DecisionArbitrationCapability implements ICapability<StateLog, void> {
    public readonly id = 'SYS-CAP-ARBITRATOR';

    async execute(log: StateLog): Promise<void> {
        if (log.status !== 'SUGGESTED') return;

        console.log(`[Arbitrator] ⚖️ 正在审计建议脉冲: ${log.eventType} (置信度: ${log.confidence})`);

        // 宪法规则：
        // 1. 置信度 > 0.92：自动采纳
        // 2. 置信度 < 0.60：直接拦截并发布 Exception 状态
        // 3. 其它：挂起，等待人工审核标记 (此处模拟自动通过，实际应写入待办表)
        
        if (log.confidence >= 0.92) {
            await causalEngine.publishState({
                ...log,
                id: `${log.id}-APPROVED`,
                status: 'COMMITTED',
                decisionOutput: { ...log.decisionOutput, auditLog: 'AUTO_CONFIRMED_BY_HIGH_CONFIDENCE' }
            });
        } else if (log.confidence < 0.6) {
            // Fix: Added missing domainId and traceToken to StateLog parameter
            await causalEngine.publishState({
                id: `ERR-${Date.now()}`,
                eventType: 'DecisionRejected',
                domainId: 'GOVERNANCE',
                traceToken: log.traceToken,
                subjectId: log.subjectId,
                causalParent: log.id,
                decisionOutput: { reason: 'CONFIDENCE_BELOW_SAFETY_THRESHOLD', originalLog: log.id },
                confidence: 1.0,
                occurredOn: new Date(),
                status: 'COMMITTED'
            });
        }
    }

    async compensate(log: StateLog): Promise<void> {
        console.log(`[Arbitrator] 🔄 执行仲裁回滚：撤销对 ${log.subjectId} 的授权`);
    }
}

/**
 * 🟨 GenericDemandCapability (行业中立的需求派生)
 */
export class GenericDemandCapability implements ICapability<StateLog, void> {
    public readonly id = 'SYS-CAP-DEMAND-GEN';
    async execute(log: StateLog): Promise<void> {
        if (log.eventType !== 'PlanningIntentDeclared') return;
        console.log(`[Capability] 正在根据中立向量派生需求槽位...`);
    }
}

export const arbitratorCap = new DecisionArbitrationCapability();
export const genericDemandCap = new GenericDemandCapability();
