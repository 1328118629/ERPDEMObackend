import { causalEngine } from '../../core/CausalEngine';
import { productionRepo } from '../../infrastructure/ProductionRepo';
import type { ProjectionDoc, ProjectionResult } from './types';

export type MesDocType = 'MANUFACTURING_ORDER' | 'MATERIAL_ISSUE' | 'OPERATION_REPORT' | 'QUALITY_CHECK' | 'FG_PUTAWAY';
export type MesAnchorType = 'PUTAWAY_EVENT' | 'OP_PROGRESS_EVENT' | 'PROCESS_COMPLETED_EVENT' | 'MATERIAL_ISSUE_EVENT' | 'MO_CREATED_EVENT' | 'MO_ID';

export type MesMetrics = {
    plannedQty: number;
    completedQty: number;
    putawayQty: number;

    hasMoCreatedEvent: number;
    hasMaterialIssueEvent: number;
    hasOperationProgressEvent: number;
    hasProcessCompletedEvent: number;
    hasPutawayEvent: number;

    qcTargetQty: number;
    qcCompletedQty: number;
    qcPassed: number;

    hasAssignedMachine: number;
    machineOnline: number;
};

export type MesProjection = ProjectionResult<'MES', 'MO_ID', MesDocType, MesAnchorType, MesMetrics>;

function lastLog(history: any[], moId: string, eventType: string): any | null {
    for (let i = history.length - 1; i >= 0; i--) {
        const h: any = history[i];
        if (String(h.eventType) !== eventType) continue;
        if (String(h.subjectId) === moId) return h;
        const ref = String(h.decisionOutput?.referenceId || '').trim();
        if (ref && ref === moId) return h;
        const mid = String(h.decisionOutput?.moId || '').trim();
        if (mid && mid === moId) return h;
    }
    return null;
}

