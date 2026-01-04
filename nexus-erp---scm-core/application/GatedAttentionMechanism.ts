/**
 * 🧠 Gated Attention Mechanism for ERP Auto-Posting
 * 
 * 核心公式: Y' = Y ⊙ σ(XWθ)
 * 
 * 其中:
 * - Y: 需要调节的输入数据 (如财务分录、订单信息等)
 * - X: 用于计算门控分数的输入 (订单金额、发货状态、库存变化等)
 * - Wθ: 门控的可学习参数 (业务规则权重)
 * - σ: 激活函数 (sigmoid)
 * - Y': 经过门控调整后的输出
 * 
 * 参考论文: "Gated Attention for Large Language Models: Non-linearity, Sparsity, and Attention-Sink-Free"
 * Qwen Team, Alibaba Group (2025)
 * 
 * 核心发现:
 * 1. Non-linearity: 在低秩线性映射后引入非线性，增强表达能力
 * 2. Sparsity: 查询相关的稀疏门控分数，消除 attention sink
 * 3. Head-specific gating: 每个头独立的门控比共享门控更有效
 */

import { SurpriseEngine } from './SurpriseEngine';
import { causalEngine } from '../core/CausalEngine';
import { financeRepo } from '../infrastructure/FinanceRepo';
import { ArbitrationTicket } from '../domains/finance/domain';

export interface GatingContext {
    /** 触发事件的金额 */
    amount: number;
    /** 历史平均金额 (用于计算惊奇值) */
    historicalAverage?: number;
    /** 事件类型 */
    eventType: string;
    /** 领域ID */
    domainId: string;
    /** Trace token for causal auditing */
    traceToken: string;
    /** 主体ID */
    subjectId: string;
    /** Posting rule code (when gating auto-posting) */
    ruleCode: string;
    /** Source id used by FinanceContextSnapshot */
    sourceId: string;
    /** Optional event id for linking tickets/notes to a specific causal pulse */
    triggerEventId?: string;
    /** 决策输出 */
    decisionOutput: any;
    /** 置信度 */
    confidence: number;
}

export interface GatingResult {
    /** 是否通过门控 */
    passed: boolean;
    /** 门控分数 (0-1) */
    gateScore: number;
    /** 拒绝原因 (如果未通过) */
    rejectionReason?: string;
    /** 调整后的金额 (如果通过) */
    adjustedAmount?: number;
    /** 门控元数据 */
    metadata: {
        surpriseValue: number;
        logit: number;
        activation: number;
    };
}

/**
 * 🎯 Gated Attention Mechanism
 * 
 * 职责:
 * 1. 基于惊奇值动态筛选是否触发自动记账
 * 2. 根据业务规则调整记账金额
 * 3. 减少冗余操作，提高系统效率
 */
export class GatedAttentionMechanism {
    private static instance: GatedAttentionMechanism;
    
    // 门控权重矩阵 (Wθ) - 可配置的业务规则权重
    private weights: {
        /** 金额阈值权重 */
        amountThreshold: number;
        /** 惊奇值惩罚权重 */
        surprisePenalty: number;
        /** 置信度权重 */
        confidenceWeight: number;
        /** 领域特定权重 */
        domainWeights: Record<string, number>;
    } = {
        amountThreshold: 0.5,      // 金额阈值权重
        surprisePenalty: 10.0,     // 惊奇值惩罚权重 (越高越严格)
        confidenceWeight: 2.0,     // 置信度权重
        domainWeights: {
            'FINANCE': 1.0,
            'SALES': 1.2,
            'PROCUREMENT': 1.1,
            'INVENTORY': 1.0,
            'PRODUCTION': 0.9,
        }
    };

    // 门控阈值配置
    private thresholds: {
        /** 最小门控分数 (低于此值拒绝) */
        minGateScore: number;
        /** 金额变化阈值 (超过此比例触发门控) */
        amountChangeThreshold: number;
        /** 惊奇值阈值 (超过此值需要人工审核) */
        surpriseThreshold: number;
    } = {
        minGateScore: 0.5,
        amountChangeThreshold: 0.3,  // 30% 变化
        surpriseThreshold: 0.6,       // 60% 惊奇值
    };

    private constructor() {}

    public static getInstance(): GatedAttentionMechanism {
        if (!this.instance) {
            this.instance = new GatedAttentionMechanism();
        }
        return this.instance;
    }

    /**
     * Sigmoid 激活函数
     */
    private sigmoid(x: number): number {
        return 1 / (1 + Math.exp(-x));
    }

    /**
     * 计算惊奇值
     */
    private calculateSurprise(context: GatingContext): number {
        if (!context.historicalAverage) {
            // 如果没有历史数据，使用默认值
            return 0.1;
        }

        const planned = context.historicalAverage;
        const actual = context.amount;
        
        return SurpriseEngine.calculateSurprise(planned, actual);
    }

