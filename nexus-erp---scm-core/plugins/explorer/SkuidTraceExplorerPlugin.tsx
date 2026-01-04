import React, { useEffect, useMemo, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button, SearchInput } from '../../ui/components/SharedUI';
import { anchorTraceService, AnchorType, TraceRow } from '../../application/AnchorTraceService';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';
import { salesRepo } from '../../infrastructure/SalesRepo';
import { productionRepo } from '../../infrastructure/ProductionRepo';

const UI_TEXT = {
  TITLE: 'SKUID Trace Explorer',
  SUBTITLE: 'Unified lifecycle trace for Item SKUs + Virtual SKUIDs (Order / Process Method)',
  ANCHOR_TYPE: 'Anchor type',
  ANCHOR_ID: 'Anchor ID',
  FILTER: 'Filter',
  REFRESH: 'Refresh',
  COPY_JSON: 'Copy JSON',
  OPEN_TRACE: 'Open trace',
  SORT_ANOMALY: 'Anomaly-first',
  HIGH_ONLY: 'High-only',
  NO_ROWS: 'No trace rows found for this anchor.',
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

function extractAnchorsFromPayload(payload: any): { skuIds: string[]; orderIds: string[]; processMethodIds: string[] } {
  const skuIds = new Set<string>();
  const orderIds = new Set<string>();
  const processMethodIds = new Set<string>();

  const visit = (v: any) => {
    if (v == null) return;
    if (typeof v === 'string') {
      // Heuristics based on current repo IDs.
      if (v.startsWith('SO-')) orderIds.add(v);
      if (v.startsWith('MAT-') || v.startsWith('SKU-')) skuIds.add(v);
      if (v.startsWith('SOP-') || v.startsWith('PROC-') || v.startsWith('ROUTE-')) processMethodIds.add(v);
      return;
    }
    if (typeof v === 'number' || typeof v === 'boolean') return;
    if (Array.isArray(v)) {
      v.forEach(visit);
      return;
    }
    if (typeof v === 'object') {
      const o: any = v;
      if (typeof o.skuId === 'string') skuIds.add(o.skuId);
      if (typeof o.orderId === 'string') orderIds.add(o.orderId);
      if (typeof o.soId === 'string') orderIds.add(o.soId);
      if (typeof o.salesOrderId === 'string') orderIds.add(o.salesOrderId);
      if (typeof o.methodId === 'string') processMethodIds.add(o.methodId);
      if (typeof o.routeId === 'string') processMethodIds.add(o.routeId);
      Object.keys(o).forEach(k => visit(o[k]));
    }
  };

  visit(payload);
  return { skuIds: [...skuIds].slice(0, 8), orderIds: [...orderIds].slice(0, 8), processMethodIds: [...processMethodIds].slice(0, 8) };
}

function anomalyScore(r: TraceRow): number {
  const s = Number(r.anomaly?.surpriseValue);
  const g = Number(r.anomaly?.gateScore);
  const sv = Number.isFinite(s) ? s : -1;
  const gv = Number.isFinite(g) ? g : -1;
  return Math.max(sv, gv, -1);
}

const RowCard: React.FC<{
  row: TraceRow;
  onJump: (type: AnchorType, id: string) => void;
}> = ({ row, onJump }) => {
  const [expanded, setExpanded] = useState(false);
  const anchors = useMemo(() => extractAnchorsFromPayload(row.payload), [row.payload]);
  const score = anomalyScore(row);

  return (
    <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm hover:shadow-lg transition-all">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Badge status={row.kind} size="sm" />
            <div className="text-xs font-black text-slate-900 truncate">{row.title}</div>
            {score >= 0.5 && <Badge status="ANOMALY" size="sm" />}
          </div>
          <div className="mt-1 text-[10px] font-mono text-slate-400 truncate">
            {safeIso(row.at).slice(0, 19)} • domain={row.domainId} • subject={row.subjectId} • trace={row.traceToken}
          </div>
          {(Number.isFinite(row.anomaly?.surpriseValue as any) || Number.isFinite(row.anomaly?.gateScore as any)) && (
            <div className="mt-2 flex flex-wrap gap-2">
              {Number.isFinite(row.anomaly?.surpriseValue as any) && (
                <span className="px-3 py-1 rounded-xl bg-rose-50 text-rose-700 text-[10px] font-black">
                  surprise={Number(row.anomaly?.surpriseValue).toFixed(3)}
                </span>
              )}
              {Number.isFinite(row.anomaly?.gateScore as any) && (
                <span className="px-3 py-1 rounded-xl bg-indigo-50 text-indigo-700 text-[10px] font-black">
                  gate={Number(row.anomaly?.gateScore).toFixed(3)}
                </span>
              )}
            </div>
          )}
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
            {UI_TEXT.COPY_JSON}
          </Button>
        </div>
      </div>

      {(anchors.skuIds.length > 0 || anchors.orderIds.length > 0 || anchors.processMethodIds.length > 0) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {anchors.orderIds.map(id => (
            <button key={`o-${id}`} onClick={() => onJump('ORDER', id)} className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-[10px] font-black hover:bg-slate-200 transition-colors">
              ORDER {id}
            </button>
          ))}
          {anchors.skuIds.map(id => (
            <button key={`s-${id}`} onClick={() => onJump('SKU', id)} className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-[10px] font-black hover:bg-slate-200 transition-colors">
              SKU {id}
            </button>
          ))}
          {anchors.processMethodIds.map(id => (
            <button key={`p-${id}`} onClick={() => onJump('PROCESS_METHOD', id)} className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-[10px] font-black hover:bg-slate-200 transition-colors">
              PROC {id}
            </button>
          ))}
        </div>
      )}

      {expanded && (
        <pre className="mt-4 text-[11px] font-mono text-slate-700 bg-slate-50 border border-slate-100 rounded-2xl p-4 overflow-auto max-h-[420px]">
{safeJson(row.payload)}
        </pre>
      )}
    </Card>
  );
};

