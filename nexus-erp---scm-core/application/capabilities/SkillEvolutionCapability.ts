
import { ICapability, StateLog } from '../../types';
import { causalEngine } from '../../core/CausalEngine';

/** 
 * 🟨 SkillEvolutionCapability (IP-IAM-01)
 * 监听: ProcessCompleted@v1
 * 职责: 将生产实绩转化为人力资产增值向量 (不改工资)
 */
export class SkillEvolutionCapability implements ICapability<StateLog, void> {
    public readonly id = 'CAP-SKILL-PULSE';

    async execute(log: StateLog): Promise<void> {
        if (log.eventType !== 'ProcessCompleted@v1') return;

        const { workerId, assetId, qty, fpy } = log.decisionOutput;
        console.log(`[Capability] 正在解析技艺演进: 员工 ${workerId} 在设备 ${assetId} 上完成产出`);

        // 发布技能演进事实
        await causalEngine.publishState({
            id: `ST-IAM-SKILL-${Date.now()}`,
            eventType: 'SkillPulseRecorded@v1',
            domainId: 'IAM',
            traceToken: log.traceToken, // 🧬 继承生产链路因果基因
            subjectId: workerId,
            causalParent: log.id,
            decisionOutput: {
                workerId,
                skillTag: assetId.includes('SEW') ? 'SEWING_A' : 'GENERAL_PROD',
                expDelta: Math.floor(qty * fpy * 1.2),
                verifiedBy: 'MOM_IOT_PULSE'
            },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED'
        });
    }
}

export const skillEvolutionCap = new SkillEvolutionCapability();
