
import { financeRepo } from '../infrastructure/FinanceRepo';
import { ArbitrationTicket } from '../domains/finance/domain';
import { causalEngine } from '../core/CausalEngine';
import { financeCausalService } from './FinanceCausalService';
import { procurementRepo } from '../infrastructure/ProcurementRepo';
import { isGovernanceBackendEnabled, upsertGovernanceTicket } from './services/GovernanceApi';

export class FinanceGovernanceService {
    private isOverridden(agg: any, poId: string, matchStatus: string): boolean {
        const suite = Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [];
        return suite.some((x: any) => x?.kind === 'P2P_OVERRIDE' && x?.poId === poId && x?.matchStatus === matchStatus);
    }
    
    /** 🛰️ 治理扫描 */
    async scanAndCreateTickets(): Promise<void> {
        const agg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
        const p2pRows = await financeCausalService.getP2PReconciliation();
        for (const row of p2pRows) {
            const hasConflict = ['PRICE_MISMATCH', 'OVER_RECEIPT', 'BLOCKED'].includes(row.matchStatus);
            if (hasConflict && this.isOverridden(agg, row.poId, row.matchStatus)) {
                continue; // manual override recorded; do not re-open tickets on refresh
            }
            if (hasConflict && !agg.tickets.some(t => t.triggerLogId === row.poId && t.status === 'OPEN')) {
                const uniqueSuffix = Math.random().toString(36).substring(2, 8);
                const ticket = new ArbitrationTicket(
                    `TKT-${Date.now()}-${row.poId}-${uniqueSuffix}`,
                    row.traceToken, row.poId, 'FINANCE', 'MATCH_GAP',
                    `三单匹配失败: ${row.matchStatus}. 物理实绩 vs 票据金额偏差 ¥${row.diffAmount}`,
                    'OPEN', 'HIGH', new Date()
                );
                agg.addTicket(ticket);
                if (isGovernanceBackendEnabled()) {
                    try {
                        await upsertGovernanceTicket({
                            id: ticket.id,
                            sourceTraceToken: ticket.sourceTraceToken,
                            triggerLogId: ticket.triggerLogId,
                            domainId: ticket.domainId,
                            category: ticket.category,
                            description: ticket.description,
                            status: ticket.status,
                            severity: ticket.severity,
                            createdAt: ticket.createdAt.toISOString(),
                            resolvedAt: ticket.resolvedAt ? ticket.resolvedAt.toISOString() : null,
                            resolutionAction: ticket.resolutionAction || null,
                            responsibleActor: ticket.responsibleActor || null,
                        });
                    } catch {
                        // best-effort persistence
                    }
                }
            }
        }
        await financeRepo.save(agg);
    }

    /** ✅ 治理动作执行: 核准 */
    async resolveTicket(ticketId: string, action: string, actor: string): Promise<void> {
        const agg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
        const ticket = agg.tickets.find(t => t.id === ticketId);
        if (!ticket) return;

        ticket.status = 'RESOLVED';
        ticket.resolvedAt = new Date();
        ticket.resolutionAction = action;
        ticket.responsibleActor = actor;

        // Record a manual override so scan won't respawn tickets forever for the same (poId, matchStatus).
        if (action === 'MANUAL_OVERRIDE') {
            const poId = ticket.triggerLogId;
            const rows = await financeCausalService.getP2PReconciliation();
            const row = rows.find(r => r.poId === poId);
            const matchStatus = row?.matchStatus || 'UNKNOWN';
            const suite = Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [];
            suite.push({
                kind: 'P2P_OVERRIDE',
                poId,
                matchStatus,
                ticketId: ticket.id,
                actor,
                resolvedAt: new Date().toISOString(),
            });
            agg.acceptanceSuite = suite;
        }

        const uniqueSuffix = Math.random().toString(36).substring(2, 8);
        await causalEngine.publishState({
            id: `GOV-RESOLVE-${Date.now()}-${uniqueSuffix}`,
            eventType: 'GovernanceTicketResolved@v1',
            domainId: 'FINANCE',
            traceToken: ticket.sourceTraceToken,
            subjectId: ticket.id,
            decisionOutput: { action, actor, ticketId: ticket.id, triggerLogId: ticket.triggerLogId },
            confidence: 1.0, occurredOn: new Date(), status: 'COMMITTED'
        });
        if (isGovernanceBackendEnabled()) {
            try {
                await upsertGovernanceTicket({
                    id: ticket.id,
                    sourceTraceToken: ticket.sourceTraceToken,
                    triggerLogId: ticket.triggerLogId,
                    domainId: ticket.domainId,
                    category: ticket.category,
                    description: ticket.description,
                    status: ticket.status,
                    severity: ticket.severity,
                    createdAt: ticket.createdAt.toISOString(),
                    resolvedAt: ticket.resolvedAt ? ticket.resolvedAt.toISOString() : null,
                    resolutionAction: ticket.resolutionAction || null,
                    responsibleActor: ticket.responsibleActor || null,
                });
            } catch {
                // best-effort persistence
            }
        }

        await financeRepo.save(agg);
    }

    /** ❌ 治理动作执行: 驳回与回退 (Audit Rollback) */
    async rejectTicket(ticketId: string, reason: string, actor: string): Promise<void> {
        const agg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
        const ticket = agg.tickets.find(t => t.id === ticketId);
        if (!ticket) return;

        // 1. 更新工单状态
        ticket.status = 'VOID';
        ticket.resolvedAt = new Date();
        ticket.resolutionAction = 'REJECTED_AND_ROLLBACK';
        ticket.responsibleActor = actor;

        // 2. 联动采购域状态回退 (M 表)
        const poId = ticket.triggerLogId;
        const po = await procurementRepo.findById(poId);
        if (po) {
            po.master.status = 'DRAFT'; // 回退至草稿
            await procurementRepo.save(po);
        }

        // 3. 发布因果回退信号 (S 表)
        const uniqueSuffix = Math.random().toString(36).substring(2, 8);
        await causalEngine.publishState({
            id: `GOV-REJECT-${Date.now()}-${uniqueSuffix}`,
            eventType: 'OrderAuditRejected@v1',
            domainId: 'FINANCE',
            traceToken: ticket.sourceTraceToken,
            subjectId: poId,
            decisionOutput: { reason, actor, ticketId: ticket.id, originalTrace: ticket.sourceTraceToken },
            confidence: 1.0, occurredOn: new Date(), status: 'COMMITTED'
        });

        if (isGovernanceBackendEnabled()) {
            try {
                await upsertGovernanceTicket({
                    id: ticket.id,
                    sourceTraceToken: ticket.sourceTraceToken,
                    triggerLogId: ticket.triggerLogId,
                    domainId: ticket.domainId,
                    category: ticket.category,
                    description: ticket.description,
                    status: ticket.status,
                    severity: ticket.severity,
                    createdAt: ticket.createdAt.toISOString(),
                    resolvedAt: ticket.resolvedAt ? ticket.resolvedAt.toISOString() : null,
                    resolutionAction: ticket.resolutionAction || null,
                    responsibleActor: ticket.responsibleActor || null,
                });
            } catch {
                // best-effort persistence
            }
        }

        await financeRepo.save(agg);
    }
}

export const financeGovernanceService = new FinanceGovernanceService();
