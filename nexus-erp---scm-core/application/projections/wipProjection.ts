import { causalEngine } from '../../core/CausalEngine';
import { financeRepo } from '../../infrastructure/FinanceRepo';
import { productionRepo } from '../../infrastructure/ProductionRepo';
import type { ProjectionDoc, ProjectionResult } from './types';

export type WipDocType = 'MANUFACTURING_ORDER' | 'MATERIAL_ISSUE' | 'LABOR_OVERHEAD_APPLY' | 'CLOSE_TO_FG';
export type WipAnchorType = 'FIN_CONTEXT_SNAPSHOT' | 'PUTAWAY_EVENT' | 'PROCESS_COMPLETED_EVENT' | 'MATERIAL_ISSUE_EVENT' | 'MO_ID';

export type WipMetrics = {
    plannedQty: number;
    completedQty: number;
    putawayQty: number;

    materialIssued: number;
    laborApplied: number;
    overheadApplied: number;
    fgPutawayValue: number;
    wipDebits: number;
    wipCredits: number;
    delta: number;
};

export type WipProjection = ProjectionResult<'WIP', 'MO_ID', WipDocType, WipAnchorType, WipMetrics>;

function lastLog(history: any[], moId: string, eventType: string): any | null {
    for (let i = history.length - 1; i >= 0; i--) {
        const h: any = history[i];
        if (String(h.eventType) !== eventType) continue;
        if (String(h.subjectId) === moId) return h;
        const ref = String(h.decisionOutput?.referenceId || '').trim();
        if (ref && ref === moId) return h;
    }
    return null;
}

function lastPutawayLog(history: any[], moId: string): any | null {
    for (let i = history.length - 1; i >= 0; i--) {
        const h: any = history[i];
        if (String(h.eventType) !== 'PhysicalStockAdjusted@v1') continue;
        const reason = String(h.decisionOutput?.reason || '');
        if (!reason.includes('Putaway from')) continue;
        if (reason.toLowerCase().includes('rollback')) continue;
        const ref = String(h.decisionOutput?.referenceId || '').trim();
        if (ref === moId) return h;
    }
    return null;
}

function snapshotIdForSource(finAgg: any, sourceId: string): string {
    for (const s of finAgg.snapshots || []) {
        if (String((s as any).sourceId || '') === sourceId) return String((s as any).id || '');
    }
    return '';
}

function sumByTrigger(finAgg: any, ruleIdByCode: Map<string, string>, direction: 'DR' | 'CR', ruleCode: string, triggerEventId: string, account?: string): number {
    const rid = ruleIdByCode.get(ruleCode);
    if (!rid) return 0;
    return finAgg.ledger
        .filter((e: any) => e.direction === direction)
        .filter((e: any) => e.ruleVersionId === rid)
        .filter((e: any) => e.triggerEventId === triggerEventId)
        .filter((e: any) => (account ? e.account === account : true))
        .reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
}