    /**
     * 🎯 核心门控函数: Y' = Y ⊙ σ(XWθ)
     * 
     * @param context 门控上下文
     * @param originalAmount 原始金额 (Y)
     * @returns 门控结果
     */
    public async gate(
        context: GatingContext,
        originalAmount: number
    ): Promise<GatingResult> {
        // 1. 计算惊奇值 (X 的一部分)
        const surpriseValue = this.calculateSurprise(context);
        
        // 2. 构建特征向量 X
        const features = {
            // 金额特征 (归一化到 0-1)
            amountFeature: Math.min(originalAmount / 1000000, 1.0),
            // 惊奇值特征
            surpriseFeature: surpriseValue,
            // 置信度特征
            confidenceFeature: context.confidence,
            // 领域特征 (one-hot encoding)
            domainFeature: this.weights.domainWeights[context.domainId] || 1.0,
        };

        // 3. 计算 Logit: XWθ
        // Logit = 基础得分 - 惊奇惩罚 + 置信度增益 + 领域增益
        const baseScore = 2.0; // 基础得分
        const surprisePenalty = features.surpriseFeature * this.weights.surprisePenalty;
        const confidenceGain = features.confidenceFeature * this.weights.confidenceWeight;
        const domainGain = features.domainFeature;
        const amountGain = features.amountFeature * this.weights.amountThreshold;

        const logit = baseScore - surprisePenalty + confidenceGain + domainGain + amountGain;

        // 4. 应用 Sigmoid 激活: σ(XWθ)
        const activation = this.sigmoid(logit);

        // 5. 计算门控分数 (Gate Score)
        const gateScore = activation;

        // 6. 应用门控: Y' = Y ⊙ σ(XWθ)
        const adjustedAmount = originalAmount * gateScore;

        // 7. 判断是否通过门控
        const passed = gateScore >= this.thresholds.minGateScore;

        // 8. 生成拒绝原因 (如果未通过)
        let rejectionReason: string | undefined;
        if (!passed) {
            if (surpriseValue > this.thresholds.surpriseThreshold) {
                rejectionReason = `SURPRISE_TOO_HIGH: surprise ${(surpriseValue * 100).toFixed(1)}% exceeds threshold ${(this.thresholds.surpriseThreshold * 100).toFixed(1)}% (manual review required)`;
            } else if (gateScore < this.thresholds.minGateScore) {
                rejectionReason = `GATE_SCORE_TOO_LOW: gate score ${(gateScore * 100).toFixed(1)}% below threshold ${(this.thresholds.minGateScore * 100).toFixed(1)}%`;
            } else {
                rejectionReason = `AMOUNT_CHANGE_EXCEEDED: amount change exceeds threshold`;
            }
        }

        // 9. 记录门控决策到因果引擎 (用于审计和因果溯源)
        if (surpriseValue > 0.3 || !passed) {
            // Generate unique ID: timestamp + random suffix to avoid collisions
            const uniqueId = `GATE-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
            await causalEngine.publishState({
                id: uniqueId,
                eventType: 'GatingDecisionLogged@v1',
                domainId: 'GOVERNANCE',
                traceToken: context.traceToken,
                subjectId: context.subjectId,
                decisionOutput: {
                    passed,
                    gateScore,
                    surpriseValue,
                    ruleCode: context.ruleCode,
                    sourceId: context.sourceId,
                    originalAmount,
                    adjustedAmount,
                    rejectionReason,
                    // 因果溯源关键信息 (基于论文的稀疏性原理)
                    causalTrace: {
                        eventType: context.eventType,
                        domainId: context.domainId,
                        logit: logit,
                        activation: activation,
                        features: features,
                        // 稀疏性指标: 门控分数越低，稀疏性越高
                        sparsity: 1 - gateScore,
                    },
                },
                confidence: gateScore,
                occurredOn: new Date(),
                status: passed ? 'COMMITTED' : 'REJECTED',
            });
        }

        // 10. 如果门控拦截，创建治理仲裁工单 (ArbitrationTicket)
        if (!passed) {
            await this.createArbitrationTicket(context, gateScore, surpriseValue, rejectionReason || 'Unknown');
        }

        return {
            passed,
            gateScore,
            rejectionReason,
            adjustedAmount: passed ? adjustedAmount : undefined,
            metadata: {
                surpriseValue,
                logit,
                activation,
            },
        };
    }

    /**
     * 批量门控 (用于处理多个候选)
     */
    public async gateBatch(
        contexts: GatingContext[],
        originalAmounts: number[]
    ): Promise<GatingResult[]> {
        const results = await Promise.all(
            contexts.map((context, index) =>
                this.gate(context, originalAmounts[index])
            )
        );
        return results;
    }

    /**
     * 更新门控权重 (用于学习优化)
     */
    public updateWeights(newWeights: Partial<typeof this.weights>): void {
        this.weights = { ...this.weights, ...newWeights };
    }

    /**
     * 更新阈值配置
     */
    public updateThresholds(newThresholds: Partial<typeof this.thresholds>): void {
        this.thresholds = { ...this.thresholds, ...newThresholds };
    }

    /**
     * 获取当前配置
     */
    public getConfig() {
        return {
            weights: { ...this.weights },
            thresholds: { ...this.thresholds },
        };
    }

    /**
     * 📊 从 FinanceAggregate.ledger 计算滚动平均 (Rolling Mean)
     * 
     * 基于论文的稀疏性原理，我们使用滚动窗口计算历史基线
     * 这样可以平滑短期波动，提供稳定的惊奇值计算基准
     */
    public async calculateRollingMean(
        ruleCode: string,
        sourceId: string,
        windowSize: number = 30  // 默认30条记录
    ): Promise<number | undefined> {
        try {
            const agg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
            
            // 筛选相同规则代码和源ID的历史分录
            const relevantEntries = agg.ledger.filter(entry => {
                // 通过 ruleVersionId 找到对应的 ruleCode
                const rule = agg.rules.find(r => r.master.id === entry.ruleVersionId);
                const matchesRule = rule && rule.master.code === ruleCode;
                const matchesSource = entry.contextSnapshotId && 
                    agg.snapshots.some(s => s.id === entry.contextSnapshotId && s.sourceId === sourceId);
                
                return matchesRule && matchesSource && entry.status === 'COMMITTED';
            });

            if (relevantEntries.length === 0) {
                return undefined;
            }

            // 取最近 windowSize 条记录
            const recentEntries = relevantEntries.slice(0, windowSize);
            
            // 计算滚动平均 (只考虑借方金额，因为贷方金额通常与借方匹配)
            const amounts = recentEntries
                .filter(e => e.direction === 'DR')
                .map(e => Math.abs(e.amount));
            
            if (amounts.length === 0) {
                return undefined;
            }

            const sum = amounts.reduce((acc, val) => acc + val, 0);
            const mean = sum / amounts.length;
            
            return mean;
        } catch (error) {
            console.error('[GatedAttention] 计算滚动平均失败:', error);
            return undefined;
        }
    }

    /**
     * ⚖️ 创建治理仲裁工单 (ArbitrationTicket)
     * 
     * 当门控拦截时，自动创建仲裁工单，支持因果溯源和审计
     */
    private async createArbitrationTicket(
        context: GatingContext,
        gateScore: number,
        surpriseValue: number,
        rejectionReason: string
    ): Promise<void> {
        try {
            const agg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
            
            // 确定严重程度
            let severity: 'LOW' | 'MED' | 'HIGH' | 'CRITICAL' = 'MED';
            if (surpriseValue > 0.8) severity = 'CRITICAL';
            else if (surpriseValue > 0.6) severity = 'HIGH';
            else if (surpriseValue > 0.4) severity = 'MED';
            else severity = 'LOW';

            // 创建仲裁工单
            const ticketId = `ARB-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
            const triggerLogId = context.triggerEventId || `GATE-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
            const ticket = new ArbitrationTicket(
                ticketId,
                context.traceToken,  // sourceTraceToken
                triggerLogId,  // triggerLogId
                context.domainId,
                'SURPRISE_OFFSET',  // category: 惊奇值偏移
                `门控拦截: ${rejectionReason}。事件类型: ${context.eventType}，金额: ${context.amount}，惊奇值: ${(surpriseValue * 100).toFixed(1)}%，门控分数: ${(gateScore * 100).toFixed(1)}%`,
                'OPEN',
                severity,
                new Date(),
                null,  // resolvedAt
                undefined,  // resolutionAction
                undefined   // responsibleActor
            );

            // 添加到财务聚合
            agg.addTicket(ticket);
            await financeRepo.save(agg);

            // 发布领域事件，触发因果溯源
            const arbEventId = `ARB-CREATE-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
            await causalEngine.publishState({
                id: arbEventId,
                eventType: 'ArbitrationTicketCreated@v1',
                domainId: 'GOVERNANCE',
                traceToken: context.traceToken,
                subjectId: ticket.id,
                causalParent: context.triggerEventId || context.subjectId,
                decisionOutput: {
                    ticketId: ticket.id,
                    sourceEvent: context.eventType,
                    surpriseValue,
                    gateScore,
                    rejectionReason,
                    // 因果溯源: 记录触发原因链
                    causalChain: {
                        triggerEvent: context.eventType,
                        triggerSubject: context.subjectId,
                        gateDecision: {
                            passed: false,
                            score: gateScore,
                            surprise: surpriseValue,
                        },
                    },
                },
                confidence: 1.0,
                occurredOn: new Date(),
                status: 'COMMITTED',
            });

            console.log(`[GatedAttention] 已创建仲裁工单: ${ticket.id}，严重程度: ${severity}`);
        } catch (error) {
            console.error('[GatedAttention] 创建仲裁工单失败:', error);
            // 不抛出异常，避免影响主流程
        }
    }
}

export const gatedAttention = GatedAttentionMechanism.getInstance();

