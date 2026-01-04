import React, { useEffect, useMemo, useState } from 'react';
import { PluginDefinition, StateLog } from '../../types';
import { Card, Badge, Button, SearchInput } from '../../ui/components/SharedUI';
import { useToast } from '../../ui/interaction/toast/ToastContext';
import { anchorTraceService, AnchorType, TraceRow } from '../../application/AnchorTraceService';
import { causalEngine } from '../../core/CausalEngine';
import { setFocusContext } from '../../ui/interaction/FocusContext';
import { salesRepo } from '../../infrastructure/SalesRepo';
import { productionRepo } from '../../infrastructure/ProductionRepo';
import { procurementRepo } from '../../infrastructure/ProcurementRepo';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';
import { supplierRepo } from '../../infrastructure/SupplierRepo';
import { customerRepo } from '../../infrastructure/CustomerRepo';
import { designRepo } from '../../infrastructure/DesignRepo';
import { rankQuickSearch } from '../../ui/search/quickSearch';

type NavigatorProps = {
  onNavigate?: (moduleId: string) => void;
  onOpenGlobalSearch?: () => void;
};

type ResolvedEntity =
  | { kind: 'ORDER'; id: string; label: string; moduleId: 'sales' }
  | { kind: 'MO'; id: string; label: string; moduleId: 'production' }
  | { kind: 'PO'; id: string; label: string; moduleId: 'procurement' }
  | { kind: 'SKU'; id: string; label: string; moduleId: 'inventory' }
  | { kind: 'SUPPLIER'; id: string; label: string; moduleId: 'supplier' }
  | { kind: 'CUSTOMER'; id: string; label: string; moduleId: 'customer' }
  | { kind: 'DESIGN'; id: string; label: string; moduleId: 'design' }
  | { kind: 'TRACE_TOKEN'; id: string; label: string; moduleId: 'dashboard' }
  | { kind: 'PROCESS_METHOD'; id: string; label: string; moduleId: 'production' };

type TraceModel = {
  primaryLabel: string;
  rows: TraceRow[];
  entities: ResolvedEntity[];
  rawLogsMatched: number;
};

const UI_TEXT = {
  TITLE: 'Trace Center',
  SUBTITLE: 'Paste any ID (SO / MO / PO / SKU / MAT / SUP / CUST / ST / TraceToken). We resolve it and show the cross-domain timeline.',
  INPUT_LABEL: 'Trace input',
  INPUT_PLACEHOLDER: 'Example: SO-TMALL-618-PRE, MO-2405-TEE, PO-2024-055, MAT-1001, SUP-001, CUST-888, ST-2024-DENIM-01, ...',
  TRACE: 'Trace',
  CLEAR: 'Clear',
  SYNC: 'Sync from backend',
  FILTER: 'Filter timeline',
  LINKED: 'Linked records',
  TIMELINE: 'Causal timeline',
  OPEN_GLOBAL_SEARCH: 'Global Search',
  NO_RESULTS: 'No matching trace events found for this input.',
} as const;

