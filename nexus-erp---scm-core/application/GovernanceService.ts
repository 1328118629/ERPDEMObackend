
import { GoogleGenAI, Type } from "@google/genai";
import { GovernanceAggregate, GovernanceSession, EvidenceNode, AttributionExtension, NeuralExperience } from '../domains/governance/domain';
import { causalEngine } from '../core/CausalEngine';

export class GovernanceService {
    private sessions = new Map<string, GovernanceAggregate>();
    
    private experienceLibrary: NeuralExperience[] = [
        new NeuralExperience('EXP-99', 0.85, 'PRODUCTION', 'RAINY_SEASON_HUMIDITY_HIGH', '面料缩水率波动', '增加 45min 预缩处理', true, new Date('2023-05-12'))
    ];

    constructor() {
        this.initMockSession();
    }

    private initMockSession() {
        const id = 'GS-2024-001';
        const master = new GovernanceSession(id, '产线 OEE 剧烈波动异常归因', 'PRODUCTION', 'AI_REASONING', new Date(), 3);
        const evidence = [
            new EvidenceNode('E1', 'PRODUCTION', 'IOT_SIGNAL', '设备 MAC-SEW-001 发生频繁空转', 0.8),
            new EvidenceNode('E2', 'INVENTORY', 'LEDGER_ENTRY', '批次 MAT-1001 领用延迟 45 分钟', 0.6)
        ];
        const ext = new AttributionExtension(id, 0.92, '待分析', '财务成本风险 +5%');
        this.sessions.set(id, new GovernanceAggregate(master, evidence, ext));
    }

    /**
     * 🛰️ Titans 归因共振：基于“因果穿透”的增强推理
     */
    async runAttribution(sessionId: string): Promise<GovernanceAggregate> {
        const agg = this.sessions.get(sessionId);
        if (!agg) throw new Error("Session not found");

        // 🟢 Phase 3 核心：调用因果引擎获取跨域证据
        // 假设我们从当前证据 E2 (MAT-1001) 开始穿透
        const causalContext = await causalEngine.traceCausalPath('MAT-1001');

        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        const matchedExp = this.experienceLibrary[0]; 
        agg.historicalResonance = [matchedExp];

        const contents = [
            { text: `
                [归因任务] 全域因果溯源。
                [直接证据] ${JSON.stringify(agg.evidence)}
                [穿透因果链] ${JSON.stringify(causalContext)}
                [历史 LTT 经验] ${matchedExp.rootCause}。
                
                请分析：直接证据中的波动，是否由因果链中的某个上游环节（如采购延期或财务未付款）引起？
                给出具备因果穿透力的最终结论。
            `}
        ];

        const response = await ai.models.generateContent({
            model: 'gemini-3-pro-preview',
            contents: { parts: contents as any },
            config: { thinkingConfig: { thinkingBudget: 1500 } }
        });

        agg.extension.inferredRootCause = response.text || "归因共振失败";
        agg.master.status = 'CONSENSUS';
        return agg;
    }

    async archiveToMemory(sessionId: string): Promise<void> {
        const agg = this.sessions.get(sessionId);
        if (!agg) return;
        const newExp = new NeuralExperience(`EXP-${Date.now()}`, 0.9, agg.master.sourceDomain, 'LTT_AUTO_ENCODED', agg.extension.inferredRootCause, '执行优化 SOP', true, new Date());
        this.experienceLibrary.push(newExp);
        agg.master.status = 'ARCHIVED';
    }

    async getActiveSessions(): Promise<GovernanceAggregate[]> {
        return Array.from(this.sessions.values());
    }
}

export const governanceService = new GovernanceService();
