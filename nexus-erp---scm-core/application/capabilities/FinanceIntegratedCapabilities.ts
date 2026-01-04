
import { ICapability, StateLog } from '../../types';
import { financeService } from '../FinanceService';
import { causalEngine } from '../../core/CausalEngine';
import { gatedAttention, GatingContext } from '../GatedAttentionMechanism';
import { financeCausalService } from '../FinanceCausalService';
import { rollbackService } from '../RollbackService';
import { skuRegistryService } from '../SkuRegistryService';
import { costingService } from '../CostingService';
import { budgetService } from '../BudgetService';
import { financeRepo } from '../../infrastructure/FinanceRepo';
import { getFinancialThresholds } from '../governance/ThresholdPolicy';

export class LedgerAutoPostingCapability implements ICapability<StateLog, void> {
    public readonly id = 'CAP-GL-AUTO-POSTING';

    /**
     * 🎯 应用门控注意力机制决定是否执行记账
     * 
     * 基于论文: "Gated Attention for Large Language Models"
     * - Non-linearity: 在低秩线性映射后引入非线性
     * - Sparsity: 查询相关的稀疏门控分数
     * - Gate+amount modulation: 不仅筛选，还调整金额
     */
    private async shouldPost(
        log: StateLog,
        amount: number,
        ruleCode: string,
        options?: { modulateAmount?: boolean },
    ): Promise<{ shouldPost: boolean; adjustedAmount?: number; reason?: string }> {
        // 1. 获取历史滚动平均 (用于计算惊奇值)
        const historicalAverage = await this.getHistoricalAverage(log.subjectId, ruleCode);
        
        // 2. 构建门控上下文 (包含因果溯源所需的所有字段)
        const context: GatingContext = {
            amount,
            historicalAverage,
            eventType: log.eventType,
            domainId: log.domainId,
            traceToken: log.traceToken,  // 用于因果溯源
            subjectId: log.subjectId,
            ruleCode: ruleCode,  // 记账规则代码
            sourceId: log.subjectId,  // 源ID (用于匹配 FinanceContextSnapshot)
            triggerEventId: log.id,
            decisionOutput: log.decisionOutput,
            confidence: log.confidence,
        };

        // 3. 应用门控注意力机制: Y' = Y ⊙ σ(XWθ)
        const gateResult = await gatedAttention.gate(context, amount);

        if (!gateResult.passed) {
            console.warn(`[GatedAttention] 记账被门控拦截: ${log.eventType} - ${gateResult.rejectionReason}`);
            console.warn(`[GatedAttention] 惊奇值: ${(gateResult.metadata.surpriseValue * 100).toFixed(1)}%，门控分数: ${(gateResult.gateScore * 100).toFixed(1)}%`);
            
            // 注意: 门控拦截时会自动创建 ArbitrationTicket，无需手动处理
            return {
                shouldPost: false,
                reason: gateResult.rejectionReason,
            };
        }

        const shouldModulateAmount = options?.modulateAmount !== false;

        // 4. Constitution threshold policy (optional): modulate or require arbitration over hard limits.
        const thresholds = getFinancialThresholds();
        const requireArbOver = thresholds.requireArbitrationOver;
        if (Number.isFinite(requireArbOver) && amount > (requireArbOver as number)) {
            const triggerEventId = String(log.id || '').trim();
            const traceToken = String(log.traceToken || '').trim();
            const description = `[ThresholdPolicy] Auto-post blocked: amount=${amount} > requireArbitrationOver=${requireArbOver} (rule=${ruleCode}, eventType=${log.eventType})`;
            if (triggerEventId) {
                await financeService.ensureGovernanceTicketForTrigger({
                    kind: 'MANUAL_REVIEW_ESCALATION',
                    triggerEventId,
                    traceToken,
                    actor: 'SYSTEM',
                    category: 'RISK_ALERT',
                    severity: 'HIGH',
                    description,
                });
                await financeService.markTicketInvestigatingByTrigger({ triggerEventId, actor: 'SYSTEM' });
            }
            return { shouldPost: false, reason: 'THRESHOLD_REQUIRE_ARBITRATION' };
        }

        const baseAmount = shouldModulateAmount ? gateResult.adjustedAmount : amount;
        const maxAuto = thresholds.maxAutoPostAmount;
        if (Number.isFinite(maxAuto) && baseAmount > (maxAuto as number)) {
            if (!shouldModulateAmount) {
                const triggerEventId = String(log.id || '').trim();
                const traceToken = String(log.traceToken || '').trim();
                const description = `[ThresholdPolicy] Auto-post blocked (modulation disabled): amount=${baseAmount} > maxAutoPostAmount=${maxAuto} (rule=${ruleCode}, eventType=${log.eventType})`;
                if (triggerEventId) {
                    await financeService.ensureGovernanceTicketForTrigger({
                        kind: 'MANUAL_REVIEW_ESCALATION',
                        triggerEventId,
                        traceToken,
                        actor: 'SYSTEM',
                        category: 'RISK_ALERT',
                        severity: 'HIGH',
                        description,
                    });
                    await financeService.markTicketInvestigatingByTrigger({ triggerEventId, actor: 'SYSTEM' });
                }
                return { shouldPost: false, reason: 'THRESHOLD_MAX_AUTO_BLOCKED' };
            }
            return { shouldPost: true, adjustedAmount: maxAuto as number, reason: 'THRESHOLD_MAX_AUTO_CLAMPED' };
        }

        // 5. Gate+amount modulation: if passed, post adjusted amount.
        return { shouldPost: true, adjustedAmount: baseAmount };
    }

