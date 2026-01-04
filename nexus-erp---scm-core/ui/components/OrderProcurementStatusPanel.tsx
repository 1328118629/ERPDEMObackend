import React, { useEffect, useMemo, useState } from 'react';
import { causalEngine } from '../../core/CausalEngine';
import { Card, Badge } from './SharedUI';
import { StateLog } from '../../types';

const UI_TEXT = {
  TITLE: 'Order procurement',
  SUBTITLE: 'Cross-module view from StateLog pulses',
  NO_DATA: 'No procurement pulses found for this order/trace yet.',
  STAGE_NONE: 'NONE',
  STAGE_REQ: 'REQ_SENT',
  STAGE_PO: 'PO_CREATED',
  STAGE_APPROVED: 'APPROVED',
  STAGE_LOGISTICS: 'LOGISTICS',
  STAGE_DELIVERED: 'DELIVERED',
} as const;

type Stage =
  | typeof UI_TEXT.STAGE_NONE
  | typeof UI_TEXT.STAGE_REQ
  | typeof UI_TEXT.STAGE_PO
  | typeof UI_TEXT.STAGE_APPROVED
  | typeof UI_TEXT.STAGE_LOGISTICS
  | typeof UI_TEXT.STAGE_DELIVERED;

export interface OrderProcurementStatusPanelProps {
  orderId: string;
  traceToken: string;
  onNavigate?: (moduleId: string) => void;
  className?: string;
  maxLogs?: number;
}

