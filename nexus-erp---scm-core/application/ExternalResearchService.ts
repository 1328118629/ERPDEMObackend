
import { GoogleGenAI, Type } from "@google/genai";
import { TrendSignal } from '../domains/planning/domain';

export class ExternalResearchService {
    
    /**
     * 🛰️ 模拟市场趋势扫描
     */
    async fetchMarketSignals(): Promise<{ signals: TrendSignal[], report: string }> {
        // 在无 API 密钥时返回高质量模拟数据
        const signals: TrendSignal[] = [
            { source: '小红书/TikTok', content: '“薄荷曼波”搜索权重上升 420%', confidence: 0.95, impactCategory: '上装', sentiment: 'HOT' },
            { source: 'WGSN', content: '2025SS 面料趋势向“液态金属感”偏移', confidence: 0.82, impactCategory: '连衣裙', sentiment: 'HOT' },
            { source: '渠道反馈', content: '高饱和色彩库存积压严重，消费者回归大地色系', confidence: 0.88, impactCategory: 'T恤', sentiment: 'COOL' }
        ];

        const report = `[AI 洞察报] 当前市场呈现极强的“情绪化消费”倾向。建议增加“上装”类目的研发坑位冗余。由于冷色调趋势放缓，建议在财务层面预提 50W 的快反风险拨备，用于应对可能的临时面料转产。`;

        return { signals, report };
    }
}

export const externalResearchService = new ExternalResearchService();
