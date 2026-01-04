
import { GateTrace, ContextSnapshot, StateLog } from '../types';
import { causalEngine } from '../core/CausalEngine';

/**
 * ⛩️ GateService - 逻辑门控中心 (V2.5 - Gated Attention 增强版)
 * 参考论文：arXiv:2505.06708v1
 * 核心演进：从简单的布尔拦截转向基于 Sigmoid 的非线性概率调制 (Y' = Y ⊙ σ(XW))
 */
export class GateService {
    private static instance: GateService;
    private traceLog: GateTrace[] = [];

    public static getInstance() {
        if (!this.instance) this.instance = new GateService();
        return this.instance;
    }

    private sigmoid(x: number): number {
        return 1 / (1 + Math.exp(-x));
    }

    /**
     * 🧠 决策放行评估 (Non-Linear Gating)
     * 对应论文：引入非线性破除低秩映射瓶颈，消除逻辑汇聚（Logic Sink）
     */
    public async evaluate(
        decisionId: string,
        domainId: string,
        masterId: string,
        triggerEvent: StateLog,
        candidates: { id: string, type: string, payload: any }[],
        context: ContextSnapshot
    ): Promise<{ selected: string[], trace: GateTrace }> {
        
        const gateScores: Record<string, number> = {};
        const rejectionReasons: Record<string, string> = {};
        
        // 1. 计算上下文权重 (X): 惊奇值越高，门控越收窄 (Sparsity)
        const surprisePenalty = context.surpriseBaseline * 10; // 将 0-1 惊奇值映射到非线性惩罚空间
        
        // 2. 模拟权重矩阵 (W): 针对不同业务类型的硬编码策略
        const domainGain = domainId === 'PLANNING' ? 1.2 : 1.0;

        candidates.forEach(c => {
            // 3. 计算 Logit: 基础得分 - 惊奇惩罚 + 领域增益
            let logit = 2.0 - surprisePenalty; 

            // 特异性过滤：版本隔离 (消除 Sink)
            if (c.payload.version && c.payload.version !== context.policyVersion) {
                logit -= 10.0; // 极低 Logit 确保无法通过
                rejectionReasons[c.id] = "VERSION_DRIFT_SINK";
            }

            // 业务约束：预算超支抑制
            if (c.type === 'SLOT_DERIVATION' && c.payload.budgetLimit > (context.rulesSnapshot.maxBudgetPerSlot || 500000)) {
                logit -= 3.0;
                rejectionReasons[c.id] = "EXCEEDS_SINGLE_SLOT_CAP";
            }

            // ⚡ 核心：应用 Sigmoid 激活
            const score = this.sigmoid(logit * domainGain);
            gateScores[c.id] = parseFloat(score.toFixed(4));
        });

        const selectedIds = candidates
            .filter(c => gateScores[c.id] > 0.5) // 0.5 作为硬性放行阈值
            .map(c => c.id);
            
        const rejectedIds = candidates
            .filter(c => gateScores[c.id] <= 0.5)
            .map(c => c.id);

        const trace: GateTrace = {
            id: `GT-${Date.now()}-${Math.random().toString(36).substring(7)}`,
            decisionId,
            domainId,
            masterId,
            triggerEventId: triggerEvent.id,
            contextSnapshotId: context.id,
            candidates,
            gateScores,
            selectedIds,
            rejectedIds,
            rejectionReasons,
            occurredOn: new Date()
        };

        this.traceLog.push(trace);
        
        // 异步注册门控脉冲以便审计
        await causalEngine.publishState({
            id: `PULSE-GATE-${Date.now()}`,
            eventType: 'GovernanceGateTraceLogged@v1',
            domainId: 'GOVERNANCE',
            traceToken: triggerEvent.traceToken,
            subjectId: decisionId,
            decisionOutput: { traceId: trace.id, passRate: selectedIds.length / candidates.length },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED'
        });

        return { selected: selectedIds, trace };
    }

    public getTrace(id: string) { return this.traceLog.find(t => t.id === id); }
    public getAllTraces() { return [...this.traceLog]; }
}

export const gateService = GateService.getInstance();
