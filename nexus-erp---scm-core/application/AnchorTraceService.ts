import { StateLog } from '../types';
import { causalEngine } from '../core/CausalEngine';
import { gateService } from './GateService';
import { skuRegistryService } from './SkuRegistryService';
import { salesRepo } from '../infrastructure/SalesRepo';
import { productionRepo } from '../infrastructure/ProductionRepo';

export type AnchorType = 'SKU' | 'ORDER' | 'PROCESS_METHOD';

export type TraceRowKind = 'STATE_LOG' | 'SKU_SNAPSHOT' | 'GATE_TRACE';

export interface TraceRow {
  kind: TraceRowKind;
  at: Date;
  domainId: string;
  eventType: string;
  traceToken: string;
  subjectId: string;
  id: string;
  title: string;
  payload: any;
  anomaly?: { surpriseValue?: number; gateScore?: number };
}

function safeNumber(x: any): number | undefined {
  const n = Number(x);
  return Number.isFinite(n) ? n : undefined;
}

function safeDate(d: any): Date {
  try {
    const x = new Date(d);
    return Number.isFinite(x.getTime()) ? x : new Date();
  } catch {
    return new Date();
  }
}

function containsValue(value: any, needle: string): boolean {
  const n = String(needle || '').trim();
  if (!n) return false;
  if (value == null) return false;
  if (typeof value === 'string') return value.includes(n);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).includes(n);
  if (Array.isArray(value)) return value.some(v => containsValue(v, n));
  if (typeof value === 'object') {
    for (const k of Object.keys(value)) {
      if (containsValue((value as any)[k], n)) return true;
    }
  }
  return false;
}

function extractAnomalyFromDecisionOutput(decisionOutput: any): { surpriseValue?: number; gateScore?: number } | undefined {
  if (!decisionOutput) return undefined;
  const surpriseValue =
    safeNumber(decisionOutput.surpriseValue) ??
    safeNumber(decisionOutput.metadata?.surpriseValue) ??
    safeNumber(decisionOutput.metadata?.surprise);
  const gateScore =
    safeNumber(decisionOutput.gateScore) ??
    safeNumber(decisionOutput.metadata?.gateScore) ??
    safeNumber(decisionOutput.activation);
  if (!Number.isFinite(surpriseValue as any) && !Number.isFinite(gateScore as any)) return undefined;
  return { surpriseValue, gateScore };
}

