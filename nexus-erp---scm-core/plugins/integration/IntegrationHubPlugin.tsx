import React, { useEffect, useMemo, useState } from 'react';
import { PluginDefinition, StateLog } from '../../types';
import { Card, SearchInput, Button, Badge } from '../../ui/components/SharedUI';
import { causalEngine } from '../../core/CausalEngine';
import { ReadSideInspector, ReadSideSearchBar } from '../../ui/readside';
import { getP2PReadSideSummary, getWipReadSideSummary, searchP2PReadSide, searchWipReadSide } from '../../application/services/ReadSideApi';

type DomainId =
  | 'SALES'
  | 'PROCUREMENT'
  | 'INVENTORY'
  | 'PRODUCTION'
  | 'FINANCE'
  | 'QUALITY'
  | 'LOGISTICS'
  | 'PLANNING'
  | 'CRM'
  | 'IAM'
  | string;

interface TraceOption {
  traceToken: string;
  lastSeenAt: string;
  eventCount: number;
  domains: DomainId[];
}

type ReadSideTab = 'P2P' | 'WIP';

type SuggestionChip = { id: string; title: string; meta?: string; amountCny?: number | null };

function toIso(d: any): string {
  try {
    return new Date(d).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

function safeStringify(x: any): string {
  try {
    return JSON.stringify(x, null, 2);
  } catch {
    return String(x);
  }
}

function getDomainCounts(logs: StateLog[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of logs) {
    const k = String(l.domainId || 'UNKNOWN');
    out[k] = (out[k] || 0) + 1;
  }
  return out;
}

const DomainPill: React.FC<{ domainId: string; count: number; isOn: boolean; onToggle: () => void }> = ({
  domainId,
  count,
  isOn,
  onToggle,
}) => (
  <button
    onClick={onToggle}
    className={`px-3 py-2 rounded-full border text-[10px] font-black uppercase tracking-widest transition-all ${
      isOn ? 'bg-slate-950 text-white border-slate-900' : 'bg-white text-slate-500 border-slate-200 hover:border-slate-400'
    }`}
    title="Toggle domain filter"
  >
    {domainId} • {count}
  </button>
);

const IntegrationHubView: React.FC = () => {
  const [history, setHistory] = useState<StateLog[]>([]);
  const [selectedTrace, setSelectedTrace] = useState<string>('');
  const [query, setQuery] = useState('');
  const [activeDomains, setActiveDomains] = useState<Record<string, boolean>>({});
  const [backendHealth, setBackendHealth] = useState<{ ok: boolean; at: string; detail?: string }>({ ok: false, at: '' });

  // Cross-department read-side console (backend projections).
  const [readSideTab, setReadSideTab] = useState<ReadSideTab>('P2P');
  const [readSideQuery, setReadSideQuery] = useState<string>('');
  const [readSideRequestedId, setReadSideRequestedId] = useState<string | null>(null);
  const [readSideSuggestions, setReadSideSuggestions] = useState<SuggestionChip[]>([]);
  const [readSideSuggestLoading, setReadSideSuggestLoading] = useState(false);
  const [readSideSuggestError, setReadSideSuggestError] = useState<string | null>(null);

  const refresh = () => {
    const h = causalEngine.getFullHistory();
    setHistory(h);
  };

  useEffect(() => {
    refresh();
    const t = window.setInterval(() => refresh(), 1500);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    // Best-effort backend hydration for deployable mode.
    // This keeps the hub useful across reloads when a backend is present.
    causalEngine.hydrateFromBackend({ limit: 800 }).catch(() => undefined);
  }, []);

  useEffect(() => {
    const ping = async () => {
      try {
        const res = await fetch('/health');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json().catch(() => ({}));
        setBackendHealth({ ok: true, at: toIso(Date.now()), detail: String((json as any)?.service || 'ok') });
      } catch (e: any) {
        setBackendHealth({ ok: false, at: toIso(Date.now()), detail: e?.message || 'offline' });
      }
    };
    ping();
    const t = window.setInterval(ping, 2500);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const q = String(readSideQuery || '').trim();
    if (q.length < 2) {
      setReadSideSuggestions([]);
      setReadSideSuggestError(null);
      setReadSideSuggestLoading(false);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(async () => {
      setReadSideSuggestLoading(true);
      setReadSideSuggestError(null);
      try {
        if (readSideTab === 'P2P') {
          const items = await searchP2PReadSide(q, 10);
          if (cancelled) return;
          setReadSideSuggestions(
            items.map((it) => ({
              id: it.poId,
              title: it.poId,
              meta: it.lastOccurredOn ? it.lastOccurredOn.slice(0, 19) : '',
              amountCny: it.amountCny,
            })),
          );
        } else {
          const items = await searchWipReadSide(q, 10);
          if (cancelled) return;
          setReadSideSuggestions(
            items.map((it) => ({
              id: it.moId,
              title: it.moId,
              meta: it.lastOccurredOn ? it.lastOccurredOn.slice(0, 19) : '',
              amountCny: it.amountCny,
            })),
          );
        }
      } catch (e: any) {
        if (!cancelled) {
          setReadSideSuggestions([]);
          setReadSideSuggestError(e?.message || String(e));
        }
      } finally {
        if (!cancelled) setReadSideSuggestLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [readSideQuery, readSideTab]);

  const traceOptions = useMemo<TraceOption[]>(() => {
    const byTrace = new Map<string, StateLog[]>();
    for (const l of history) {
      const tt = String(l.traceToken || '').trim();
      if (!tt) continue;
      byTrace.set(tt, [...(byTrace.get(tt) || []), l]);
    }
    const opts: TraceOption[] = Array.from(byTrace.entries()).map(([tt, logs]) => {
      const last = logs.reduce((m, x) => (new Date(x.occurredOn).getTime() > m ? new Date(x.occurredOn).getTime() : m), 0);
      const domains = Array.from(new Set(logs.map(x => String(x.domainId || 'UNKNOWN'))));
      return {
        traceToken: tt,
        lastSeenAt: toIso(last || new Date()),
        eventCount: logs.length,
        domains,
      };
    });
    return opts.sort((a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime()).slice(0, 40);
  }, [history]);

  useEffect(() => {
    if (selectedTrace) return;
    if (traceOptions.length > 0) setSelectedTrace(traceOptions[0].traceToken);
  }, [selectedTrace, traceOptions]);

  const selectedLogs = useMemo(() => {
    const tt = String(selectedTrace || '').trim();
    if (!tt) return [];
    return history.filter(h => String(h.traceToken || '').trim() === tt);
  }, [history, selectedTrace]);

  const domainCounts = useMemo(() => getDomainCounts(selectedLogs), [selectedLogs]);

  useEffect(() => {
    const next: Record<string, boolean> = {};
    Object.keys(domainCounts).forEach(k => {
      next[k] = activeDomains[k] ?? true;
    });
    setActiveDomains(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTrace]);

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return selectedLogs
      .filter(l => activeDomains[String(l.domainId || 'UNKNOWN')] !== false)
      .filter(l => {
        if (!q) return true;
        const hay = [
          l.id,
          l.eventType,
          l.domainId,
          l.subjectId,
          safeStringify(l.decisionOutput),
        ]
          .map(x => String(x || '').toLowerCase())
          .join(' ');
        return hay.includes(q);
      })
      .sort((a, b) => new Date(a.occurredOn).getTime() - new Date(b.occurredOn).getTime());
  }, [selectedLogs, activeDomains, query]);

  const coverage = useMemo(() => {
    const required = ['PROCUREMENT', 'INVENTORY', 'PRODUCTION', 'SALES', 'FINANCE', 'CRM'];
    const present = new Set(Object.keys(domainCounts));
    return required.map(d => ({ d, ok: present.has(d) }));
  }, [domainCounts]);

  return (
    <div className="space-y-6 animate-in fade-in pb-12">
      <div className="flex items-end justify-between gap-6">
        <div>
          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">跨部门联动</div>
          <div className="text-3xl font-black tracking-tighter text-slate-900">联动中枢</div>
          <div className="text-xs font-bold text-slate-500 mt-1">按 traceToken 验证：订单 → 事件 → WMS → 总账 → 治理</div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-white border border-slate-200 shadow-sm">
            <Badge status={backendHealth.ok ? 'ONLINE' : 'OFFLINE'} size="sm" />
            <div className="text-[10px] font-mono text-slate-400">{backendHealth.detail || ''}</div>
          </div>
          <Button variant="outline" onClick={() => refresh()}>刷新</Button>
        </div>
      </div>

      <Card className="p-6 rounded-[2rem] border-slate-100 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Read-side Console</div>
            <div className="text-lg font-black text-slate-900 mt-1">Backend Projections (P2P / WIP)</div>
            <div className="text-[11px] font-bold text-slate-500 mt-1">A shared UI for every department to query read-side summaries.</div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setReadSideTab('P2P')}
              className={`h-10 px-4 rounded-2xl text-[10px] font-black uppercase tracking-widest border ${
                readSideTab === 'P2P' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
              }`}
            >
              P2P
            </button>
            <button
              type="button"
              onClick={() => setReadSideTab('WIP')}
              className={`h-10 px-4 rounded-2xl text-[10px] font-black uppercase tracking-widest border ${
                readSideTab === 'WIP' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
              }`}
            >
              WIP
            </button>
          </div>
        </div>

        <div className="mt-5">
          <ReadSideSearchBar
            title={readSideTab === 'P2P' ? 'Search (P2P)' : 'Search (WIP)'}
            placeholder={readSideTab === 'P2P' ? 'Type PO id / trace / amount…' : 'Type MO id / trace / amount…'}
            value={readSideQuery}
            onChange={(next) => setReadSideQuery(next)}
            confirmLabel="Search"
            onConfirm={() => setReadSideRequestedId(String(readSideQuery || '').trim())}
            confirmDisabled={!String(readSideQuery || '').trim()}
            onClear={() => {
              setReadSideQuery('');
              setReadSideRequestedId(null);
            }}
            clearDisabled={!String(readSideQuery || '').trim() && !readSideRequestedId}
            suggestionsTitle="Suggestions"
            loading={readSideSuggestLoading}
            error={readSideSuggestError}
            suggestions={readSideSuggestions}
            onPickSuggestion={(id) => {
              setReadSideQuery(id);
              setReadSideRequestedId(id);
            }}
          />
        </div>

        {readSideRequestedId && (
          <div className="mt-5">
            <ReadSideInspector
              kind={readSideTab}
              title={readSideTab === 'P2P' ? 'Read-side (backend) — P2P' : 'Read-side (backend) — WIP'}
              subtitle="Derived from StateLog. Use Refresh to re-query."
              idLabel={readSideTab === 'P2P' ? 'PO id' : 'MO id'}
              idPlaceholder=""
              initialId={readSideRequestedId}
              autoFetch={true}
              idReadOnly={true}
              searchLabel="Refresh"
              fetcher={async (id) => {
                if (readSideTab === 'P2P') {
                  const res = await getP2PReadSideSummary(id);
                  return {
                    id: res.poId,
                    traceToken: res.traceToken,
                    found: res.found,
                    eventCount: res.eventCount,
                    steps: res.steps,
                    issues: res.issues,
                  };
                }
                const res = await getWipReadSideSummary(id);
                return { id: res.moId, traceToken: res.traceToken, stage: res.stage, steps: res.steps, issues: res.issues };
              }}
              steps={
                readSideTab === 'P2P'
                  ? [
                      { key: 'PO_APPROVED', label: 'PO_APPROVED' },
                      { key: 'GOODS_RECEIPT', label: 'GOODS_RECEIPT' },
                      { key: 'INVOICE', label: 'INVOICE' },
                      { key: 'PAYMENT', label: 'PAYMENT' },
                    ]
                  : [
                      { key: 'MATERIAL_ISSUE', label: 'MATERIAL_ISSUE' },
                      { key: 'PROCESS_COMPLETED', label: 'PROCESS_COMPLETED' },
                      { key: 'PUTAWAY', label: 'PUTAWAY' },
                    ]
              }
            />
          </div>
        )}
      </Card>

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-5 space-y-4">
          <Card className="p-6 rounded-[2rem] border-slate-100 shadow-sm">
            <div className="flex items-center justify-between gap-4">
              <div>
            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">TraceToken</div>
                <div className="text-sm font-black text-slate-900 mt-1 break-all">{selectedTrace || '—'}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">事件数</div>
                <div className="text-2xl font-black text-slate-900">{selectedLogs.length}</div>
              </div>
            </div>

            <div className="mt-4">
              <select
                value={selectedTrace}
                onChange={e => setSelectedTrace(e.target.value)}
                className="w-full h-11 rounded-2xl border border-slate-200 bg-white px-4 text-[11px] font-mono outline-none focus:border-indigo-500"
              >
                {traceOptions.map(o => (
                  <option key={o.traceToken} value={o.traceToken}>
                    {o.traceToken} • {o.eventCount} events • {o.lastSeenAt}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {coverage.map(c => (
                <Badge key={c.d} status={c.ok ? 'ACTIVE' : 'MISSING'} size="sm" />
              ))}
            </div>
          </Card>

          <Card className="p-6 rounded-[2rem] border-slate-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">筛选</div>
            <div className="mt-3">
              <SearchInput value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索 eventType / id / subject / payload..." />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {Object.entries(domainCounts)
                .sort((a, b) => Number(b[1] || 0) - Number(a[1] || 0))
                .map(([d, c]) => (
                  <DomainPill
                    key={d}
                    domainId={d}
                    count={c}
                    isOn={activeDomains[d] !== false}
                    onToggle={() => setActiveDomains(prev => ({ ...prev, [d]: !(prev[d] !== false) }))}
                  />
                ))}
            </div>
          </Card>
        </div>

        <div className="col-span-12 lg:col-span-7 space-y-4">
          <Card className="p-6 rounded-[2rem] border-slate-100 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">时间线</div>
              <div className="text-[10px] font-mono text-slate-400">{filteredLogs.length} rows</div>
            </div>

            <div className="mt-4 space-y-3 max-h-[70vh] overflow-y-auto custom-scrollbar pr-2">
              {filteredLogs.length === 0 && (
                <div className="text-sm font-bold text-slate-400">没有匹配到事件。</div>
              )}
              {filteredLogs.map(l => (
                <div key={l.id} className="p-4 rounded-2xl border border-slate-100 bg-white">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[11px] font-black text-slate-900 break-all">{String(l.eventType)}</div>
                      <div className="text-[10px] font-mono text-slate-400 mt-1 break-all">
                        id={String(l.id)} • subject={String(l.subjectId)} • domain={String(l.domainId)}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[10px] font-mono text-slate-400">{toIso(l.occurredOn)}</div>
                    </div>
                  </div>
                  <pre className="mt-3 text-[11px] leading-relaxed font-mono bg-slate-950 text-slate-50 p-4 rounded-2xl overflow-auto">
                    {safeStringify(l.decisionOutput)}
                  </pre>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export const integrationHubPlugin: PluginDefinition = {
  id: 'integration_hub',
  name: '联动中枢',
  version: '1.0.0',
  icon: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7h16M7 4v16m10-16v16M4 17h16" />
    </svg>
  ),
  component: IntegrationHubView,
};


