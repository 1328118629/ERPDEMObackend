
import { financeRepo } from '../infrastructure/FinanceRepo';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { 
    LedgerEntry, FinancialContextSnapshot, FinancialInvoice, 
    P2PMatchStatus, FinanceAggregate, ArbitrationTicket
} from '../domains/finance/domain';
import { causalEngine } from '../core/CausalEngine';
import { procurementRepo } from '../infrastructure/ProcurementRepo';
import { skuRegistryService } from './SkuRegistryService';
import { financeCausalService } from './FinanceCausalService';
import { getP2PReadSideGate } from './services/ReadSideApi';
import { isGovernanceBackendEnabled, upsertGovernanceTicket } from './services/GovernanceApi';
import { getProcurementOrder, isProcurementBackendEnabled } from './services/ProcurementApi';

function getApiBaseUrl(): string {
    const raw = (import.meta as any)?.env?.VITE_BACKEND_URL;
    const base = String(raw || '').trim();
    if (base) return base.replace(/\/+$/, '');
    if (typeof window !== 'undefined') {
        const host = String(window.location.hostname || '').trim();
        if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
            return 'http://localhost:4000';
        }
    }
    return '';
}

function buildUrl(path: string): string {
    const base = getApiBaseUrl();
    if (!path.startsWith('/')) path = `/${path}`;
    return base ? `${base}${path}` : path;
}

export interface InventoryAssetSummary {
    totalValue: number;
    categories: { label: string; value: number; count: number; color: string }[];
    reconciliationStatus: 'MATCHED' | 'DRIFT';
    ledgerVariance: number;
}

export interface CCCMetrics {
    dio: number;
    dso: number;
    dpo: number;
    ccc: number;
    details: { inventory: number; ar: number; ap: number; revenue: number; cogs: number; bank: number; };
}

export class FinanceService {
    private repo = financeRepo;
    private readonly fiscalPeriodId = 'FY2024-LIVE';

    private fnv1a32(input: string): number {
        let h = 0x811c9dc5;
        for (let i = 0; i < input.length; i++) {
            h ^= input.charCodeAt(i);
            h = Math.imul(h, 0x01000193);
        }
        return h >>> 0;
    }

    private hex8(n: number): string {
        return (n >>> 0).toString(16).padStart(8, '0').slice(-8);
    }

    private stableId(prefix: string, seed: string): string {
        return `${prefix}-${this.hex8(this.fnv1a32(seed))}`;
    }

    /** 🏺 1. 穿透式库存资产价值分析 (Sub-ledger Piercing) */
    async getInventoryAssetValuation(): Promise<InventoryAssetSummary> {
        const physicalInvs = await inventoryRepo.findAll();
        const agg = await this.repo.getFiscalPeriod(this.fiscalPeriodId);

        // 1. 汇总物理库存事实
        const summary = physicalInvs.reduce((acc, curr) => {
            const val = curr.master.totalValue;
            acc.total += val;
            const cat = curr.master.category;
            if (!acc.byCat[cat]) acc.byCat[cat] = { value: 0, count: 0 };
            acc.byCat[cat].value += val;
            acc.byCat[cat].count += 1;
            return acc;
        }, { total: 0, byCat: {} as Record<string, {value: number, count: number}> });

        // 2. 获取财务总账事实 (从科目余额归集)
        const getBal = (acc: string) => agg.ledger
            .filter(e => e.account === acc)
            .reduce((s, e) => s + (e.direction === 'DR' ? e.amount : -e.amount), 0);
        
        const ledgerInventoryBal = getBal('INVENTORY_RAW') + getBal('INVENTORY_FINISHED') + getBal('WORK_IN_PROGRESS');
        const variance = Math.abs(summary.total - Math.abs(ledgerInventoryBal));

        const catColors: any = { 'MATERIAL': '#6366f1', 'PRODUCT': '#10b981', 'ACCESSORY': '#f59e0b' };

        return {
            totalValue: summary.total,
            categories: Object.entries(summary.byCat).map(([k, v]) => ({
                label: k === 'MATERIAL' ? '原材料资产' : k === 'PRODUCT' ? '库存产成品' : '辅料储备',
                value: v.value,
                count: v.count,
                color: catColors[k] || '#94a3b8'
            })),
            reconciliationStatus: variance < 1 ? 'MATCHED' : 'DRIFT',
            ledgerVariance: variance
        };
    }