export async function buildWipProjection(moId: string): Promise<WipProjection | null> {
    const mid = String(moId || '').trim();
    if (!mid) return null;

    const [mo, finAgg] = await Promise.all([productionRepo.findById(mid), financeRepo.getFiscalPeriod('FY2024-LIVE')]);
    if (!mo) return null;

    const history = causalEngine.getFullHistory();
    const traceToken = `TRC-PROD-${mid}`;

    const lastMat = lastLog(history, mid, 'MaterialsIssuedToMo@v1');
    const lastProc = lastLog(history, mid, 'ProcessCompleted@v1');
    const lastPut = lastPutawayLog(history, mid);

    const ruleIdByCode = new Map<string, string>(finAgg.rules.map((r: any) => [String(r.master.code), String(r.master.id)]));
    const snapId = snapshotIdForSource(finAgg, mid);

    const materialIssued = lastMat ? sumByTrigger(finAgg, ruleIdByCode, 'DR', 'WIP_MATERIAL_ISSUE', String(lastMat.id), 'WORK_IN_PROGRESS') : 0;
    const laborApplied = lastProc ? sumByTrigger(finAgg, ruleIdByCode, 'DR', 'WIP_LABOR_APPLY', String(lastProc.id), 'WORK_IN_PROGRESS') : 0;
    const overheadApplied = lastProc ? sumByTrigger(finAgg, ruleIdByCode, 'DR', 'WIP_OVERHEAD_APPLY', String(lastProc.id), 'WORK_IN_PROGRESS') : 0;
    const fgPutawayValue = lastPut ? sumByTrigger(finAgg, ruleIdByCode, 'DR', 'WIP_CLOSE_TO_FG', String(lastPut.id), 'INVENTORY_FINISHED') : 0;
    const wipCredits = lastPut ? sumByTrigger(finAgg, ruleIdByCode, 'CR', 'WIP_CLOSE_TO_FG', String(lastPut.id), 'WORK_IN_PROGRESS') : 0;

    const wipDebits = materialIssued + laborApplied + overheadApplied;
    const delta = wipDebits - wipCredits;

    const issues: string[] = [];
    if (!lastMat) issues.push('MISSING_MATERIAL_ISSUE_EVENT');
    if (lastMat && materialIssued <= 0.0001) issues.push('MISSING_MATERIAL_POSTING');
    if (!lastProc) issues.push('MISSING_PROCESS_COMPLETED_EVENT');
    if (lastProc && laborApplied + overheadApplied <= 0.0001) issues.push('MISSING_LABOR_OH_POSTING');
    if (!lastPut) issues.push('MISSING_PUTAWAY_EVENT');
    if (lastPut && fgPutawayValue <= 0.0001) issues.push('MISSING_CLOSE_TO_FG_POSTING');
    if (wipDebits > 0.0001 && wipCredits > 0.0001 && Math.abs(delta) > 1e-6) issues.push('WIP_NOT_CLEARED');

    const isClosed = wipDebits > 0.0001 && fgPutawayValue > 0.0001 && wipCredits > 0.0001 && Math.abs(delta) < 1e-6;

    const primaryAnchor: { type: WipAnchorType; id: string } =
        snapId
            ? { type: 'FIN_CONTEXT_SNAPSHOT', id: snapId }
            : lastPut
                ? { type: 'PUTAWAY_EVENT', id: String(lastPut.id) }
                : lastProc
                    ? { type: 'PROCESS_COMPLETED_EVENT', id: String(lastProc.id) }
                    : lastMat
                        ? { type: 'MATERIAL_ISSUE_EVENT', id: String(lastMat.id) }
                        : { type: 'MO_ID', id: mid };

    const docs: Array<ProjectionDoc<WipDocType>> = [];
    docs.push({
        docType: 'MANUFACTURING_ORDER',
        docId: mid,
        status: isClosed ? 'CLOSED' : 'OPEN',
        amount: 0,
        currency: 'CNY',
        traceToken,
        evidence: { moId: mid, skuId: String(mo.master.skuId || '') },
    });
    docs.push({
        docType: 'MATERIAL_ISSUE',
        docId: lastMat ? `GI-${String(lastMat.id)}` : `GI-${mid}`,
        status: lastMat ? (materialIssued > 0.0001 ? 'POSTED' : 'OPEN') : 'MISSING',
        amount: materialIssued,
        currency: 'CNY',
        traceToken,
        evidence: { moId: mid, triggerEventId: lastMat ? String(lastMat.id) : undefined },
    });
    docs.push({
        docType: 'LABOR_OVERHEAD_APPLY',
        docId: lastProc ? `WIP-ABS-${String(lastProc.id)}` : `WIP-ABS-${mid}`,
        status: lastProc ? (laborApplied + overheadApplied > 0.0001 ? 'POSTED' : 'OPEN') : 'MISSING',
        amount: laborApplied + overheadApplied,
        currency: 'CNY',
        traceToken,
        evidence: { moId: mid, triggerEventId: lastProc ? String(lastProc.id) : undefined },
    });
    docs.push({
        docType: 'CLOSE_TO_FG',
        docId: lastPut ? `CL-${String(lastPut.id)}` : `CL-${mid}`,
        status: lastPut ? (isClosed ? 'CLOSED' : fgPutawayValue > 0.0001 ? 'POSTED' : 'OPEN') : 'MISSING',
        amount: fgPutawayValue,
        currency: 'CNY',
        traceToken,
        evidence: { moId: mid, triggerEventId: lastPut ? String(lastPut.id) : undefined },
    });

    return {
        domainId: 'WIP',
        key: { type: 'MO_ID', id: mid },
        traceToken,
        anchor: {
            primary: primaryAnchor,
            related: {
                matEventId: lastMat ? String(lastMat.id) : undefined,
                procEventId: lastProc ? String(lastProc.id) : undefined,
                putawayEventId: lastPut ? String(lastPut.id) : undefined,
                snapshotId: snapId || undefined,
            },
        },
        docs,
        metrics: {
            plannedQty: Number((mo as any).master?.plannedQty) || 0,
            completedQty: Number((mo as any).master?.completedQty) || 0,
            putawayQty: Number((mo as any).putawayQty) || 0,
            materialIssued,
            laborApplied,
            overheadApplied,
            fgPutawayValue,
            wipDebits,
            wipCredits,
            delta,
        },
        issues,
        isClosed,
    };
}

























