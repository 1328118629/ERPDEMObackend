import React, { useMemo, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Button, Badge } from '../../ui/components/SharedUI';
import { flowRunnerService, FlowRunResult } from '../../application/FlowRunnerService';
import { causalEngine } from '../../core/CausalEngine';

const UI_TEXT = {
  TITLE: 'Full Flow Runner',
  SUBTITLE: 'Run real cross-domain circulation and get trace tokens for replay.',
  RUN: 'Run full flow',
  RUNNING: 'Running...',
  RESULT: 'Last run result',
  SUPER_TRACE: 'Super trace (end-to-end)',
  SALES_TRACE: 'Sales legacy trace',
  PROC_TRACE: 'Procurement legacy trace',
  REPLAY: 'Replay trace',
  NO_RUN: 'No run yet. Click "Run full flow".',
  ERR: 'Run failed',
  CLOSE: 'Close',
  TRACE_EVENTS: 'TRACE EVENTS',
} as const;

const short = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n)}…`);

const TraceReplayModal: React.FC<{ traceToken: string; onClose: () => void }> = ({ traceToken, onClose }) => {
  const events = causalEngine.getTraceChain(traceToken);
  return (
    <div className="fixed inset-0 z-[280] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-6 animate-in fade-in duration-200">
      <Card className="max-w-4xl w-full bg-white rounded-[3rem] shadow-3xl p-0 overflow-hidden border-none">
        <div className="px-10 py-8 bg-slate-950 text-white flex items-start justify-between">
          <div>
            <div className="text-[10px] font-black uppercase tracking-[0.3em] text-white/60">{UI_TEXT.TRACE_EVENTS}</div>
            <div className="mt-2 text-xl font-black tracking-tight">{short(traceToken, 56)}</div>
            <div className="mt-2 text-[10px] font-mono text-white/50">{events.length} events</div>
          </div>
          <Button variant="ghost" className="text-white/70 hover:text-white hover:bg-white/10 rounded-2xl" onClick={onClose}>
            {UI_TEXT.CLOSE}
          </Button>
        </div>
        <div className="p-8 max-h-[70vh] overflow-auto custom-scrollbar space-y-3">
          {events.map((e, idx) => (
            <div key={`${e.id}-${idx}`} className="p-5 rounded-2xl border border-slate-100 bg-white hover:bg-slate-50 transition-colors">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-[10px] font-black text-slate-500 shrink-0">
                    {idx + 1}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 truncate">{e.eventType}</div>
                    <div className="mt-1 text-[10px] font-mono text-slate-400 truncate">
                      id={short(String(e.id), 20)} • subject={short(String(e.subjectId || '-'), 20)}
                    </div>
                  </div>
                </div>
                <div className="text-[10px] font-mono text-slate-400 shrink-0">{new Date(e.occurredOn).toISOString()}</div>
              </div>
              {e.decisionOutput && (
                <div className="mt-3 text-[11px] font-mono text-slate-700 break-words bg-slate-50 border border-slate-100 rounded-2xl p-4">
                  {short(JSON.stringify(e.decisionOutput), 520)}
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

const FlowRunnerView: React.FC<{ onNavigate?: (id: string) => void }> = ({ onNavigate }) => {
  const [running, setRunning] = useState(false);
  const [last, setLast] = useState<FlowRunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [replayTrace, setReplayTrace] = useState<string | null>(null);

  const quickLinks = useMemo(
    () => [
      { id: 'finance', label: 'Finance' },
      { id: 'sales', label: 'Sales' },
      { id: 'production', label: 'Production' },
      { id: 'inventory', label: 'Inventory' },
      { id: 'asset', label: 'Asset' },
    ],
    [],
  );

  return (
    <div className="space-y-10 animate-in fade-in pb-12">
      {replayTrace && <TraceReplayModal traceToken={replayTrace} onClose={() => setReplayTrace(null)} />}

      <header className="flex items-end justify-between">
        <div>
          <h2 className="text-4xl font-black text-slate-900 tracking-tighter uppercase italic">{UI_TEXT.TITLE}</h2>
          <div className="mt-3 text-xs font-bold text-slate-400">{UI_TEXT.SUBTITLE}</div>
        </div>
        <div className="flex items-center gap-2">
          {quickLinks.map(l => (
            <button
              key={l.id}
              onClick={() => onNavigate?.(l.id)}
              className="px-4 py-2 rounded-2xl text-[10px] font-black uppercase border border-slate-200 bg-white text-slate-600 hover:border-slate-900 hover:text-slate-900 transition-colors"
            >
              {l.label}
            </button>
          ))}
        </div>
      </header>

      {error && (
        <Card className="p-6 bg-rose-50 border border-rose-200 rounded-[2rem]">
          <div className="text-[10px] font-black text-rose-700 uppercase tracking-widest">{UI_TEXT.ERR}</div>
          <div className="mt-2 text-xs font-mono text-rose-800 break-words">{error}</div>
        </Card>
      )}

      <Card className="p-8 rounded-[2.5rem] bg-white border-slate-100 shadow-xl">
        <div className="flex items-center justify-between gap-6">
          <div>
            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Run</div>
            <div className="mt-2 text-sm font-bold text-slate-700">
              Executes: P2P (PO→GR→IV→Pay) + P2M/WIP (MO) + O2C (Ship→Pay)
            </div>
          </div>
          <Button
            className="h-14 px-8 rounded-2xl font-black uppercase text-xs tracking-widest"
            disabled={running}
            onClick={async () => {
              setError(null);
              setRunning(true);
              try {
                const res = await flowRunnerService.runFullFlow();
                setLast(res);
              } catch (e: any) {
                setError(e?.message || 'Unknown error');
              } finally {
                setRunning(false);
              }
            }}
          >
            {running ? UI_TEXT.RUNNING : UI_TEXT.RUN}
          </Button>
        </div>
      </Card>

      <Card className="p-8 rounded-[2.5rem] bg-white border-slate-100 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.RESULT}</div>
          <Badge status={last ? `OK_${last.runId}` : 'EMPTY'} size="sm" />
        </div>

        {!last ? (
          <div className="text-sm font-bold text-slate-400">{UI_TEXT.NO_RUN}</div>
        ) : (
          <div className="grid grid-cols-12 gap-6">
            <div className="col-span-12">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.SUPER_TRACE}</div>
              <div className="p-5 rounded-2xl border border-slate-100 bg-slate-50">
                <div className="text-xs font-mono text-slate-700 break-words">{last.traces.superTraceToken}</div>
                <div className="mt-3 flex gap-2">
                  <Button
                    variant="outline"
                    className="h-10 px-5 rounded-2xl text-[10px] font-black uppercase bg-white"
                    onClick={() => setReplayTrace(last.traces.superTraceToken)}
                  >
                    {UI_TEXT.REPLAY}
                  </Button>
                </div>
              </div>
            </div>
            <div className="col-span-12 lg:col-span-6">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.SALES_TRACE}</div>
              <div className="p-5 rounded-2xl border border-slate-100 bg-slate-50">
                <div className="text-xs font-mono text-slate-700 break-words">{last.traces.salesLegacyTraceToken}</div>
                <div className="mt-3 flex gap-2">
                  <Button variant="outline" className="h-10 px-5 rounded-2xl text-[10px] font-black uppercase bg-white" onClick={() => setReplayTrace(last.traces.salesLegacyTraceToken)}>
                    {UI_TEXT.REPLAY}
                  </Button>
                  <Button variant="ghost" className="h-10 px-5 rounded-2xl text-[10px] font-black uppercase" onClick={() => onNavigate?.('asset')}>
                    Open SKU Inspector
                  </Button>
                </div>
              </div>
            </div>
            <div className="col-span-12 lg:col-span-6">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.PROC_TRACE}</div>
              <div className="p-5 rounded-2xl border border-slate-100 bg-slate-50">
                <div className="text-xs font-mono text-slate-700 break-words">{last.traces.procurementLegacyTraceToken}</div>
                <div className="mt-3 flex gap-2">
                  <Button variant="outline" className="h-10 px-5 rounded-2xl text-[10px] font-black uppercase bg-white" onClick={() => setReplayTrace(last.traces.procurementLegacyTraceToken)}>
                    {UI_TEXT.REPLAY}
                  </Button>
                  <Button variant="ghost" className="h-10 px-5 rounded-2xl text-[10px] font-black uppercase" onClick={() => onNavigate?.('finance')}>
                    Open P2P
                  </Button>
                </div>
              </div>
            </div>

            <div className="col-span-12">
              <div className="mt-2 grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="p-4 rounded-2xl border border-slate-100 bg-white">
                  <div className="text-[10px] font-black text-slate-400 uppercase">SO</div>
                  <div className="mt-1 text-xs font-mono text-slate-700 break-words">{last.entities.soId}</div>
                </div>
                <div className="p-4 rounded-2xl border border-slate-100 bg-white">
                  <div className="text-[10px] font-black text-slate-400 uppercase">MO</div>
                  <div className="mt-1 text-xs font-mono text-slate-700 break-words">{last.entities.moIds.join(', ')}</div>
                </div>
                <div className="p-4 rounded-2xl border border-slate-100 bg-white">
                  <div className="text-[10px] font-black text-slate-400 uppercase">PO</div>
                  <div className="mt-1 text-xs font-mono text-slate-700 break-words">{last.entities.poId}</div>
                </div>
                <div className="p-4 rounded-2xl border border-slate-100 bg-white">
                  <div className="text-[10px] font-black text-slate-400 uppercase">Material SKU</div>
                  <div className="mt-1 text-xs font-mono text-slate-700 break-words">{last.entities.materialSkuId}</div>
                </div>
                <div className="p-4 rounded-2xl border border-slate-100 bg-white">
                  <div className="text-[10px] font-black text-slate-400 uppercase">Product SKU</div>
                  <div className="mt-1 text-xs font-mono text-slate-700 break-words">{last.entities.productSkuId}</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
};

export const flowRunnerPlugin: PluginDefinition = {
  id: 'flow_runner',
  name: 'Flow Runner',
  version: '1.0.0',
  icon: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
    </svg>
  ),
  component: FlowRunnerView,
};