    /** 🧠 2. 动态 CCC 计算引擎 (全实绩扫描) */
    async calculateCCC(): Promise<CCCMetrics> {
        const agg = await this.repo.getFiscalPeriod(this.fiscalPeriodId);
        const ledger = agg.ledger;

        const getBal = (acc: string) => ledger.filter(e => e.account === acc).reduce((s, e) => s + (e.direction === 'DR' ? e.amount : -e.amount), 0);
        const getOccurrence = (acc: string) => ledger.filter(e => e.account === acc && e.direction === 'CR').reduce((s, e) => s + e.amount, 0);

        const inventory = Math.abs(getBal('INVENTORY_RAW')) + Math.abs(getBal('INVENTORY_FINISHED')) + Math.abs(getBal('WORK_IN_PROGRESS'));
        const ar = getBal('ACCOUNTS_RECEIVABLE'); 
        const ap = Math.abs(getBal('ACCOUNTS_PAYABLE_TRADE')) + Math.abs(getBal('PO_ACCRUAL_PENDING'));
        const bank = getBal('CASH_AT_BANK');
        
        const revenue = getOccurrence('SALES_REVENUE') || 1000000; 
        const cogs = getOccurrence('COST_OF_GOODS_SOLD') || revenue * 0.7;

        const dso = Math.max(0, Math.round((ar / (revenue || 1)) * 30));
        const dio = Math.max(0, Math.round((inventory / (cogs || 1)) * 30));
        const dpo = Math.max(0, Math.round((ap / (cogs || 1)) * 30));

        return {
            dio, dso, dpo,
            ccc: dio + dso - dpo,
            details: { inventory, ar, ap, revenue, cogs, bank }
        };
    }

    /**
     * 📝 Extension note: lightweight manual review record stored in FinanceAggregate.acceptanceSuite.
     * This is the in-memory "Extension table" for audit/governance annotations.
     */
    async addExtensionNote(params: {
        triggerEventId: string;
        subjectId: string;
        actor: string;
        note: string;
        category: 'MANUAL_REVIEW' | 'ROLLBACK_WARNING';
    }): Promise<void> {
        const triggerEventId = String(params.triggerEventId || '').trim();
        const subjectId = String(params.subjectId || '').trim();
        const actor = String(params.actor || 'ADMIN');
        const note = String(params.note || '').trim();
        if (!triggerEventId) throw new Error('triggerEventId is required.');
        if (!note) throw new Error('note is required.');

        const agg = await this.repo.getFiscalPeriod(this.fiscalPeriodId);
        const suite = Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [];
        suite.push({
            kind: 'FINANCE_EXT_NOTE',
            category: params.category,
            triggerEventId,
            subjectId,
            actor,
            note,
            createdAt: new Date().toISOString(),
        });
        agg.acceptanceSuite = suite;
        await this.repo.save(agg);
    }

