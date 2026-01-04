
import { PlanningAggregate } from '../domains/planning/domain';
import { planningRepo } from '../infrastructure/PlanningRepo';
import { causalEngine } from '../core/CausalEngine';
import { genericDemandCap } from './capabilities/GlobalSystemCapabilities';

/**
 * 🎯 PlanningService - 战略生产者
 */
export class PlanningService {
    constructor() {
        causalEngine.registerCapability(genericDemandCap, ['PlanningIntentDeclared']);
    }

    async getActivePlan(): Promise<PlanningAggregate | null> {
        return await planningRepo.findActive();
    }

    /**
     * 🚀 单一发布锚点：发布企划
     * 消除 ProducerGap: PlanningIntentDeclared
     */
    async publishAndDerive(planId: string): Promise<void> {
        const plan = await planningRepo.findActive();
        if (!plan) return;
        
        // 1. 领域模型更新 (B 表)
        plan.publish();
        await planningRepo.save(plan);

        // 2. 📢 宪法通道广播 (S 表)
        // 符合 ProtocolRegistry 要求的 minimalPayloadKeys: ['planId', 'totalBudget']
        // Fix: Added missing domainId and traceToken to StateLog parameter
        const result = await causalEngine.publishState({
            id: `PLAN-PUB-${Date.now()}`,
            eventType: 'PlanningIntentDeclared',
            domainId: 'PLANNING',
            traceToken: `TRC-PLAN-${planId}-${Date.now()}`,
            subjectId: planId,
            decisionOutput: {
                planId: plan.id, // 👈 补全契约字段
                totalBudget: plan.master.totalBudget,
                waves: plan.waves // 供下游能力解析
            },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED'
        });

        if (result.status === 'ACCEPTED') {
            console.log(`[Planning] 战略意图已广播，因果链已激活。`);
        }
    }

    async executeStrategicResearch(planId: string) {
        const plan = await planningRepo.findActive();
        if (plan) {
            plan.applyResearch([
                { source: 'WGSN', content: '金属感面料趋势', confidence: 0.9, impactCategory: '上装', sentiment: 'HOT' }
            ], "建议增加快反备料预算。");
            await planningRepo.save(plan);
        }
    }
}

export const planningService = new PlanningService();
