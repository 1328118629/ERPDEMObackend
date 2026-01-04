import React, { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card } from './SharedUI';

export type ReadSideInspectorKind = 'P2P' | 'WIP';

export type ReadSideInspectorStep = {
  key: string;
  label: string;
};

export type ReadSideInspectorResult = {
  id: string;
  traceToken: string;
  stage?: string;
  found?: boolean;
  eventCount?: number;
  steps: Record<string, { present: boolean; eventId: string | null; occurredOn: string | null; eventType: string | null }>;
  issues: string[];
};

/**
 * ReadSideInspector
 *
 * A standardized UI module for querying backend read-side projections.
 * - One input + one Search button
 * - Compact step cards
 * - Strict error handling (no silent placeholders)
 */
export interface ReadSideInspectorProps {
  kind: ReadSideInspectorKind;
  title: string;
  subtitle: string;
  /**
   * Label for the id input (e.g. "PO id", "MO id").
   */
  idLabel: string;
  /**
   * Input placeholder.
   */
  idPlaceholder: string;
  /**
   * Initial value for the input.
   */
  initialId?: string;
  /**
   * If true, automatically fetch once on mount when initialId is present.
   */
  autoFetch?: boolean;
  /**
   * If true, the id input is read-only (useful for "bound" mode inside an audit drawer).
   */
  idReadOnly?: boolean;
  /**
   * Label for the search button.
   */
  searchLabel?: string;
  /**
   * Called when user clicks Search.
   */
  fetcher: (id: string) => Promise<ReadSideInspectorResult>;
  /**
   * Defines which steps to display and in which order.
   */
  steps: ReadSideInspectorStep[];
}

export const ReadSideInspector: React.FC<ReadSideInspectorProps> = ({
  kind,
  title,
  subtitle,
  idLabel,
  idPlaceholder,
  initialId,
  autoFetch = false,
  idReadOnly = false,
  searchLabel = 'Search',
  fetcher,
  steps,
}) => {
  const [id, setId] = useState<string>(String(initialId || '').trim());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReadSideInspectorResult | null>(null);

  const canSearch = useMemo(() => Boolean(String(id || '').trim()) && !loading, [id, loading]);

  const doSearch = async () => {
    const clean = String(id || '').trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetcher(clean);
      setResult(res);
    } catch (e: any) {
      setResult(null);
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const init = String(initialId || '').trim();
    if (!autoFetch) return;
    if (!init) return;
    // Keep the input in sync for bound mode.
    setId(init);
    // Auto-fetch once; allow manual refresh thereafter.
    // eslint-disable-next-line @typescript-eslint/no-floating-promises
    (async () => {
      if (loading) return;
      if (result && String(result.id) === init) return;
      await doSearch();
    })();
    // We intentionally do not depend on `doSearch` identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFetch, initialId]);

  return (
    <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{title}</div>
          <div className="mt-1 text-[11px] font-bold text-slate-500">{subtitle}</div>
        </div>
        <Badge status={kind} size="sm" />
      </div>

      <div className="mt-4 grid grid-cols-12 gap-3 items-end">
        <div className="col-span-12 md:col-span-9">
          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{idLabel}</div>
          <input
            value={id}
            onChange={(e) => setId(String((e.target as any).value || ''))}
            placeholder={idPlaceholder}
            disabled={idReadOnly}
            className="mt-2 w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-mono text-slate-800 outline-none focus:border-indigo-500"
          />
        </div>
        <div className="col-span-12 md:col-span-3 flex justify-end">
          <Button
            variant="outline"
            className="h-10 px-5 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
            onClick={doSearch}
            disabled={!canSearch}
          >
            {loading ? 'Searching...' : searchLabel}
          </Button>
        </div>
      </div>

      {error && (
        <div className="mt-4 p-4 rounded-2xl bg-rose-50 border border-rose-200">
          <div className="text-[10px] font-black text-rose-700 uppercase tracking-widest">Error</div>
          <div className="mt-2 text-[11px] font-mono text-rose-700 break-words">{error}</div>
        </div>
      )}

      {result && (
        <div className="mt-4">
          {result.found === false && (
            <div className="mb-4 p-4 rounded-2xl bg-amber-50 border border-amber-200">
              <div className="text-[10px] font-black text-amber-900 uppercase tracking-widest">Not found</div>
              <div className="mt-2 text-[11px] font-bold text-amber-900">
                No backend StateLog events found for this id. Try a more specific id (or pick a suggestion).
              </div>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <div className="text-[10px] font-mono text-slate-500 break-all">TRACE: {result.traceToken}</div>
            <Button
              variant="outline"
              className="h-9 px-3 rounded-xl text-[10px] font-black uppercase bg-white"
              onClick={async () => {
                const t = String(result.traceToken || '').trim();
                if (!t) return;
                if (navigator?.clipboard?.writeText) await navigator.clipboard.writeText(t);
              }}
            >
              Copy trace
            </Button>
          </div>

          {result.stage && (
            <div className="mt-3">
              <Badge status={String(result.stage)} size="sm" />
            </div>
          )}

          <div className="mt-4 grid grid-cols-12 gap-2">
            {steps.map((s) => {
              const step = result.steps?.[s.key];
              const ok = Boolean(step?.present);
              const eid = String(step?.eventId || '').trim();
              return (
                <div key={s.key} className="col-span-12 md:col-span-6 p-4 rounded-2xl border border-slate-100 bg-slate-50">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-[10px] font-black text-slate-700 uppercase">{s.label}</div>
                    <Badge status={ok ? 'READY' : 'MISSING'} size="sm" />
                  </div>
                  <div className="mt-2 text-[10px] font-mono text-slate-500 break-all">{eid || '-'}</div>
                  <div className="mt-1 text-[10px] font-mono text-slate-400 break-all">{String(step?.occurredOn || '') || ''}</div>
                </div>
              );
            })}
          </div>

          {Array.isArray(result.issues) && result.issues.length > 0 && (
            <div className="mt-4">
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Issues</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {result.issues.map((it) => (
                  <span key={it} className="px-3 py-1 rounded-full bg-white border border-rose-200 text-[10px] font-mono text-rose-700">
                    {it}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
};