    async ensureGovernanceTicketForTrigger(params: {
        triggerEventId: string;
        traceToken: string;
        actor: string;
        domainId?: string;
        category: ArbitrationTicket['category'];
        severity: ArbitrationTicket['severity'];
        description: string;
        kind: 'ROLLBACK_ESCALATION' | 'MANUAL_REVIEW_ESCALATION';
    }): Promise<ArbitrationTicket> {
        const triggerEventId = String(params.triggerEventId || '').trim();
        if (!triggerEventId) throw new Error('triggerEventId is required.');
        const actor = String(params.actor || 'ADMIN');

        const agg = await this.repo.getFiscalPeriod(this.fiscalPeriodId);
        const existing = agg.tickets.find((t: any) => t.triggerLogId === triggerEventId && t.status !== 'VOID');
        if (existing) return existing;

        const suite = Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [];
        const alreadyEscalated = suite.some((x: any) => x?.kind === params.kind && x?.triggerEventId === triggerEventId);
        if (!alreadyEscalated) {
            const ticket = await this.openArbitrationTicket({
                sourceTraceToken: params.traceToken,
                triggerLogId: triggerEventId,
                domainId: String(params.domainId || 'FINANCE'),
                category: params.category,
                severity: params.severity,
                description: params.description,
                responsibleActor: actor,
            });
            suite.push({
                kind: params.kind,
                triggerEventId,
                ticketId: ticket.id,
                actor,
                createdAt: new Date().toISOString(),
            });
            agg.acceptanceSuite = suite;
            await this.repo.save(agg);
            return ticket;
        }

        // Fallback: if suite says escalated but ticket is missing, create a new ticket.
        const ticket = await this.openArbitrationTicket({
            sourceTraceToken: params.traceToken,
            triggerLogId: triggerEventId,
            domainId: String(params.domainId || 'FINANCE'),
            category: params.category,
            severity: params.severity,
            description: params.description,
            responsibleActor: actor,
        });
        return ticket;
    }

