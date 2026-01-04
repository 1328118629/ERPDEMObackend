
import { causalEngine } from '../core/CausalEngine';

/**
 * 🛰️ Nexus Surprise Engine (V12.0)
 * 职责：将业务系统的“异常”转化为 AI 可理解的“数字惊奇”并触发因果锚定
 */
export class SurpriseEngine {
    
    /**
     * 计算并注册惊奇事件
     * @param planned 预期值
     * @param actual 实绩值
     * @param context 包含 MasterID 和 关联ID 的上下文
     */
    public static reportSurprise(planned: number, actual: number, context: { masterId: string, relatedIds?: string[], domain: string }): number {
        const score = this.calculateSurprise(planned, actual);
        
        // 如果惊奇值过高 (> 0.6)，强制在因果引擎中建立连接，方便后续 AI 归因
        if (score > 0.6 && context.relatedIds) {
            context.relatedIds.forEach(rid => {
                causalEngine.registerLink(context.masterId, rid);
            });
        }

        return score;
    }

    public static calculateSurprise(planned: number, actual: number, domainWeight: number = 1.0): number {
        if (planned === actual) return 0.05;
        const delta = Math.abs(actual - planned);
        const base = Math.max(planned, 1);
        const deviationRate = delta / base;
        const rawScore = Math.log1p(deviationRate) * domainWeight;
        return Math.min(1.0, rawScore);
    }

    public static aggregateSystemEntropy(surprises: number[]): number {
        if (surprises.length === 0) return 0.02;
        const sumSquares = surprises.reduce((acc, val) => acc + (val * val), 0);
        const rms = Math.sqrt(sumSquares / surprises.length);
        const frequencyPenalty = Math.min(0.2, surprises.length * 0.01);
        return Math.min(1.0, rms + frequencyPenalty);
    }
}