const SkuidTraceExplorerView: React.FC = () => {
  const [anchorType, setAnchorType] = useState<AnchorType>('ORDER');
  const [anchorId, setAnchorId] = useState<string>('');
  const [rows, setRows] = useState<TraceRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('');
  const [sortAnomaly, setSortAnomaly] = useState(true);
  const [highOnly, setHighOnly] = useState(false);

  const [skuOptions, setSkuOptions] = useState<string[]>([]);
  const [orderOptions, setOrderOptions] = useState<string[]>([]);
  const [processOptions, setProcessOptions] = useState<string[]>([]);

  const loadOptions = async () => {
    const [inv, orders, mos] = await Promise.all([inventoryRepo.findAll(), salesRepo.findAll(), productionRepo.findAll()]);
    setSkuOptions(inv.map(i => i.id).sort());
    setOrderOptions(orders.map(o => o.id).sort().reverse());
    setProcessOptions(
      Array.from(new Set(mos.map(m => String(m.method?.id || '').trim()).filter(Boolean))).sort(),
    );
    if (!anchorId) {
      const first = anchorType === 'SKU' ? inv[0]?.id : anchorType === 'ORDER' ? orders[0]?.id : undefined;
      if (first) setAnchorId(first);
    }
  };

  useEffect(() => {
    loadOptions().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = async (t: AnchorType, id: string) => {
    const x = String(id || '').trim();
    if (!x) {
      setRows([]);
      return;
    }
    setLoading(true);
    try {
      const res = await anchorTraceService.buildTrace({ anchorType: t, anchorId: x, maxRows: 800 });
      setRows(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh(anchorType, anchorId).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorType, anchorId]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const base = rows.filter(r => {
      if (!q) return true;
      const s = `${r.domainId} ${r.eventType} ${r.subjectId} ${r.traceToken}`.toLowerCase();
      if (s.includes(q)) return true;
      try {
        return safeJson(r.payload).toLowerCase().includes(q);
      } catch {
        return false;
      }
    });
    const base2 = highOnly ? base.filter(r => anomalyScore(r) >= 0.5) : base;
    if (!sortAnomaly) return base2;
    return [...base2].sort((a, b) => anomalyScore(b) - anomalyScore(a) || b.at.getTime() - a.at.getTime());
  }, [rows, filter, sortAnomaly, highOnly]);

  const anchorOptions = anchorType === 'SKU' ? skuOptions : anchorType === 'ORDER' ? orderOptions : processOptions;

  const handleJump = (t: AnchorType, id: string) => {
    setAnchorType(t);
    setAnchorId(id);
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
        <Card className="col-span-12 lg:col-span-4 p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.ANCHOR_TYPE}</div>
              <select
                value={anchorType}
                onChange={(e) => setAnchorType(e.target.value as AnchorType)}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
              >
                <option value="ORDER">ORDER (virtual SKUID)</option>
                <option value="SKU">SKU (item)</option>
                <option value="PROCESS_METHOD">PROCESS_METHOD (virtual SKUID)</option>
              </select>
            </div>
            <div className="col-span-2">
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.ANCHOR_ID}</div>
              <select
                value={anchorId}
                onChange={(e) => setAnchorId(String(e.target.value))}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
              >
                {anchorOptions.map(id => <option key={id} value={id}>{id}</option>)}
                {anchorOptions.length === 0 && <option value="">(none)</option>}
              </select>
            </div>
          </div>

          <div className="mt-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.FILTER}</div>
            <SearchInput value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="eventType / domain / subject / token / payload..." />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              onClick={() => setSortAnomaly(v => !v)}
              className={`h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                sortAnomaly ? 'bg-indigo-600 text-white border-indigo-700' : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              {UI_TEXT.SORT_ANOMALY}
            </button>
            <button
              onClick={() => setHighOnly(v => !v)}
              className={`h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                highOnly ? 'bg-rose-600 text-white border-rose-700' : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              {UI_TEXT.HIGH_ONLY}
            </button>
          </div>

          <div className="mt-4 flex justify-end">
            <Button className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase" onClick={() => refresh(anchorType, anchorId)}>
              {loading ? 'Loading...' : UI_TEXT.REFRESH}
            </Button>
          </div>
        </Card>

        <div className="col-span-12 lg:col-span-8 space-y-4">
          {loading ? (
            <div className="p-24 text-center text-slate-300 font-black animate-pulse uppercase tracking-widest">Loading trace...</div>
          ) : filtered.length === 0 ? (
            <Card className="p-16 rounded-[3rem] bg-white border border-slate-100 shadow-sm text-center">
              <div className="text-sm font-black text-slate-400">{UI_TEXT.NO_ROWS}</div>
            </Card>
          ) : (
            filtered.slice().reverse().map((r) => <RowCard key={`${r.kind}:${r.id}`} row={r} onJump={handleJump} />)
          )}
        </div>
      </div>
    </div>
  );
};

export const skuidTraceExplorerPlugin: PluginDefinition = {
  id: 'skuid_trace_explorer',
  name: 'SKUID Trace (Unified)',
  version: '1.0.0',
  icon: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8L13 15M11 17H3m0 0v-8m0 8l8-8" />
    </svg>
  ),
  component: SkuidTraceExplorerView,
};