    async markTicketInvestigatingByTrigger(params: { triggerEventId: string; actor: string }): Promise<void> {
        const triggerEventId = String(params.triggerEventId || '').trim();
        if (!triggerEventId) return;
        const agg = await this.repo.getFiscalPeriod(this.fiscalPeriodId);
        const ticket = agg.tickets.find((t: any) => t.triggerLogId === triggerEventId);
        if (!ticket) return;
        if (ticket.status === 'OPEN') {
            ticket.status = 'INVESTIGATING';
            ticket.responsibleActor = params.actor;
            await this.repo.save(agg);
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

    /** 🖋️ 3. 基于规则的自动记账执行体 */
    async postWithRule(params: {
        ruleCode: string, amount: number, traceToken: string, 
        triggerEventId: string, sourceId: string, description: string,
        entryStatus?: 'COMMITTED' | 'PENDING_ARBITRATION',
        dimensions?: { costCenterId?: string }
    }): Promise<void> {
        const backend = getApiBaseUrl();
        if (backend) {
            const res = await fetch(buildUrl('/api/finance/posting'), {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({
                    ruleCode: params.ruleCode,
                    amount: params.amount,
                    traceToken: params.traceToken,
                    triggerEventId: params.triggerEventId,
                    sourceId: params.sourceId,
                    description: params.description,
                    entryStatus: params.entryStatus,
                }),
            });
            if (!res.ok) {
                const text = await res.text().catch(() => '');
                throw new Error(`Finance posting failed (${res.status}): ${text || res.statusText}`);
            }
        }

        const agg = await this.repo.getFiscalPeriod(this.fiscalPeriodId);
        const rule = agg.rules.find(r => r.master.code === params.ruleCode);
        
        if (!rule) return;

        let snap = agg.snapshots.find(s => s.sourceId === params.sourceId);
        if (!snap) {
            snap = new FinancialContextSnapshot(
                `SNAP-${params.sourceId}`,
                params.sourceId,
                0.13,
                'CNY',
                1.0,
                'AVG',
                new Date(),
                { dimensions: params.dimensions || {} },
            );
            agg.recordSnapshot(snap);
        } else if (params.dimensions && typeof params.dimensions === 'object') {
            // Keep snapshot metadata stable, but allow enriching missing dimensions.
            const md = (snap as any).metadata || {};
            const dims = md.dimensions || {};
            (snap as any).metadata = { ...md, dimensions: { ...dims, ...params.dimensions } };
        }

        // Idempotency guard: do not post twice for the same (triggerEventId, rule).
        // This prevents inflated balances when users run self-tests multiple times.
        if (agg.ledger.some(e => e.triggerEventId === params.triggerEventId && e.ruleVersionId === rule.master.id)) {
            return;
        }

        const bid = `TX-${Date.now()}`;
        const status = params.entryStatus || 'COMMITTED';
        const drEntry = new LedgerEntry(`${bid}-D`, new Date(), params.traceToken, params.triggerEventId, rule.master.id, snap.id, rule.biz.drAccount, 'DR', params.amount, params.description, status);
        const crEntry = new LedgerEntry(`${bid}-C`, new Date(), params.traceToken, params.triggerEventId, rule.master.id, snap.id, rule.biz.crAccount, 'CR', params.amount, params.description, status);
        
        agg.recordEntry(drEntry);
        agg.recordEntry(crEntry);
        await this.repo.save(agg);
    }

    async listFrozenVoucherPacks(params?: { traceToken?: string; sourceId?: string }): Promise<any[]> {
        const traceToken = String(params?.traceToken || '').trim();
        const sourceId = String(params?.sourceId || '').trim();
        const agg = await this.repo.getFiscalPeriod(this.fiscalPeriodId);
        const suite = Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [];
        return suite
            .filter((x: any) => x?.kind === 'VOUCHER_PACK_FROZEN')
            .filter((x: any) => (traceToken ? String(x.traceToken || '') === traceToken : true))
            .filter((x: any) => (sourceId ? Array.isArray(x.sourceIds) && x.sourceIds.includes(sourceId) : true))
            .slice()
            .reverse();
    }

    /**
     * Freeze (solidify) a voucher pack from current ledger state.
     *
     * Design:
     * - Append-only snapshot stored in FinanceAggregate.acceptanceSuite
     * - Idempotent by entry fingerprint
     * - Groups entries by triggerEventId as a "voucher"
     */
    async solidifyVoucherPack(params: {
        traceToken: string;
        sourceIds: string[];
        scope: 'FINAL_CLOSE' | 'ATTEMPT_CLOSE';
        actor?: string;
    }): Promise<{ packId: string; voucherCount: number; entryCount: number }> {
        const traceToken = String(params.traceToken || '').trim();
        const sourceIds = Array.isArray(params.sourceIds) ? params.sourceIds.map((s) => String(s || '').trim()).filter(Boolean) : [];
        const scope = params.scope;
        const actor = String(params.actor || 'SYSTEM').trim() || 'SYSTEM';
        if (!traceToken) throw new Error('traceToken is required.');
        if (sourceIds.length === 0) throw new Error('sourceIds is required.');

        const agg = await this.repo.getFiscalPeriod(this.fiscalPeriodId);
        const suite = Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [];

        const snapshotSourceById = new Map<string, string>(agg.snapshots.map((s: any) => [String(s.id), String(s.sourceId)]));
        const ruleCodeByVersionId = new Map<string, string>(agg.rules.map((r: any) => [String(r.master.id), String(r.master.code)]));

        const candidates = agg.ledger
            .filter((e: any) => String(e.traceToken || '') === traceToken)
            .filter((e: any) => String(e.status || '') !== 'REVERSED')
            .filter((e: any) => {
                const src = snapshotSourceById.get(String(e.contextSnapshotId || '')) || '';
                return src && sourceIds.includes(src);
            });

        const fingerprint = candidates
            .slice()
            .sort((a: any, b: any) => String(a.id).localeCompare(String(b.id)))
            .map((e: any) => `${e.id}|${e.ruleVersionId}|${e.account}|${e.direction}|${e.amount}|${e.status}`)
            .join('\n');

        const entryFingerprint = this.stableId('FP', `${traceToken}|${sourceIds.join(',')}|${fingerprint}`);
        const existing = suite.find(
            (x: any) => x?.kind === 'VOUCHER_PACK_FROZEN' && String(x.traceToken || '') === traceToken && String(x.entryFingerprint || '') === entryFingerprint && x.scope === scope,
        );
        if (existing) {
            return {
                packId: String(existing.packId),
                voucherCount: Array.isArray(existing.vouchers) ? existing.vouchers.length : 0,
                entryCount: Array.isArray(existing.entryIds) ? existing.entryIds.length : 0,
            };
        }

        const byTrigger = new Map<string, any[]>();
        for (const e of candidates) {
            const k = String(e.triggerEventId || '').trim() || 'UNKNOWN_TRIGGER';
            if (!byTrigger.has(k)) byTrigger.set(k, []);
            byTrigger.get(k)!.push(e);
        }

        const triggers = Array.from(byTrigger.keys()).sort();
        const vouchers = triggers.map((triggerEventId, idx) => {
            const entries = (byTrigger.get(triggerEventId) || []).slice().sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime());
            const postingDateIso = entries[0]?.date ? new Date(entries[0].date).toISOString() : new Date().toISOString();
            const descriptions = new Set(entries.map((e: any) => String(e.description || '').trim()).filter(Boolean));
            const description = descriptions.size === 1 ? Array.from(descriptions)[0] : `Composite posting for ${triggerEventId}`;

            const src = snapshotSourceById.get(String(entries[0]?.contextSnapshotId || '')) || '';
            const entryIds = entries.map((e: any) => String(e.id));
            const ruleCodes = Array.from(new Set(entries.map((e: any) => ruleCodeByVersionId.get(String(e.ruleVersionId)) || String(e.ruleVersionId)))).sort();

            return {
                voucherId: this.stableId('VCH', `${traceToken}|${triggerEventId}|${sourceIds.join(',')}`),
                voucherNo: `VCH-${String(idx + 1).padStart(4, '0')}`,
                postingDateIso,
                traceToken,
                sourceId: src,
                triggerEventId,
                description,
                ruleCodes,
                entryIds,
                lines: entries.map((e: any) => ({
                    account: String(e.account),
                    direction: e.direction,
                    amount: Number(e.amount) || 0,
                    status: String(e.status || 'COMMITTED'),
                })),
            };
        });

        const packId = this.stableId('VPK', `${traceToken}|${scope}|${entryFingerprint}`);
        const entryIds = candidates.map((e: any) => String(e.id));

        suite.push({
            kind: 'VOUCHER_PACK_FROZEN',
            packId,
            entryFingerprint,
            scope,
            traceToken,
            sourceIds,
            entryIds,
            vouchers,
            actor,
            createdAtIso: new Date().toISOString(),
        });
        agg.acceptanceSuite = suite;
        await this.repo.save(agg);

        return { packId, voucherCount: vouchers.length, entryCount: entryIds.length };
    }

    /**
     * 🔁 Red-storno rollback: generate reversing entries for all ledger entries posted by triggerEventId.
     * This is the financial "undo" primitive for governance/audit.
     */
    async rollbackByTriggerEvent(params: {
        triggerEventId: string;
        reason: string;
        actor: string;
        amountOverride?: number;
        amountRatio?: number;
    }): Promise<void> {
        const triggerEventId = String(params.triggerEventId || '').trim();
        const reason = String(params.reason || '').trim();
        const actor = String(params.actor || 'ADMIN');
        const amountOverrideRaw = Number((params as any).amountOverride);
        const amountRatioRaw = Number((params as any).amountRatio);
        if (!triggerEventId) throw new Error('triggerEventId is required for rollback.');
        if (!reason) throw new Error('rollback reason is required.');

        const agg = await this.repo.getFiscalPeriod(this.fiscalPeriodId);
        const originals = agg.ledger.filter(e => e.triggerEventId === triggerEventId && e.status === 'COMMITTED');
        if (originals.length === 0) return;

        const totalDr = originals.filter(e => e.direction === 'DR').reduce((s, e) => s + Math.abs(Number(e.amount) || 0), 0);
        let ratio = 1;
        if (Number.isFinite(amountRatioRaw) && amountRatioRaw > 0 && amountRatioRaw < 1) {
            ratio = amountRatioRaw;
        } else if (Number.isFinite(amountOverrideRaw) && amountOverrideRaw > 0 && totalDr > 0) {
            ratio = Math.min(1, amountOverrideRaw / totalDr);
        }
        const isFullRollback = ratio >= 0.999;

        const reversalTriggerId = `ROLLBACK-${triggerEventId}-${Date.now()}`;
        const uniqueSuffix = Math.random().toString(36).substring(2, 8);

        for (const e of originals) {
            const reversedDirection = e.direction === 'DR' ? 'CR' : 'DR';
            const entryId = `REV-${Date.now()}-${uniqueSuffix}-${e.id}`;
            const amount = Math.round((Number(e.amount) || 0) * ratio * 100) / 100;
            const reversal = new LedgerEntry(
                entryId,
                new Date(),
                e.traceToken,
                reversalTriggerId,
                e.ruleVersionId,
                e.contextSnapshotId,
                e.account,
                reversedDirection,
                amount,
                `[ROLLBACK${isFullRollback ? '' : ':PARTIAL'}] ${reason} (actor=${actor}) :: reverses ${e.id}`,
                'COMMITTED',
            );
            agg.recordEntry(reversal);
            if (isFullRollback) {
                e.status = 'REVERSED';
            }
        }

        await this.repo.save(agg);
    }

    /**
     * Rolling mean baseline for gating: computed from ledger entries by (ruleCode, sourceId).
     * We use DR entries only to avoid double-counting (DR+CR).
     */
    async getRollingMeanBaseline(params: {
        ruleCode: string;
        sourceId: string;
        windowSize?: number;
    }): Promise<number | undefined> {
        const windowSize = Math.max(1, params.windowSize ?? 20);
        const agg = await this.repo.getFiscalPeriod(this.fiscalPeriodId);
        const rule = agg.rules.find(r => r.master.code === params.ruleCode);
        if (!rule) return undefined;

        const snapshotSourceById = new Map<string, string>();
        agg.snapshots.forEach(s => snapshotSourceById.set(s.id, s.sourceId));

        const amounts: number[] = [];
        for (const entry of agg.ledger) {
            if (entry.direction !== 'DR') continue;
            if (entry.ruleVersionId !== rule.master.id) continue;

            const sourceId = snapshotSourceById.get(entry.contextSnapshotId);
            if (sourceId !== params.sourceId) continue;

            amounts.push(entry.amount);
            if (amounts.length >= windowSize) break; // ledger is newest-first (unshift)
        }

        if (amounts.length === 0) return undefined;
        const sum = amounts.reduce((a, b) => a + b, 0);
        return sum / amounts.length;
    }

    /**
     * Create an arbitration ticket when gating blocks auto-posting.
     * This becomes the governance entrypoint for causal tracing and human/AI resolution.
     */
    async openArbitrationTicket(params: {
        sourceTraceToken: string;
        triggerLogId: string;
        domainId: string;
        category: ArbitrationTicket['category'];
        severity: ArbitrationTicket['severity'];
        description: string;
        responsibleActor?: string;
    }): Promise<ArbitrationTicket> {
        const agg = await this.repo.getFiscalPeriod(this.fiscalPeriodId);

        const uniqueSuffix = Math.random().toString(36).substring(2, 8);
        const ticket = new ArbitrationTicket(
            `ARB-${Date.now()}-${uniqueSuffix}`,
            params.sourceTraceToken,
            params.triggerLogId,
            params.domainId,
            params.category,
            params.description,
            'OPEN',
            params.severity,
            new Date(),
            null,
            undefined,
            params.responsibleActor
        );

        agg.addTicket(ticket);
        await this.repo.save(agg);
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

        // Publish a governance pulse for causal replay/auditing.
        await causalEngine.publishState({
            id: `PULSE-ARB-${Date.now()}-${uniqueSuffix}`,
            eventType: 'ArbitrationTicketOpened@v1',
            domainId: 'GOVERNANCE',
            traceToken: params.sourceTraceToken,
            subjectId: ticket.id,
            decisionOutput: {
                triggerLogId: params.triggerLogId,
                sourceDomainId: params.domainId,
                category: params.category,
                severity: params.severity,
                description: params.description,
            },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED',
        });

        return ticket;
    }

    async receiveInvoice(data: { poId: string, invoiceNo: string, amount: number, vendorId: string, taxAmount?: number, receivedAtIso?: string, note?: string, traceTokenOverride?: string }): Promise<void> {
        const agg = await this.repo.getFiscalPeriod(this.fiscalPeriodId);
        const uniqueSuffix = Math.random().toString(36).substring(2, 8);
        const receivedAt = data.receivedAtIso ? new Date(data.receivedAtIso) : new Date();
        const taxAmount = Number.isFinite(Number(data.taxAmount)) ? Number(data.taxAmount) : data.amount * 0.13;
        const iv = new FinancialInvoice(`IV-${Date.now()}-${uniqueSuffix}`, data.invoiceNo, data.poId, data.vendorId, data.amount, taxAmount, receivedAt, 'PENDING', 0);
        agg.recordInvoice(iv);
        await this.repo.save(agg);

        // Assetization anchor: link invoice -> PO -> skuIds (best-effort).
        let skuIds: string[] = [];
        if (isProcurementBackendEnabled()) {
            try {
                const po = await getProcurementOrder(data.poId);
                skuIds = (po?.lines || []).map(l => String(l.skuId || '').trim()).filter(Boolean);
            } catch {
                // Ignore: backend PO may not exist yet.
            }
        } else {
            const po = await procurementRepo.findById(data.poId);
            skuIds = (po?.lines || []).map(l => String(l.skuId || '').trim()).filter(Boolean);
        }
        for (const skuId of skuIds) {
            // eslint-disable-next-line no-await-in-loop
            await skuRegistryService.ensureSku(skuId);
        }

        // Publish invoice arrival as a causal pulse so auto-posting can run P2P_MATCH when matched.
        const traceToken = typeof data.traceTokenOverride === 'string' && data.traceTokenOverride.trim()
            ? data.traceTokenOverride.trim()
            : `TRC-PO-${data.poId}`;
        await causalEngine.publishState({
            id: `IV-RECEIVED-${Date.now()}-${uniqueSuffix}`,
            eventType: 'InvoiceReceived@v1',
            domainId: 'FINANCE',
            traceToken,
            subjectId: data.poId,
            idempotencyKey: `finance:po:invoice_received:${data.poId}:${data.invoiceNo}`,
            decisionOutput: {
                ...data,
                taxAmount,
                receivedAtIso: receivedAt.toISOString(),
                currency: 'CNY',
                skuIds,
                legacyTraceToken: `TRC-PO-${data.poId}`,
            },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED',
        });

        // Update invoice state to MATCHED if reconciliation is now clean (best-effort).
        try {
            const rows = await financeCausalService.getP2PReconciliation();
            const row = rows.find(r => r.poId === data.poId);
            if (row?.matchStatus === 'MATCHED') {
                const agg2 = await this.repo.getFiscalPeriod(this.fiscalPeriodId);
                const found = agg2.invoices.find(x => x.id === iv.id);
                if (found) found.status = 'MATCHED';
                await this.repo.save(agg2);
            }
        } catch {
            // Ignore: matching is a derived view, invoice can still be paid later.
        }
    }

    /** 💰 4. 核准并释放支付 */
    async releasePayment(poId: string, params?: { payAmount?: number; method?: string; note?: string }, traceTokenOverride?: string): Promise<void> {
        const agg = await this.repo.getFiscalPeriod(this.fiscalPeriodId);
        const invoices = agg.invoices.filter(iv => iv.poId === poId);
        if (invoices.length === 0) throw new Error("Invoice not found for PO");

        const totalInvoiced = invoices.reduce((s, x) => s + (Number(x.amount) || 0), 0);
        const totalPaid = invoices.reduce((s, x) => s + (Number((x as any).paidAmount) || 0), 0);
        const outstanding = Math.max(0, totalInvoiced - totalPaid);
        if (outstanding <= 0.0001) return;

        // Backend gate: enforce PO_APPROVED + GR + IV + no blocking issues before payment.
        try {
            const gate = await getP2PReadSideGate(poId);
            if (!gate.ok) {
                const reason = gate.reasons && gate.reasons.length > 0 ? gate.reasons.join(' | ') : 'P2P gate blocked';
                throw new Error(`Payment is blocked by gate: ${reason}`);
            }
        } catch (e: any) {
            const msg = String(e?.message || e || 'P2P gate check failed.');
            throw new Error(msg);
        }

        // Enforce 3-way match before payment.
        const rows = await financeCausalService.getP2PReconciliation();
        const row = rows.find(r => r.poId === poId);
        if (!row || row.matchStatus !== 'MATCHED') {
            throw new Error('Payment is blocked: PO is not MATCHED (GR/IV).');
        }

        const payAmountRaw = params?.payAmount;
        const payAmount = Number.isFinite(Number(payAmountRaw)) ? Number(payAmountRaw) : outstanding;
        if (!Number.isFinite(payAmount) || payAmount <= 0) throw new Error('payAmount must be > 0.');
        if (payAmount > outstanding + 0.0001) throw new Error(`payAmount exceeds outstanding (${outstanding}).`);

        // 发布支付确认脉冲，触发自动对冲记账
        const traceToken = typeof traceTokenOverride === 'string' && traceTokenOverride.trim()
            ? traceTokenOverride.trim()
            : `TRC-PO-${poId}`;

        // Allocate payment across invoices in received order (oldest first).
        let remaining = payAmount;
        const byDate = invoices.slice().sort((a, b) => new Date(a.receivedAt).getTime() - new Date(b.receivedAt).getTime());
        for (const iv of byDate) {
            const already = Number((iv as any).paidAmount) || 0;
            const ivOutstanding = Math.max(0, Number(iv.amount) - already);
            if (ivOutstanding <= 0) continue;
            const take = Math.min(ivOutstanding, remaining);
            (iv as any).paidAmount = already + take;
            remaining -= take;
            if ((iv as any).paidAmount >= Number(iv.amount) - 0.0001) iv.status = 'PAID';
            else iv.status = 'PARTIAL';
            if (remaining <= 0.0001) break;
        }

        await causalEngine.publishState({
            id: `PAY-${Date.now()}`,
            eventType: 'ProcurementPaymentReleased@v1',
            domainId: 'FINANCE',
            traceToken,
            subjectId: poId,
            idempotencyKey: `finance:po:payment_released:${poId}`,
            decisionOutput: {
                poId,
                amount: payAmount,
                currency: 'CNY',
                method: String(params?.method || 'BANK_TRANSFER'),
                paidAtIso: new Date().toISOString(),
                note: String(params?.note || ''),
                legacyTraceToken: `TRC-PO-${poId}`,
            },
            confidence: 1.0, occurredOn: new Date(), status: 'COMMITTED'
        });

        await this.repo.save(agg);
    }

    async getMacroStats() { return { operatingExpenses: 450000 }; }
    async pushToAudit(p: any) { return "OK"; }
    async getOrderProfitDetails(orderId: string) { return null; }
}

export const financeService = new FinanceService();
