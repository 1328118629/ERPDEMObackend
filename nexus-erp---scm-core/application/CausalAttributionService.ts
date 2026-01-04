
import { GoogleGenAI, Type } from "@google/genai";
import { causalEngine } from '../core/CausalEngine';
import { inventoryService } from './InventoryService';
import { salesService } from './SalesService';
import { productionService } from './ProductionService';

/**
 * 🕵️ Causal Attribution Service (因果归因服务 v2.0)
 * 职责：穿透统一 4-Table 结构，构建因果图谱并识别根源
 */
export interface AttributionNode {
    id: string;
    domain: string;
    description: string;
    influenceScore: number; 
    type: 'ROOT_CAUSE' | 'TRIGGER' | 'VICTIM';
}

export interface AttributionResult {
    summary: string;
    causalPath: AttributionNode[];
    mitigationStrategy: string;
    surpriseValue: number;
    confidence: number;
}

export class CausalAttributionService {

    /**
     * 🚀 启动深度归因分析
     * @param targetId 发生波动的 Master Entity_ID
     */
    async analyzeStateChange(targetId: string): Promise<AttributionResult> {
        // 1. 获取目标实体的全量 4-Table 快照
        const snapshot = await this.getAggregateFullSnapshot(targetId);
        
        // 2. 通过 CausalEngine 遍历因果图节点
        const relatedLinks = await causalEngine.traceCausalPath(targetId);

        // 3. 构建推理上下文 (Prompt Engineering with 4-Table Semantics)
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        const prompt = `
            你是一个高级 ERP 诊断专家。系统检测到实体 ${targetId} 发生向量状态异常偏离。
            请根据以下 4-Table 数据进行因果归因：

            [目标实体快照] ${JSON.stringify(snapshot)}
            [关联因果链路] ${JSON.stringify(relatedLinks)}

            要求：
            1. 分辨 ROOT_CAUSE (根源)、TRIGGER (触发连锁的节点) 和 VICTIM (受害节点)。
            2. 计算 Surprise_Value (0.0-1.0)，表示此异常偏离历史轨迹的惊奇程度。
            3. 给出基于 Business 表规则的修正建议。
            
            输出 JSON 格式。
        `;

        const response = await ai.models.generateContent({
            model: 'gemini-3-pro-preview',
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        summary: { type: Type.STRING },
                        surpriseValue: { type: Type.NUMBER },
                        causalPath: {
                            type: Type.ARRAY,
                            items: {
                                type: Type.OBJECT,
                                properties: {
                                    id: { type: Type.STRING },
                                    domain: { type: Type.STRING },
                                    description: { type: Type.STRING },
                                    type: { type: Type.STRING },
                                    influenceScore: { type: Type.NUMBER }
                                }
                            }
                        },
                        mitigationStrategy: { type: Type.STRING },
                        confidence: { type: Type.NUMBER }
                    }
                },
                thinkingConfig: { thinkingBudget: 2000 }
            }
        });

        return JSON.parse(response.text || "{}");
    }

    private async getAggregateFullSnapshot(id: string): Promise<any> {
        const [invs, sales, prods] = await Promise.all([
            inventoryService.getAllItems(),
            salesService.getCockpitView(),
            productionService.getAllOrdersRaw()
        ]);

        const i = invs.find(x => x.id === id);
        if (i) return { 
            table: 'MASTER', id: i.id, status: i.master.name,
            business: { rules: i.extension.valuationStrategy, strategy: i.extension.abcClass },
            state: i.movements.slice(-3),
            extension: { surprise: 0.12 }
        };
        
        const s = sales.find(x => x.id === id);
        if (s) return { table: 'MASTER', id: s.id, status: s.fulfillment.status, business: s.controls };

        const p = prods.find(x => x.id === id);
        if (p) return { 
            table: 'MASTER', id: p.id, status: p.master.status,
            business: { plan: p.master.plannedQty, cap: p.master.plannedDailyCapacity },
            state: p.domainEvents.map(e => e.eventName)
        };

        return { Entity_ID: id, context: 'EXTERNAL_SIGNAL' };
    }
}

export const causalAttributionService = new CausalAttributionService();