    /**
     * 获取历史平均金额 (用于计算惊奇值)
     * 
     * 基于论文的稀疏性原理，从 FinanceAggregate.ledger 计算滚动平均
     * 这样可以提供稳定的惊奇值计算基准，支持因果溯源
     */
    private async getHistoricalAverage(subjectId: string, ruleCode: string): Promise<number | undefined> {
        // 从财务总账计算滚动平均
        return await gatedAttention.calculateRollingMean(ruleCode, subjectId, 30);
    }

    async execute(log: StateLog): Promise<void> {
        // Governance decision intent (structured, stored in extension table).
        if (log.eventType === 'GovernanceDecisionRecorded@v1') {
            const ticketId = String(log.subjectId || '').trim();
            const decisionAction = String(log.decisionOutput?.decisionAction || '').trim();
            const reasonCode = String(log.decisionOutput?.reasonCode || '').trim();
            const decisionNote = String(log.decisionOutput?.decisionNote || '').trim();
            const evidenceLinksRaw = String(log.decisionOutput?.evidenceLinks || '');

            if (!ticketId) throw new Error('ticketId is required.');
            if (!decisionAction) throw new Error('decisionAction is required.');
            if (!reasonCode) throw new Error('reasonCode is required.');
            if (!decisionNote) throw new Error('decisionNote is required.');

            const agg = await (financeService as any)['repo'].getFiscalPeriod('FY2024-LIVE');
            const ticket = agg.tickets.find((t: any) => t.id === ticketId);
            if (!ticket) return;

            const evidenceLinks = evidenceLinksRaw
                .split('\n')
                .map(s => s.trim())
                .filter(Boolean)
                .slice(0, 20);

            // Derive SKU anchors from the original causal event (best-effort).
            const triggerEventId = String(ticket.triggerLogId || '').trim();
            const original = causalEngine.getFullHistory().find(h => h.id === triggerEventId);
            const skuIds = new Set<string>();
            if (original?.decisionOutput?.skuId) skuIds.add(String(original.decisionOutput.skuId));
            if (Array.isArray(original?.decisionOutput?.skuIds)) {
                for (const s of original.decisionOutput.skuIds) skuIds.add(String(s));
            }
            if (Array.isArray(original?.decisionOutput?.items)) {
                for (const it of original.decisionOutput.items) if (it?.skuId) skuIds.add(String(it.skuId));
            }

            const suite = Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [];
            suite.push({
                kind: 'GOVERNANCE_DECISION',
                ticketId,
                triggerEventId: ticket.triggerLogId,
                skuIds: Array.from(skuIds),
                decisionAction,
                reasonCode,
                decisionNote,
                evidenceLinks,
                actor: 'ADMIN',
                decidedAt: new Date().toISOString(),
            });
            agg.acceptanceSuite = suite;

            if (decisionAction === 'INVESTIGATING') {
                ticket.status = 'INVESTIGATING';
            } else if (decisionAction === 'RESOLVE') {
                ticket.status = 'RESOLVED';
                ticket.resolvedAt = new Date();
                ticket.resolutionAction = reasonCode;
                ticket.responsibleActor = 'ADMIN';
            } else if (decisionAction === 'VOID') {
                ticket.status = 'VOID';
                ticket.resolvedAt = new Date();
                ticket.resolutionAction = reasonCode;
                ticket.responsibleActor = 'ADMIN';
            }

            await (financeService as any)['repo'].save(agg);

            // Write governance label into each SKU's Extension timeline (one table per SKU).
            for (const skuId of skuIds) {
                // eslint-disable-next-line no-await-in-loop
                await skuRegistryService.addGovernanceLabel({
                    skuId,
                    actor: 'ADMIN',
                    triggerEventId,
                    ticketId,
                    decisionAction,
                    reasonCode,
                    note: decisionNote,
                    evidenceLinks,
                });
            }
            return;
        }

        // Manual review note intent (Extension table write).
        if (log.eventType === 'FinanceExtensionNoteAdded@v1') {
            const entryId = String(log.subjectId || '').trim();
            const triggerEventId = String(log.decisionOutput?.triggerEventId || '').trim();
            const note = String(log.decisionOutput?.manualReviewNote || '').trim();
            await financeService.addExtensionNote({
                triggerEventId,
                subjectId: entryId,
                actor: 'ADMIN',
                note,
                category: 'MANUAL_REVIEW',
            });
            // Ensure there is a governance ticket for this triggerEventId and mark it investigating.
            if (triggerEventId && triggerEventId !== 'INIT') {
                await financeService.ensureGovernanceTicketForTrigger({
                    kind: 'MANUAL_REVIEW_ESCALATION',
                    triggerEventId,
                    traceToken: log.traceToken,
                    actor: 'ADMIN',
                    category: 'RISK_ALERT',
                    severity: 'MED',
                    description: `Manual review note added for triggerEventId=${triggerEventId}.`,
                });
                await financeService.markTicketInvestigatingByTrigger({ triggerEventId, actor: 'ADMIN' });
            }
            return;
        }

        // 🚀 处理冲销意图 (Rollback Intent)
        if (log.eventType === 'FinanceEntryRollbackRequested') {
            const triggerEventId = String(log.decisionOutput?.triggerEventId || '').trim();
            const reason = String(log.decisionOutput?.rollbackReason || '').trim();
            const actor = 'ADMIN_ARBITRATOR';
            const result = await rollbackService.rollbackByTriggerEvent({ triggerEventId, reason, actor });
            if (result.warnings.length > 0) {
                await financeService.addExtensionNote({
                    triggerEventId,
                    subjectId: String(log.subjectId || '').trim(),
                    actor,
                    note: `Rollback warnings: ${result.warnings.join(' | ')}`,
                    category: 'ROLLBACK_WARNING',
                });
            }
            return;
        }

        // --- 1. P2P 链路 (采购) ---
        if (log.eventType === 'OrderApproved@v1') {
            const amount = log.decisionOutput.amount;
            const gateDecision = await this.shouldPost(log, amount, 'P2P_ACCRUAL');
            
            if (gateDecision.shouldPost) {
                await financeService.postWithRule({
                    ruleCode: 'P2P_ACCRUAL',
                    amount: gateDecision.adjustedAmount || amount,
                    traceToken: log.traceToken,
                    triggerEventId: log.id,
                    sourceId: log.subjectId,
                    description: `[P2P] 采购预提: ${log.subjectId}${gateDecision.adjustedAmount !== amount ? ` (门控调整: ${amount} → ${gateDecision.adjustedAmount})` : ''}`
                });
            }
        }

        if (log.eventType === 'PhysicalStockAdjusted@v1' && log.decisionOutput.reason?.includes('Inbound')) {
            const amount = log.decisionOutput.currentValue || 0;
            const gateDecision = await this.shouldPost(log, amount, 'P2P_GR');
            
            if (gateDecision.shouldPost) {
                await financeService.postWithRule({
                    ruleCode: 'P2P_GR',
                    amount: gateDecision.adjustedAmount || amount,
                    traceToken: log.traceToken,
                    triggerEventId: log.id,
                    sourceId: log.decisionOutput.referenceId || log.subjectId,
                    description: `[P2P] 入库资产确权: ${log.subjectId}${gateDecision.adjustedAmount !== amount ? ` (门控调整: ${amount} → ${gateDecision.adjustedAmount})` : ''}`
                });
            }
        }

        // Invoice pulse: when PO/GR/IV are matched, post the GRNI -> AP transfer (P2P_MATCH).
        if (log.eventType === 'InvoiceReceived@v1') {
            const poId = log.subjectId;
            const invoiceAmount = Number(log.decisionOutput?.amount) || 0;
            if (invoiceAmount <= 0) return;

            const rows = await financeCausalService.getP2PReconciliation();
            const row = rows.find(r => r.poId === poId);
            if (!row || row.matchStatus !== 'MATCHED') return;

            // Multi-invoice safe: post only the remaining amount not yet transferred (GRNI -> AP Trade).
            const finAgg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
            const rule = finAgg.rules.find(r => r.master.code === 'P2P_MATCH');
            if (!rule) return;
            const snapshotSourceById = new Map<string, string>();
            for (const s of finAgg.snapshots) snapshotSourceById.set(s.id, String((s as any).sourceId || ''));

            const alreadyMatched = finAgg.ledger
                .filter(e => e.status === 'COMMITTED' && e.direction === 'DR' && e.ruleVersionId === rule.master.id)
                .filter(e => snapshotSourceById.get(e.contextSnapshotId) === String(poId))
                .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

            const target = Number(row.contractAmount) || 0;
            const remaining = Math.max(0, target - alreadyMatched);
            if (remaining <= 0.0001) return;

            const amountToPost = Math.min(remaining, target);
            const gateDecision = await this.shouldPost(log, amountToPost, 'P2P_MATCH');
            if (gateDecision.shouldPost) {
                await financeService.postWithRule({
                    ruleCode: 'P2P_MATCH',
                    amount: gateDecision.adjustedAmount || amountToPost,
                    traceToken: log.traceToken,
                    triggerEventId: log.id,
                    sourceId: poId,
                    description: `[P2P] 三单匹配: GR/IV 结转应付: ${poId}${gateDecision.adjustedAmount !== amountToPost ? ` (Gate modulation: ${amountToPost} → ${gateDecision.adjustedAmount})` : ''}`,
                });
            }
        }

        // Payment pulse: when AP is released, clear AP trade against bank cash.
        if (log.eventType === 'ProcurementPaymentReleased@v1') {
            const poId = String(log.subjectId || '').trim();
            const amount = Number(log.decisionOutput?.amount) || 0;
            if (!poId) return;
            if (amount <= 0) return;

            const rows = await financeCausalService.getP2PReconciliation();
            const row = rows.find(r => r.poId === poId);
            if (!row || row.matchStatus !== 'MATCHED') return;

            const gateDecision = await this.shouldPost(log, amount, 'P2P_PAYMENT', { modulateAmount: false });
            if (gateDecision.shouldPost) {
                await financeService.postWithRule({
                    ruleCode: 'P2P_PAYMENT',
                    amount: gateDecision.adjustedAmount || amount,
                    traceToken: log.traceToken,
                    triggerEventId: log.id,
                    sourceId: poId,
                    description: `[P2P] AP payment executed: ${poId}`,
                });
            }
        }

        // --- 2. O2C 链路 (销售) ---
        if (log.eventType === 'ShipmentDelivered@v1') {
            if (log.domainId !== 'SALES') return;
            const amount = log.decisionOutput.totalAmount;
            const cogs = Number(log.decisionOutput.cogsFromWms) || Number(log.decisionOutput.estimatedCogs) || amount * 0.7;

            // 门控收入确认
            const revenueGate = await this.shouldPost(log, amount, 'O2C_REVENUE');
            if (revenueGate.shouldPost) {
                await financeService.postWithRule({
                    ruleCode: 'O2C_REVENUE',
                    amount: revenueGate.adjustedAmount || amount,
                    traceToken: log.traceToken,
                    triggerEventId: log.id,
                    sourceId: log.subjectId,
                    description: `[O2C] 销售确权: 订单 ${log.subjectId} 已发货${revenueGate.adjustedAmount !== amount ? ` (门控调整: ${amount} → ${revenueGate.adjustedAmount})` : ''}`
                });
            }

            // COGS must align with WMS outbound cost: gate-only (no amount modulation).
            const cogsGate = await this.shouldPost(log, cogs, 'O2C_FULFILL', { modulateAmount: false });
            if (cogsGate.shouldPost) {
                await financeService.postWithRule({
                    ruleCode: 'O2C_FULFILL',
                    amount: cogsGate.adjustedAmount || cogs,
                    traceToken: log.traceToken,
                    triggerEventId: log.id,
                    sourceId: log.subjectId,
                    description: `[O2C] 成本结转: 订单 ${log.subjectId} 物料核销${cogsGate.adjustedAmount !== cogs ? ` (门控调整: ${cogs} → ${cogsGate.adjustedAmount})` : ''}`
                });
            }
        }

        // --- 3. WIP manufacturing loop (Production) ---
        if (log.eventType === 'MaterialsIssuedToMo@v1') {
            const moId = log.subjectId;
            const amount = Number(log.decisionOutput?.issuedValue) || 0;
            if (amount > 0) {
                const gateDecision = await this.shouldPost(log, amount, 'WIP_MATERIAL_ISSUE', { modulateAmount: false });
                if (gateDecision.shouldPost) {
                    await financeService.postWithRule({
                        ruleCode: 'WIP_MATERIAL_ISSUE',
                        amount: gateDecision.adjustedAmount || amount,
                        traceToken: log.traceToken,
                        triggerEventId: log.id,
                        sourceId: moId,
                        description: `[WIP] Material issue to MO ${moId}`,
                    });
                }
            }
            // SKU snapshots: product + components at material issue time
            if (log.decisionOutput?.skuId) {
                await skuRegistryService.snapshotFromEvent({ skuId: String(log.decisionOutput.skuId), role: 'PRODUCT', log, evidence: { moId } });
            }
            if (Array.isArray(log.decisionOutput?.bom)) {
                for (const it of log.decisionOutput.bom) {
                    if (it?.skuId) {
                        // eslint-disable-next-line no-await-in-loop
                        await skuRegistryService.snapshotFromEvent({ skuId: String(it.skuId), role: 'COMPONENT', log, evidence: { moId, requiredQty: it.requiredQty } });
                    }
                }
            }
        }

        if (log.eventType === 'ProcessCompleted@v1') {
            const moId = log.subjectId;
            const laborCost = Number(log.decisionOutput?.laborCost) || 0;
            const overheadCost = Number(log.decisionOutput?.overheadCost) || 0;

            if (laborCost > 0) {
                const laborGate = await this.shouldPost(log, laborCost, 'WIP_LABOR_APPLY', { modulateAmount: false });
                if (laborGate.shouldPost) {
                    const costCenterId = await costingService.resolveCostCenterForMo(moId);
                    const budgetDecision = await budgetService.enforceOrEscalate({
                        fiscalYear: 'FY2024',
                        costCenterId,
                        ruleCode: 'WIP_LABOR_APPLY',
                        when: new Date(),
                        amount: laborGate.adjustedAmount || laborCost,
                        traceToken: log.traceToken,
                        triggerEventId: log.id,
                        actor: 'SYSTEM',
                    });
                    if (!budgetDecision.allowPost) return;
                    await financeService.postWithRule({
                        ruleCode: 'WIP_LABOR_APPLY',
                        amount: laborGate.adjustedAmount || laborCost,
                        traceToken: log.traceToken,
                        triggerEventId: log.id,
                        sourceId: moId,
                        description: `[WIP] Labor absorption for MO ${moId}`,
                        entryStatus: budgetDecision.evaluation.status === 'BREACH' ? 'PENDING_ARBITRATION' : 'COMMITTED',
                        dimensions: { costCenterId },
                    });
                }
            }

            if (overheadCost > 0) {
                const ohGate = await this.shouldPost(log, overheadCost, 'WIP_OVERHEAD_APPLY', { modulateAmount: false });
                if (ohGate.shouldPost) {
                    const costCenterId = await costingService.resolveCostCenterForMo(moId);
                    const budgetDecision = await budgetService.enforceOrEscalate({
                        fiscalYear: 'FY2024',
                        costCenterId,
                        ruleCode: 'WIP_OVERHEAD_APPLY',
                        when: new Date(),
                        amount: ohGate.adjustedAmount || overheadCost,
                        traceToken: log.traceToken,
                        triggerEventId: log.id,
                        actor: 'SYSTEM',
                    });
                    if (!budgetDecision.allowPost) return;
                    await financeService.postWithRule({
                        ruleCode: 'WIP_OVERHEAD_APPLY',
                        amount: ohGate.adjustedAmount || overheadCost,
                        traceToken: log.traceToken,
                        triggerEventId: log.id,
                        sourceId: moId,
                        description: `[WIP] Overhead absorption for MO ${moId}`,
                        entryStatus: budgetDecision.evaluation.status === 'BREACH' ? 'PENDING_ARBITRATION' : 'COMMITTED',
                        dimensions: { costCenterId },
                    });
                }
            }

            // SKU snapshot: product at completion time, with allocation evidence
            if (log.decisionOutput?.skuId) {
                await skuRegistryService.snapshotFromEvent({
                    skuId: String(log.decisionOutput.skuId),
                    role: 'PRODUCT',
                    log,
                    evidence: {
                        moId,
                        qty: log.decisionOutput?.qty,
                        allocation: log.decisionOutput?.allocation,
                    },
                });
            }
        }

        // Close WIP to finished goods when production putaway happens (Inventory pulse).
        if (
            log.eventType === 'PhysicalStockAdjusted@v1' &&
            typeof log.decisionOutput?.reason === 'string' &&
            log.decisionOutput.reason.includes('Putaway from') &&
            !log.decisionOutput.reason.toLowerCase().includes('rollback')
        ) {
            const moId = String(log.decisionOutput.referenceId || '');
            if (moId.startsWith('MO-')) {
                const amount = Number(log.decisionOutput.currentValue) || 0;
                if (amount > 0) {
                    const closeGate = await this.shouldPost(log, amount, 'WIP_CLOSE_TO_FG', { modulateAmount: false });
                    if (closeGate.shouldPost) {
                        await financeService.postWithRule({
                            ruleCode: 'WIP_CLOSE_TO_FG',
                            amount: closeGate.adjustedAmount || amount,
                            traceToken: log.traceToken,
                            triggerEventId: log.id,
                            sourceId: moId,
                            description: `[WIP] Close to finished goods for MO ${moId}`,
                        });
                    }
                }
            }
        }

        if (log.eventType === 'OrderPaymentReceived@v1') {
            const receivedAmount = log.decisionOutput.receivedAmount;
            const gateDecision = await this.shouldPost(log, receivedAmount, 'O2C_PAYMENT');
            
            if (gateDecision.shouldPost) {
                await financeService.postWithRule({
                    ruleCode: 'O2C_PAYMENT',
                    amount: gateDecision.adjustedAmount || receivedAmount,
                    traceToken: log.traceToken,
                    triggerEventId: log.id,
                    sourceId: log.subjectId,
                    description: `[O2C] 货款回笼: 核销订单 ${log.subjectId} 应收${gateDecision.adjustedAmount !== receivedAmount ? ` (门控调整: ${receivedAmount} → ${gateDecision.adjustedAmount})` : ''}`
                });
            }
        }
    }
}

export const ledgerAutoPostCap = new LedgerAutoPostingCapability();
export const apAccrualCap = { id: 'CAP-AP', execute: async () => {} };
export const revenueAccrualCap = { id: 'CAP-REV', execute: async () => {} };
export const budgetControlCap = { id: 'CAP-BUDGET', execute: async () => {} };