export async function buildMesProjection(moId: string): Promise<MesProjection | null> {
    const mid = String(moId || '').trim();
    if (!mid) return null;

    const mo = await productionRepo.findById(mid);
    if (!mo) return null;

    const history = causalEngine.getFullHistory();
    const traceToken = `TRC-PROD-${mid}`;

    const created = lastLog(history, mid, 'ProductionTaskCreated@v1');
    const lastMat = lastLog(history, mid, 'MaterialsIssuedToMo@v1');
    const lastProc = lastLog(history, mid, 'ProcessCompleted@v1');
    const lastOp = lastLog(history, mid, 'ProductionOperationProgressed@v1');
    const lastPut = lastLog(history, mid, 'FinishedGoodsPutawayConfirmed@v1');

    const qcOp =
        Array.isArray(mo.master.operations)
            ? mo.master.operations.find((o) => String(o.name || '').toUpperCase() === 'QC') || null
            : null;
    const qcTargetQty = qcOp ? Number(qcOp.targetQty || 0) : 0;
    const qcCompletedQty = qcOp ? Number(qcOp.completedQty || 0) : 0;
    const qcPassed = qcTargetQty > 0 && qcCompletedQty >= qcTargetQty ? 1 : 0;

    const issues: string[] = [];
    if (!created) issues.push('MISSING_MO_CREATED_EVENT');
    if (!lastMat) issues.push('MISSING_MATERIAL_ISSUE_EVENT');
    if (lastMat && Array.isArray(lastMat.decisionOutput?.lotAllocations) && lastMat.decisionOutput.lotAllocations.length === 0) {
        issues.push('MISSING_WMS_LOT_EVIDENCE');
    }
    if (!lastOp) issues.push('MISSING_OPERATION_PROGRESS_EVENT');
    if (!lastProc) issues.push('MISSING_PROCESS_COMPLETED_EVENT');
    if (qcTargetQty > 0 && qcPassed === 0) issues.push('QC_NOT_COMPLETED');
    if (!lastPut) issues.push('MISSING_FG_PUTAWAY_EVENT');

    const machineId = String(mo.assignedMachineId || '').trim();
    const hasAssignedMachine = machineId ? 1 : 0;
    const machines = await productionRepo.findMachines();
    const machine = machineId ? machines.find((m) => String(m.id) === machineId) : undefined;
    const machineOnline = machine ? (machine.state === 'OFFLINE' ? 0 : 1) : 0;

    const isClosed =
        Boolean(created) &&
        Boolean(lastMat) &&
        Boolean(lastOp) &&
        Boolean(lastProc) &&
        Boolean(lastPut) &&
        (qcTargetQty === 0 || qcPassed === 1);

    const primaryAnchor: { type: MesAnchorType; id: string } =
        lastPut
            ? { type: 'PUTAWAY_EVENT', id: String(lastPut.id) }
            : lastOp
                ? { type: 'OP_PROGRESS_EVENT', id: String(lastOp.id) }
                : lastProc
                    ? { type: 'PROCESS_COMPLETED_EVENT', id: String(lastProc.id) }
                    : lastMat
                        ? { type: 'MATERIAL_ISSUE_EVENT', id: String(lastMat.id) }
                        : created
                            ? { type: 'MO_CREATED_EVENT', id: String(created.id) }
                            : { type: 'MO_ID', id: mid };

    const docs: Array<ProjectionDoc<MesDocType>> = [];
    docs.push({
        docType: 'MANUFACTURING_ORDER',
        docId: mid,
        status: isClosed ? 'CLOSED' : 'OPEN',
        amount: 0,
        currency: 'CNY',
        traceToken,
        evidence: { moId: mid, skuId: String(mo.master.skuId || ''), status: String(mo.master.status || '') },
    });
    docs.push({
        docType: 'MATERIAL_ISSUE',
        docId: lastMat ? `GI-${String(lastMat.id)}` : `GI-${mid}`,
        status: lastMat ? 'POSTED' : 'MISSING',
        amount: Number(lastMat?.decisionOutput?.issuedValue || 0),
        currency: 'CNY',
        traceToken,
        evidence: { moId: mid, lotAllocations: Array.isArray(lastMat?.decisionOutput?.lotAllocations) ? lastMat.decisionOutput.lotAllocations : [] },
    });
    docs.push({
        docType: 'OPERATION_REPORT',
        docId: lastOp ? `OP-${String(lastOp.id)}` : `OP-${mid}`,
        status: lastOp ? 'POSTED' : 'MISSING',
        amount: Number(mo.master.completedQty || 0),
        currency: 'CNY',
        traceToken,
        evidence: { moId: mid, operations: Array.isArray(mo.master.operations) ? mo.master.operations : [] },
    });
    docs.push({
        docType: 'QUALITY_CHECK',
        docId: `QC-${mid}`,
        status: qcTargetQty > 0 ? (qcPassed ? 'POSTED' : 'OPEN') : 'MISSING',
        amount: qcCompletedQty,
        currency: 'CNY',
        traceToken,
        evidence: { moId: mid, qcTargetQty, qcCompletedQty, qcPassed: Boolean(qcPassed) },
    });
    docs.push({
        docType: 'FG_PUTAWAY',
        docId: lastPut ? `PUT-${String(lastPut.id)}` : `PUT-${mid}`,
        status: lastPut ? 'POSTED' : 'MISSING',
        amount: Number(lastPut?.decisionOutput?.putawayQty || 0),
        currency: 'CNY',
        traceToken,
        evidence: { moId: mid, totalPutawayQty: Number(mo.putawayQty || 0) },
    });

    return {
        domainId: 'MES',
        key: { type: 'MO_ID', id: mid },
        traceToken,
        anchor: {
            primary: primaryAnchor,
            related: {
                createdEventId: created ? String(created.id) : undefined,
                materialIssueEventId: lastMat ? String(lastMat.id) : undefined,
                processCompletedEventId: lastProc ? String(lastProc.id) : undefined,
                opProgressEventId: lastOp ? String(lastOp.id) : undefined,
                putawayEventId: lastPut ? String(lastPut.id) : undefined,
            },
        },
        docs,
        metrics: {
            plannedQty: Number(mo.master.plannedQty || 0),
            completedQty: Number(mo.master.completedQty || 0),
            putawayQty: Number(mo.putawayQty || 0),

            hasMoCreatedEvent: created ? 1 : 0,
            hasMaterialIssueEvent: lastMat ? 1 : 0,
            hasOperationProgressEvent: lastOp ? 1 : 0,
            hasProcessCompletedEvent: lastProc ? 1 : 0,
            hasPutawayEvent: lastPut ? 1 : 0,

            qcTargetQty,
            qcCompletedQty,
            qcPassed,

            hasAssignedMachine,
            machineOnline,
        },
        issues,
        isClosed,
    };
}

























