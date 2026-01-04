
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { productionRepo } from '../infrastructure/ProductionRepo';
import { logisticsRepo } from '../infrastructure/LogisticsRepo';
import { procurementRepo } from '../infrastructure/ProcurementRepo';
import { financeRepo } from '../infrastructure/FinanceRepo';

export interface DomainBusinessStatus {
    id: string;
    name: string;
    icon: string;
    currentValue: string;
    entropy: number;       
    vulnerability: number; 
    // ⛩️ 增量：门控状态
    gatingStatus: {
        activation: number; // σ 得分 (0~1)
        isLocked: boolean;  // 是否触发拦截
        reasoning: string;  
    };
    lastSurprise: {
        event: string;
        timestamp: Date;
        score: number;
    };
    antifragileAdvice: string;
}

export interface GlobalCognitionSnapshot {
    systemEntropy: number;
    memoryDensity: number; 
    domains: DomainBusinessStatus[];
}

export class AnalyticsService {
    
    /**
     * 🧠 逻辑门激活算法 (Sigmoid Gating)
     */
    private calculateGate(surpriseScore: number): DomainBusinessStatus['gatingStatus'] {
        const k = 12; // 陡峭度
        const x0 = 0.55; // 阈值中心
        const activation = 1 / (1 + Math.exp(k * (surpriseScore - x0))); 
        const isLocked = activation < 0.35; 

        return { 
            activation, 
            isLocked, 
            reasoning: isLocked ? "由于输入向量偏离预设，门控已关闭，转为稀疏注意力模式" : "业务流符合因果预期，全自动运行中"
        };
    }

    async getCognitionSnapshot(): Promise<GlobalCognitionSnapshot> {
        const [invs, prods, logs, pos, finance] = await Promise.all([
            inventoryRepo.findAll(),
            productionRepo.findAll(),
            logisticsRepo.findAll(),
            procurementRepo.findAll(),
            financeRepo.getFiscalPeriod('FY2024-LIVE')
        ]);

        const logExCount = logs.filter(l => l.master.status === 'EXCEPTION').length;
        const invShortCount = invs.filter(i => i.totalAvailable < i.master.minStockLevel).length;
        const prodBacklog = prods.filter(p => p.master.status === 'SCHEDULED').length;

        // 模拟各域惊奇值
        const domainSurprises: Record<string, number> = {
            'FINANCE': 0.12,
            'INVENTORY': invShortCount > 0 ? 0.78 : 0.2,
            'PRODUCTION': prodBacklog > 5 ? 0.65 : 0.25,
            'SCM': 0.35,
            'LOGISTICS': logExCount > 0 ? 0.92 : 0.15,
            'GOVERNANCE': 0.1
        };

        const domains: DomainBusinessStatus[] = [
            {
                id: 'FINANCE', name: '财务结算', icon: '💰', 
                currentValue: `¥${(finance.budget.totalCap/10000).toFixed(1)}W Rev`,
                entropy: 0.1, vulnerability: 15,
                gatingStatus: this.calculateGate(domainSurprises['FINANCE']),
                lastSurprise: { event: '预算执行稳健', timestamp: new Date(), score: 0.12 },
                antifragileAdvice: '建议缩短 D-14 之后的对账周期。'
            },
            {
                id: 'INVENTORY', name: '智能库存', icon: '📦', 
                currentValue: `${invs.length} SKUs`,
                entropy: 0.5, vulnerability: invShortCount > 0 ? 75 : 30,
                gatingStatus: this.calculateGate(domainSurprises['INVENTORY']),
                lastSurprise: { event: '检测到结构性缺料', timestamp: new Date(), score: 0.78 },
                antifragileAdvice: '启用“惊奇驱动抽检”：优先盘点高异动 Bin。'
            },
            {
                id: 'PRODUCTION', name: '生产排产', icon: '🏭', 
                currentValue: '85% OEE',
                entropy: 0.4, vulnerability: prodBacklog > 5 ? 80 : 30,
                gatingStatus: this.calculateGate(domainSurprises['PRODUCTION']),
                lastSurprise: { event: prodBacklog > 0 ? '排产队列拥堵' : '产线全开', timestamp: new Date(), score: 0.65 },
                antifragileAdvice: '检测到缺料开工频发，系统建议提升首检频率。'
            },
            {
                id: 'SCM', name: '供应链战略', icon: '🧠', 
                currentValue: `${pos.length} Active POs`,
                entropy: 0.3, vulnerability: 28,
                gatingStatus: this.calculateGate(domainSurprises['SCM']),
                lastSurprise: { event: '供应商 Tier-2 风险', timestamp: new Date(), score: 0.35 },
                antifragileAdvice: '建议提前 15 天进行战略备料储备。'
            },
            {
                id: 'LOGISTICS', name: '物流履约', icon: '🚚', 
                currentValue: `${logs.length} Waybills`,
                entropy: 0.7, vulnerability: logExCount > 0 ? 90 : 20,
                gatingStatus: this.calculateGate(domainSurprises['LOGISTICS']),
                lastSurprise: { event: '苏伊士支线突发停摆', timestamp: new Date(), score: 0.92 },
                antifragileAdvice: '建立缓冲代理网络，自动转移受阻权重。'
            },
            {
                id: 'GOVERNANCE', name: '全域治理', icon: '⚖️', 
                currentValue: '99% Compliance',
                entropy: 0.1, vulnerability: 10,
                gatingStatus: this.calculateGate(domainSurprises['GOVERNANCE']),
                lastSurprise: { event: '架构对齐完成', timestamp: new Date(), score: 0.1 },
                antifragileAdvice: '通过 LTT 快速建立主档约束。'
            }
        ];

        return {
            systemEntropy: domains.reduce((a, b) => a + b.entropy, 0) / domains.length,
            memoryDensity: 0.94,
            domains: domains
        };
    }
}

export const analyticsService = new AnalyticsService();