export class AnchorTraceService {
  public async buildTrace(params: { anchorType: AnchorType; anchorId: string; maxRows?: number }): Promise<TraceRow[]> {
    const anchorType = params.anchorType;
    const anchorId = String(params.anchorId || '').trim();
    if (!anchorId) return [];

    const history = causalEngine.getFullHistory();
    const matched: StateLog[] = [];
    const traceTokens = new Set<string>();

    const add = (log: StateLog) => {
      matched.push(log);
      if (log.traceToken) traceTokens.add(String(log.traceToken));
    };

    if (anchorType === 'ORDER') {
      const order = await salesRepo.findById(anchorId);
      if (!order) return [];

      for (const h of history) {
        const out: any = h.decisionOutput || {};
        const orderId = String(out.orderId || out.soId || out.salesOrderId || '').trim();
        if (String(h.subjectId || '').trim() === anchorId) add(h);
        else if (orderId === anchorId) add(h);
        else if (containsValue(out, anchorId)) add(h);
      }
    }

    if (anchorType === 'SKU') {
      await skuRegistryService.ensureSku(anchorId);
      for (const h of history) {
        const out: any = h.decisionOutput || {};
        const directSku = String(out.skuId || '').trim();
        const items = Array.isArray(out.items) ? out.items : [];
        const hasInItems = items.some((it: any) => String(it?.skuId || '').trim() === anchorId);
        if (String(h.subjectId || '').trim() === anchorId) add(h);
        else if (directSku === anchorId) add(h);
        else if (hasInItems) add(h);
      }
    }

    if (anchorType === 'PROCESS_METHOD') {
      const mos = (await productionRepo.findAll()).filter(m => String(m.method?.id || '').trim() === anchorId);
      const moIds = new Set(mos.map(m => m.id));
      if (moIds.size === 0) return [];

      for (const h of history) {
        const subject = String(h.subjectId || '').trim();
        if (moIds.has(subject)) add(h);
      }
    }

    // Expand to full trace chains for matched trace tokens.
    const expanded: StateLog[] = [];
    const seen = new Set<string>();
    for (const tt of traceTokens) {
      for (const h of history) {
        if (String(h.traceToken || '') !== tt) continue;
        if (seen.has(String(h.id))) continue;
        expanded.push(h);
        seen.add(String(h.id));
      }
    }

    // SKU snapshots (real, from SKURegistry Extension timeline).
    const snapshotRows: TraceRow[] = [];
    if (anchorType === 'SKU') {
      const asset = await skuRegistryService.refreshSku(anchorId);
      const snaps = (asset as any)?.extension?.eventSnapshots || [];
      for (const s of snaps) {
        const evidence = s?.evidence || {};
        const anomaly = {
          surpriseValue: safeNumber(evidence.surpriseValue),
          gateScore: safeNumber(evidence.gateScore),
        };
        snapshotRows.push({
          kind: 'SKU_SNAPSHOT',
          at: safeDate(s.at),
          domainId: 'SKU_REGISTRY',
          eventType: String(s.eventType || 'Snapshot'),
          traceToken: String(s.traceToken || ''),
          subjectId: String(s.skuId || anchorId),
          id: `SNAP-${String(s.triggerEventId || '')}-${String(s.role || '')}-${String(s.skuId || '')}`,
          title: `SKU Snapshot • ${String(s.role || '')}`,
          payload: s,
          anomaly: Number.isFinite(anomaly.surpriseValue as any) || Number.isFinite(anomaly.gateScore as any) ? anomaly : undefined,
        });
      }
    }

    // Gate traces (detailed), join by triggerEventId -> trace token.
    const gateRows: TraceRow[] = [];
    const byId = new Map<string, StateLog>();
    history.forEach(h => byId.set(String(h.id), h));
    for (const gt of gateService.getAllTraces()) {
      const triggerLog = byId.get(String(gt.triggerEventId));
      if (!triggerLog) continue;
      const tt = String(triggerLog.traceToken || '');
      if (!tt || !traceTokens.has(tt)) continue;
      gateRows.push({
        kind: 'GATE_TRACE',
        at: safeDate(gt.occurredOn),
        domainId: 'GOVERNANCE',
        eventType: 'GateTrace',
        traceToken: tt,
        subjectId: String(gt.decisionId || ''),
        id: String(gt.id),
        title: `GateTrace • pass=${gt.selectedIds.length}/${gt.candidates.length}`,
        payload: gt,
      });
    }

    const rows: TraceRow[] = [
      ...expanded.map(h => ({
        kind: 'STATE_LOG' as const,
        at: safeDate(h.occurredOn),
        domainId: String(h.domainId || ''),
        eventType: String(h.eventType || ''),
        traceToken: String(h.traceToken || ''),
        subjectId: String(h.subjectId || ''),
        id: String(h.id),
        title: `${h.domainId} • ${h.eventType}`,
        payload: h.decisionOutput,
        anomaly: extractAnomalyFromDecisionOutput(h.decisionOutput),
      })),
      ...snapshotRows,
      ...gateRows,
    ];

    const maxRows = Math.max(50, params.maxRows ?? 600);
    const dedup = new Map<string, TraceRow>();
    for (const r of rows) {
      const key = `${r.kind}:${r.id}`;
      if (!dedup.has(key)) dedup.set(key, r);
    }

    return [...dedup.values()]
      .sort((a, b) => a.at.getTime() - b.at.getTime())
      .slice(-maxRows);
  }
}

export const anchorTraceService = new AnchorTraceService();





