function safeIso(d: any): string {
  try {
    return new Date(d).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

function safeJson(x: any): string {
  try {
    return JSON.stringify(x, null, 2);
  } catch {
    return String(x);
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

function inferAnchorType(id: string): AnchorType | null {
  const x = String(id || '').trim();
  if (!x) return null;
  if (x.startsWith('SO-')) return 'ORDER';
  if (x.startsWith('SKU-') || x.startsWith('MAT-')) return 'SKU';
  // Process methods are used by production as virtual SKUIDs.
  if (x.startsWith('SOP-') || x.startsWith('PROC-') || x.startsWith('ROUTE-') || x.startsWith('ATOM-')) return 'PROCESS_METHOD';
  return null;
}

function toTraceRowsFromLogs(logs: StateLog[]): TraceRow[] {
  return (logs || [])
    .map((h) => ({
      kind: 'STATE_LOG' as const,
      at: new Date(h.occurredOn),
      domainId: String(h.domainId || ''),
      eventType: String(h.eventType || ''),
      traceToken: String(h.traceToken || ''),
      subjectId: String(h.subjectId || ''),
      id: String(h.id || ''),
      title: `${String(h.domainId || '')} • ${String(h.eventType || '')}`,
      payload: h.decisionOutput,
    }))
    .filter(r => r.id)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

async function resolveEntitiesFromRepos(input: string): Promise<ResolvedEntity[]> {
  const id = String(input || '').trim();
  if (!id) return [];

  const [
    so,
    mo,
    po,
    inv,
    sup,
    cust,
    design,
    allMos,
  ] = await Promise.all([
    salesRepo.findById(id),
    productionRepo.findById(id),
    procurementRepo.findById(id),
    inventoryRepo.findById(id),
    supplierRepo.findById(id),
    customerRepo.findById(id),
    designRepo.findById(id),
    productionRepo.findAll(),
  ]);

  const out: ResolvedEntity[] = [];

  if (so) out.push({ kind: 'ORDER', id: so.id, label: `${so.id} • ${so.master.customerName || 'Customer'}`, moduleId: 'sales' });
  if (mo) out.push({ kind: 'MO', id: mo.id, label: `${mo.id} • ${mo.master?.productName || 'MO'}`, moduleId: 'production' });
  if (po) out.push({ kind: 'PO', id: po.id, label: `${po.id} • ${po.master?.supplierName || 'Supplier'}`, moduleId: 'procurement' });
  if (inv) out.push({ kind: 'SKU', id: inv.id, label: `${inv.id} • ${inv.master?.name || 'SKU'}`, moduleId: 'inventory' });
  if (sup) out.push({ kind: 'SUPPLIER', id: sup.id, label: `${sup.id} • ${sup.master?.name || 'Supplier'}`, moduleId: 'supplier' });
  if (cust) out.push({ kind: 'CUSTOMER', id: cust.id, label: `${cust.id} • ${cust.master?.name || 'Customer'}`, moduleId: 'customer' });
  if (design) out.push({ kind: 'DESIGN', id: design.id, label: `${design.id} • ${design.master?.name || 'Style'}`, moduleId: 'design' });

  // Heuristic: treat as process-method id if any MO references it.
  const methodMatched = allMos.some(m => String(m.method?.id || '').trim() === id);
  if (!so && !mo && !po && !inv && !sup && !cust && !design && methodMatched) {
    out.push({ kind: 'PROCESS_METHOD', id, label: `${id} • Process Method`, moduleId: 'production' });
  }

  // Heuristic: treat as trace token if it exists in history.
  const chain = causalEngine.getTraceChain(id);
  if (chain.length > 0) out.push({ kind: 'TRACE_TOKEN', id, label: `${id} • Trace Token`, moduleId: 'dashboard' });

  return out;
}

async function buildTraceModel(input: string): Promise<TraceModel> {
  const id = String(input || '').trim();
  if (!id) {
    return { primaryLabel: '', rows: [], entities: [], rawLogsMatched: 0 };
  }

  const entities = await resolveEntitiesFromRepos(id);

  // Prefer rich anchor traces when possible.
  const inferred = inferAnchorType(id);
  if (inferred === 'ORDER' || inferred === 'SKU' || inferred === 'PROCESS_METHOD') {
    const rows = await anchorTraceService.buildTrace({ anchorType: inferred, anchorId: id, maxRows: 900 });
    return { primaryLabel: `${inferred} • ${id}`, rows, entities, rawLogsMatched: rows.length };
  }

  // If resolved to a Sales Order but not matching prefix, still use ORDER anchor.
  const resolvedOrder = entities.find(e => e.kind === 'ORDER');
  if (resolvedOrder) {
    const rows = await anchorTraceService.buildTrace({ anchorType: 'ORDER', anchorId: resolvedOrder.id, maxRows: 900 });
    return { primaryLabel: `ORDER • ${resolvedOrder.id}`, rows, entities, rawLogsMatched: rows.length };
  }

  // If resolved to an inventory item, use SKU anchor for snapshots + trace expansion.
  const resolvedSku = entities.find(e => e.kind === 'SKU');
  if (resolvedSku) {
    const rows = await anchorTraceService.buildTrace({ anchorType: 'SKU', anchorId: resolvedSku.id, maxRows: 900 });
    return { primaryLabel: `SKU • ${resolvedSku.id}`, rows, entities, rawLogsMatched: rows.length };
  }

  // Trace token direct chain.
  const chain = causalEngine.getTraceChain(id);
  if (chain.length > 0) {
    const rows = toTraceRowsFromLogs(chain);
    return { primaryLabel: `TRACE_TOKEN • ${id}`, rows, entities, rawLogsMatched: chain.length };
  }

  // Fallback: best-effort scan of causal bus history by subjectId + payload contain.
  const history = causalEngine.getFullHistory();
  const matched = history.filter(h => {
    const subject = String(h.subjectId || '').trim();
    if (subject === id) return true;
    const tt = String(h.traceToken || '').trim();
    if (tt === id) return true;
    return containsValue(h.decisionOutput, id);
  });
  const last = matched.slice(-700);
  return { primaryLabel: `MATCH • ${id}`, rows: toTraceRowsFromLogs(last), entities, rawLogsMatched: matched.length };
}

const TraceRowCard: React.FC<{ row: TraceRow }> = ({ row }) => {
  const [expanded, setExpanded] = useState(false);
  return (
    <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm hover:shadow-lg transition-all">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Badge status={row.kind} size="sm" />
            <div className="text-xs font-black text-slate-900 truncate">{row.title}</div>
          </div>
          <div className="mt-1 text-[10px] font-mono text-slate-400 truncate">
            {safeIso(row.at).slice(0, 19)} • domain={row.domainId} • subject={row.subjectId} • trace={row.traceToken}
          </div>
        </div>
        <div className="shrink-0 flex gap-2">
          <Button variant="outline" className="h-9 px-4 rounded-xl text-[10px] font-black uppercase bg-white" onClick={() => setExpanded(v => !v)}>
            {expanded ? 'Hide' : 'Details'}
          </Button>
          <Button
            variant="outline"
            className="h-9 px-4 rounded-xl text-[10px] font-black uppercase bg-white"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(safeJson(row.payload));
              } catch {
                // ignore
              }
            }}
          >
            Copy JSON
          </Button>
        </div>
      </div>
      {expanded && (
        <pre className="mt-4 text-[11px] font-mono text-slate-700 bg-slate-50 border border-slate-100 rounded-2xl p-4 overflow-auto max-h-[420px]">
{safeJson(row.payload)}
        </pre>
      )}
    </Card>
  );
};

function focusForEntity(e: ResolvedEntity): void {
  if (e.kind === 'ORDER') setFocusContext({ focusOrderId: e.id });
  if (e.kind === 'PO') setFocusContext({ focusPoId: e.id });
  if (e.kind === 'SKU') setFocusContext({ focusSkuId: e.id });
  if (e.kind === 'SUPPLIER') setFocusContext({ focusSupplierId: e.id });
  if (e.kind === 'MO') setFocusContext({ focusMoId: e.id });
  if (e.kind === 'DESIGN') setFocusContext({ focusDesignId: e.id });
  if (e.kind === 'CUSTOMER') setFocusContext({ focusCustomerId: e.id });
  if (e.kind === 'TRACE_TOKEN') setFocusContext({ focusTraceToken: e.id });
  if (e.kind === 'PROCESS_METHOD') {
    // Process methods are not in FocusContext; use trace token focus for now (it is used by global search jump).
    setFocusContext({ focusTraceToken: e.id });
  }
}

const TraceCenterView: React.FC<NavigatorProps> = ({ onNavigate, onOpenGlobalSearch }) => {
  const toast = useToast();
  const [input, setInput] = useState('');
  const [model, setModel] = useState<TraceModel>({ primaryLabel: '', rows: [], entities: [], rawLogsMatched: 0 });
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('');

  const [repoLoaded, setRepoLoaded] = useState(false);
  const [allSales, setAllSales] = useState<any[]>([]);
  const [allMos, setAllMos] = useState<any[]>([]);
  const [allPos, setAllPos] = useState<any[]>([]);

  useEffect(() => {
    const boot = async () => {
      try {
        const [sos, mos, pos] = await Promise.all([salesRepo.findAll(), productionRepo.findAll(), procurementRepo.findAll()]);
        setAllSales(sos as any[]);
        setAllMos(mos as any[]);
        setAllPos(pos as any[]);
      } finally {
        setRepoLoaded(true);
      }
    };
    boot().catch(() => setRepoLoaded(true));
  }, []);

  const linked = useMemo(() => {
    const base = model.entities;
    const seed = String(input || '').trim();
    const out: ResolvedEntity[] = [];
    const seen = new Set<string>();
    const push = (e: ResolvedEntity) => {
      const key = `${e.kind}:${e.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push(e);
    };

    base.forEach(push);
    if (!repoLoaded) return out;

    // Expand by real repo relationships
    const soIds = new Set<string>(out.filter(e => e.kind === 'ORDER').map(e => e.id));
    const skuIds = new Set<string>(out.filter(e => e.kind === 'SKU').map(e => e.id));
    const moIds = new Set<string>(out.filter(e => e.kind === 'MO').map(e => e.id));
    const poIds = new Set<string>(out.filter(e => e.kind === 'PO').map(e => e.id));
    const customerIds = new Set<string>(out.filter(e => e.kind === 'CUSTOMER').map(e => e.id));
    const supplierIds = new Set<string>(out.filter(e => e.kind === 'SUPPLIER').map(e => e.id));

    if (seed.startsWith('SO-')) soIds.add(seed);
    if (seed.startsWith('SKU-') || seed.startsWith('MAT-')) skuIds.add(seed);
    if (seed.startsWith('MO-')) moIds.add(seed);
    if (seed.startsWith('PO-')) poIds.add(seed);
    if (seed.startsWith('CUST-')) customerIds.add(seed);
    if (seed.startsWith('SUP-')) supplierIds.add(seed);

    // Customer -> SO
    allSales.forEach((so) => {
      const cid = String(so?.master?.customerId || '').trim();
      if (cid && customerIds.has(cid)) push({ kind: 'ORDER', id: String(so.id), label: `${so.id} • ${so.master.customerName || 'Customer'}`, moduleId: 'sales' });
    });

    // Supplier -> PO
    allPos.forEach((po) => {
      const sid = String(po?.master?.supplierId || '').trim();
      if (sid && supplierIds.has(sid)) push({ kind: 'PO', id: String(po.id), label: `${po.id} • ${po.master.supplierName || 'Supplier'}`, moduleId: 'procurement' });
    });

    // SO -> MO
    allMos.forEach((mo) => {
      const orderId = String(mo?.master?.orderId || mo?.master?.soId || mo?.master?.salesOrderId || '').trim();
      if (orderId && soIds.has(orderId)) push({ kind: 'MO', id: String(mo.id), label: `${mo.id} • ${mo.master?.productName || 'MO'}`, moduleId: 'production' });
    });

    // SKU -> MO + SO + PO
    allMos.forEach((mo) => {
      const skuId = String(mo?.master?.skuId || '').trim();
      if (skuId && skuIds.has(skuId)) push({ kind: 'MO', id: String(mo.id), label: `${mo.id} • ${mo.master?.productName || 'MO'}`, moduleId: 'production' });
    });
    allSales.forEach((so) => {
      const lines = Array.isArray(so?.items) ? so.items : [];
      const hit = lines.some((it: any) => skuIds.has(String(it?.skuId || '').trim()));
      if (hit) push({ kind: 'ORDER', id: String(so.id), label: `${so.id} • ${so.master.customerName || 'Customer'}`, moduleId: 'sales' });
    });
    allPos.forEach((po) => {
      const lines = Array.isArray(po?.lines) ? po.lines : [];
      const hit = lines.some((it: any) => skuIds.has(String(it?.skuId || '').trim()));
      if (hit) push({ kind: 'PO', id: String(po.id), label: `${po.id} • ${po.master?.supplierName || 'Supplier'}`, moduleId: 'procurement' });
    });

    // MO -> SO/SKU
    allMos.forEach((mo) => {
      if (!moIds.has(String(mo.id))) return;
      const orderId = String(mo?.master?.orderId || '').trim();
      const skuId = String(mo?.master?.skuId || '').trim();
      if (orderId) push({ kind: 'ORDER', id: orderId, label: `${orderId} • Sales Order`, moduleId: 'sales' });
      if (skuId) push({ kind: 'SKU', id: skuId, label: `${skuId} • SKU`, moduleId: 'inventory' });
    });

    return out;
  }, [model.entities, input, repoLoaded, allSales, allMos, allPos]);

  const linkedFiltered = useMemo(() => {
    const q = filter.trim();
    if (!q) return linked;
    const docs = linked.map((e) => ({ id: `${e.kind}:${e.id}`, title: e.label, subtitle: `${e.kind} ${e.id}`, raw: e }));
    const ranked = rankQuickSearch(docs, q, (d) => `${d.title} ${d.subtitle}`);
    return ranked.map(h => h.item.raw);
  }, [linked, filter]);

  const timelineFiltered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return model.rows;
    return model.rows.filter(r => {
      const s = `${r.domainId} ${r.eventType} ${r.subjectId} ${r.traceToken}`.toLowerCase();
      if (s.includes(q)) return true;
      try {
        return safeJson(r.payload).toLowerCase().includes(q);
      } catch {
        return false;
      }
    });
  }, [model.rows, filter]);

  const doTrace = async (value: string) => {
    const v = String(value || '').trim();
    setInput(v);
    if (!v) {
      setModel({ primaryLabel: '', rows: [], entities: [], rawLogsMatched: 0 });
      return;
    }
    setLoading(true);
    try {
      const next = await buildTraceModel(v);
      setModel(next);
      toast.push({
        title: `Trace loaded (${next.rows.length} events)`,
        message: next.primaryLabel,
        tone: next.rows.length > 0 ? 'success' : 'warning',
      });
    } catch (e: any) {
      toast.push({
        title: 'Trace failed',
        message: e?.message || String(e),
        tone: 'error',
        ttlMs: 9000,
      });
    } finally {
      setLoading(false);
    }
  };

  const doSync = async () => {
    const v = String(input || '').trim();
    if (!v) return;
    setLoading(true);
    try {
      await causalEngine.hydrateFromBackend({ traceToken: v, subjectId: v, limit: 500 });
      toast.push({ title: 'Sync completed', message: 'Remote logs were merged into the local causal bus.', tone: 'success' });
      await doTrace(v);
    } catch (e: any) {
      toast.push({ title: 'Sync failed', message: e?.message || String(e), tone: 'warning', ttlMs: 8000 });
    } finally {
      setLoading(false);
    }
  };

  const jump = (e: ResolvedEntity) => {
    focusForEntity(e);
    if (e.kind === 'TRACE_TOKEN') {
      onNavigate?.('dashboard');
      return;
    }
    onNavigate?.(e.moduleId);
  };

  return (
    <div className="space-y-8 animate-in fade-in pb-28">
      <header className="px-4">
        <div className="text-5xl font-black text-slate-900 tracking-tighter uppercase italic">{UI_TEXT.TITLE}</div>
        <div className="mt-4 text-[10px] font-bold text-slate-400 uppercase tracking-[0.4em] border-l-4 border-indigo-600 pl-6">
          {UI_TEXT.SUBTITLE}
        </div>
      </header>

      <div className="px-4 grid grid-cols-12 gap-6 items-start">
        <Card className="col-span-12 lg:col-span-4 p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm space-y-4">
          <div>
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.INPUT_LABEL}</div>
            <SearchInput
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={UI_TEXT.INPUT_PLACEHOLDER}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Button className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest" onClick={() => doTrace(input)} disabled={loading}>
              {loading ? 'Loading...' : UI_TEXT.TRACE}
            </Button>
            <Button
              variant="outline"
              className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
              onClick={() => {
                setInput('');
                setFilter('');
                setModel({ primaryLabel: '', rows: [], entities: [], rawLogsMatched: 0 });
                toast.push({ title: 'Cleared', tone: 'info' });
              }}
              disabled={loading}
            >
              {UI_TEXT.CLEAR}
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Button
              variant="outline"
              className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
              onClick={doSync}
              disabled={loading || !input.trim()}
            >
              {UI_TEXT.SYNC}
            </Button>
            <Button
              variant="outline"
              className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
              onClick={() => onOpenGlobalSearch?.()}
            >
              {UI_TEXT.OPEN_GLOBAL_SEARCH}
            </Button>
          </div>

          <div>
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.FILTER}</div>
            <SearchInput value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="domain / event / subject / token / payload..." />
          </div>

          {model.primaryLabel && (
            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Primary</div>
              <div className="mt-1 text-xs font-black text-slate-900">{model.primaryLabel}</div>
              <div className="mt-2 text-[10px] font-mono text-slate-500">
                events={model.rows.length} • matched={model.rawLogsMatched}
              </div>
            </div>
          )}
        </Card>

        <div className="col-span-12 lg:col-span-8 space-y-6">
          <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs font-black text-slate-900 uppercase tracking-widest">{UI_TEXT.LINKED}</div>
              <div className="text-[10px] font-mono text-slate-400">{linkedFiltered.length} items</div>
            </div>

            {linkedFiltered.length === 0 ? (
              <div className="mt-4 text-[11px] font-bold text-slate-400">No linked records resolved yet.</div>
            ) : (
              <div className="mt-4 flex flex-wrap gap-2">
                {linkedFiltered.map((e) => (
                  <button
                    key={`${e.kind}:${e.id}`}
                    onClick={() => jump(e)}
                    className="px-3 py-2 rounded-2xl bg-slate-100 text-slate-700 text-[10px] font-black hover:bg-slate-200 transition-colors"
                    title={e.label}
                  >
                    {e.kind} {e.id}
                  </button>
                ))}
              </div>
            )}
          </Card>

          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <div className="text-xs font-black text-slate-900 uppercase tracking-widest">{UI_TEXT.TIMELINE}</div>
              <div className="text-[10px] font-mono text-slate-400">{timelineFiltered.length} events</div>
            </div>

            {loading ? (
              <div className="p-24 text-center text-slate-300 font-black animate-pulse uppercase tracking-widest">Loading trace...</div>
            ) : timelineFiltered.length === 0 && input.trim() ? (
              <Card className="p-16 rounded-[3rem] bg-white border border-slate-100 shadow-sm text-center">
                <div className="text-sm font-black text-slate-400">{UI_TEXT.NO_RESULTS}</div>
              </Card>
            ) : (
              timelineFiltered.map((r) => <TraceRowCard key={`${r.kind}:${r.id}`} row={r} />)
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const traceCenterPlugin: PluginDefinition = {
  id: 'trace_center',
  name: 'Trace Center',
  version: '1.0.0',
  icon: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h8m-8 5h6m-6 5h8M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z" />
    </svg>
  ),
  component: TraceCenterView,
};