function safeIso(d: any): string {
  try {
    return new Date(d).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

function isRelevantProcurementLog(log: StateLog): boolean {
  const et = String(log.eventType || '');
  if (et === 'OrderProcurementStateUpdated@v1') return true;
  if (et.startsWith('PurchaseRequest')) return true;
  if (et === 'OrderApproved@v1' && String(log.domainId || '') === 'PROCUREMENT') return true;
  if (et === 'LogisticsBookingSuggested@v1') return true;
  if (et === 'ShipmentDelivered@v1') return true;
  if (et === 'SupplierCommitmentUpdated@v1') return true;
  return false;
}

function deriveStage(logs: StateLog[]): Stage {
  const hasReq = logs.some((l) => String(l.eventType || '').startsWith('PurchaseRequestSubmitted'));
  const hasLinked = logs.some((l) => String(l.eventType || '') === 'PurchaseRequestLinkedToPo@v1');
  const hasApproved = logs.some(
    (l) => String(l.eventType || '') === 'OrderApproved@v1' && String(l.domainId || '') === 'PROCUREMENT',
  );
  const hasLogistics = logs.some((l) => String(l.eventType || '') === 'LogisticsBookingSuggested@v1');
  const hasDelivered = logs.some((l) => String(l.eventType || '') === 'ShipmentDelivered@v1');

  if (hasDelivered) return UI_TEXT.STAGE_DELIVERED;
  if (hasLogistics) return UI_TEXT.STAGE_LOGISTICS;
  if (hasApproved) return UI_TEXT.STAGE_APPROVED;
  if (hasLinked) return UI_TEXT.STAGE_PO;
  if (hasReq) return UI_TEXT.STAGE_REQ;
  return UI_TEXT.STAGE_NONE;
}

function findLatestOrderProcState(orderId: string, traceToken: string, history: StateLog[]) {
  const matches = history.filter(
    (h) =>
      String(h.eventType || '') === 'OrderProcurementStateUpdated@v1' &&
      String(h.subjectId || '').trim() === orderId &&
      String(h.traceToken || '').trim() === traceToken,
  );
  return matches.sort((a, b) => new Date(a.occurredOn).getTime() - new Date(b.occurredOn).getTime()).slice(-1)[0];
}

function findLatestLinkedPoId(orderId: string, traceToken: string, history: StateLog[]): string | null {
  const candidates = history
    .filter((h) => String(h.eventType || '') === 'PurchaseRequestLinkedToPo@v1' && String(h.traceToken || '') === traceToken)
    .filter((h) => String((h as any)?.decisionOutput?.sourceOrderId || '').trim() === orderId);

  const last = candidates.sort((a, b) => new Date(a.occurredOn).getTime() - new Date(b.occurredOn).getTime()).slice(-1)[0];
  const poId = String((last as any)?.decisionOutput?.poId || '').trim();
  return poId || null;
}

export const OrderProcurementStatusPanel: React.FC<OrderProcurementStatusPanelProps> = ({
  orderId,
  traceToken,
  className,
  maxLogs = 10,
}) => {
  const safeOrderId = String(orderId || '').trim();
  const safeTrace = String(traceToken || '').trim();
  const [pulse, setPulse] = useState(0);

  useEffect(() => {
    const tick = () => setPulse((p) => p + 1);
    causalEngine.onConfigChange(tick);
    const t = window.setInterval(tick, 1500);
    return () => window.clearInterval(t);
  }, []);

  const history = useMemo(() => causalEngine.getFullHistory(), [pulse]);

  const relevantLogs = useMemo(() => {
    if (!safeTrace) return [];
    return history
      .filter((h) => String(h.traceToken || '').trim() === safeTrace)
      .filter(isRelevantProcurementLog)
      .sort((a, b) => new Date(a.occurredOn).getTime() - new Date(b.occurredOn).getTime());
  }, [history, safeTrace]);

  const latest = useMemo(() => {
    if (!safeOrderId || !safeTrace) return undefined;
    return findLatestOrderProcState(safeOrderId, safeTrace, history);
  }, [safeOrderId, safeTrace, history]);

  const stage = useMemo(() => deriveStage(relevantLogs), [relevantLogs]);
  const poId = useMemo(() => (safeOrderId && safeTrace ? findLatestLinkedPoId(safeOrderId, safeTrace, history) : null), [
    safeOrderId,
    safeTrace,
    history,
  ]);

  const summary = {
    requestCount: Number((latest as any)?.decisionOutput?.requestCount || 0),
    pendingRequestCount: Number((latest as any)?.decisionOutput?.pendingRequestCount || 0),
    linkedRequestCount: Number((latest as any)?.decisionOutput?.linkedRequestCount || 0),
  };

  return (
    <Card className={`p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm ${className || ''}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-sm font-black text-slate-900">{UI_TEXT.TITLE}</div>
          <div className="mt-1 text-[10px] font-bold text-slate-500">{UI_TEXT.SUBTITLE}</div>
          <div className="mt-2 text-[10px] font-mono text-slate-400 break-all">
            order={safeOrderId || '-'} • trace={safeTrace || '-'} {poId ? `• po=${poId}` : ''}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Badge status={stage} size="sm" />
        <Badge status={`REQ=${summary.requestCount}`} size="sm" />
        <Badge status={`PENDING=${summary.pendingRequestCount}`} size="sm" />
        <Badge status={`LINKED=${summary.linkedRequestCount}`} size="sm" />
      </div>

      {relevantLogs.length === 0 ? (
        <div className="mt-4 text-xs font-bold text-slate-400">{UI_TEXT.NO_DATA}</div>
      ) : (
        <div className="mt-4 space-y-2">
          {relevantLogs.slice(-maxLogs).reverse().map((l) => (
            <div key={String(l.id)} className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-black text-slate-700 uppercase">
                    {String(l.domainId || 'UNKNOWN')} • {String(l.eventType || 'UNKNOWN')}
                  </div>
                  <div className="mt-1 text-[10px] font-mono text-slate-400 break-all">
                    {safeIso(l.occurredOn).slice(0, 19)} • subject={String(l.subjectId || '')} • status={String(l.status || '')}
                  </div>
                </div>
                <Badge status={String(l.status || 'UNKNOWN')} size="sm" />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
};


