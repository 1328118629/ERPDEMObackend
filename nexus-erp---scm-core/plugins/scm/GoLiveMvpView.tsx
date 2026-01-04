import React, { useEffect, useMemo, useState } from 'react';
import { Card, Badge, Button } from '../../ui/components/SharedUI';
import { flowRunnerService, FlowRunResult } from '../../application/FlowRunnerService';
import { setFocusContext } from '../../ui/interaction/FocusContext';
import { useToast } from '../../ui/interaction/toast/ToastContext';
import { causalEngine } from '../../core/CausalEngine';

export type ScmTabId = 'STRATEGY' | 'INVENTORY' | 'PRODUCTION' | 'PROCUREMENT' | 'SUPPLIER' | 'QUALITY' | 'LOGISTICS' | 'INBOUND' | 'ASSETS' | 'GOLIVE';

export type GoLiveCompanySize = 5 | 50 | 500;

export type GoLiveMvpViewProps = {
  companySize: GoLiveCompanySize;
  onChangeCompanySize: (n: GoLiveCompanySize) => void;
  onNavigate?: (moduleId: string) => void;
  onOpenScmTab: (tab: ScmTabId) => void;
};

const UI_TEXT = {
  TITLE: 'Go-Live MVP',
  SUBTITLE: 'A single, minimal circulation loop that must work before any “big ERP” discussion.',
  COMPANY_SIZE: 'Company size',
  RUN: 'Run MVP flow',
  RUNNING: 'Running...',
  LAST_RUN: 'Last run',
  TRACE_CENTER: 'Open Trace Center',
  OPEN_TAB: 'Open tab',
  REPLAY_TRACE: 'Replay trace',
  REQUIRED: 'Required modules to go live',
  BLOCKERS: 'Go-live blockers (not modules)',
  NO_RUN: 'No run yet. Click “Run MVP flow”.',
} as const;

function safeJsonParse<T>(s: string, fallback: T): T {
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage);
  } catch {
    return false;
  }
}

const STORAGE_KEY_LAST_RUN = 'nexus:golive:lastRun';

function loadLastRun(): FlowRunResult | null {
  if (!canUseStorage()) return null;
  const raw = String(window.localStorage.getItem(STORAGE_KEY_LAST_RUN) || '').trim();
  if (!raw) return null;
  return safeJsonParse<FlowRunResult | null>(raw, null);
}

function saveLastRun(r: FlowRunResult): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY_LAST_RUN, JSON.stringify(r));
  } catch {
    // ignore
  }
}

type ModuleItem = { id: string; label: string; where: 'SCM' | 'ERP'; required: boolean; note?: string };

function buildModuleChecklist(size: GoLiveCompanySize): { modules: ModuleItem[]; blockers: Array<{ id: string; title: string; note: string }> } {
  const base: ModuleItem[] = [
    { id: 'scm', label: 'SCM Brain (single entry)', where: 'SCM', required: true },
    { id: 'inventory', label: 'WMS / Inventory', where: 'SCM', required: true },
    { id: 'procurement', label: 'SRM / Procurement', where: 'SCM', required: true },
    { id: 'inbound_ai', label: 'GR / Receiving', where: 'SCM', required: true },
    { id: 'production', label: 'MOM / Production', where: 'SCM', required: true },
    { id: 'sales', label: 'Sales orders', where: 'ERP', required: true },
  ];

  const mid: ModuleItem[] = [
    { id: 'supplier', label: 'Supplier master', where: 'SCM', required: true },
    { id: 'quality', label: 'QMS / Inspections', where: 'SCM', required: true },
    { id: 'logistics', label: 'TMS / Shipments', where: 'SCM', required: true },
    { id: 'finance', label: 'Finance (P2P/O2C)', where: 'ERP', required: true },
    { id: 'planning', label: 'Planning / MRP', where: 'ERP', required: false, note: 'Nice-to-have for 50, required for complex mix.' },
    { id: 'trace_center', label: 'Trace Center (ops visibility)', where: 'ERP', required: false },
  ];

  const big: ModuleItem[] = [
    { id: 'mdm', label: 'MDM (master governance)', where: 'ERP', required: true },
    { id: 'integration_hub', label: 'Integration Hub', where: 'ERP', required: true },
    { id: 'personnel', label: 'IAM/Personnel', where: 'ERP', required: true },
    { id: 'asset', label: 'EAM / Assets', where: 'SCM', required: false },
    { id: 'engineering_map', label: 'Engineering Map (governance)', where: 'ERP', required: false },
  ];

  const blockersBase = [
    { id: 'persistence', title: 'Persistence', note: 'Business data is still in-memory; a real DB + migrations is needed for production.' },
    { id: 'roles', title: 'RBAC', note: 'Permissions exist but must be enforced on all critical actions (approve/commit/post).' },
    { id: 'docs', title: 'Documents', note: 'Printable/exportable documents (PO, GR, invoices) are needed for real operations.' },
  ];
  const blockersMid = [
    { id: 'workflow', title: 'Workflow/Approvals', note: 'Approvals need consistent UX (tasks, escalation, audit) across departments.' },
    { id: 'reconciliation', title: 'Reconciliation', note: 'Idempotency/retries/recon rules are required for integration reliability.' },
  ];
  const blockersBig = [
    { id: 'multiEntity', title: 'Multi-entity', note: 'Plants/companies/currencies/periods and data segregation must exist.' },
    { id: 'compliance', title: 'Compliance', note: 'Audit retention, logging, security hardening, change controls.' },
  ];

  if (size === 5) return { modules: base, blockers: blockersBase };
  if (size === 50) return { modules: [...base, ...mid], blockers: [...blockersBase, ...blockersMid] };
  return { modules: [...base, ...mid, ...big], blockers: [...blockersBase, ...blockersMid, ...blockersBig] };
}

export const GoLiveMvpView: React.FC<GoLiveMvpViewProps> = ({ companySize, onChangeCompanySize, onNavigate, onOpenScmTab }) => {
  const toast = useToast();
  const [running, setRunning] = useState(false);
  const [last, setLast] = useState<FlowRunResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLast(loadLastRun());
  }, []);

  const checklist = useMemo(() => buildModuleChecklist(companySize), [companySize]);

  const traceEvents = useMemo(() => {
    if (!last?.traces?.superTraceToken) return 0;
    return causalEngine.getTraceChain(last.traces.superTraceToken).length;
  }, [last?.traces?.superTraceToken]);

  const run = async () => {
    setError(null);
    setRunning(true);
    try {
      const res = await flowRunnerService.runFullFlow();
      setLast(res);
      saveLastRun(res);
      toast.push({ title: 'MVP flow completed', message: `${res.runId} • events=${causalEngine.getTraceChain(res.traces.superTraceToken).length}`, tone: 'success' });
    } catch (e: any) {
      const msg = e?.message || String(e);
      setError(msg);
      toast.push({ title: 'MVP flow failed', message: msg, tone: 'error', ttlMs: 9000 });
    } finally {
      setRunning(false);
    }
  };

  const openScmFor = (tab: ScmTabId, focus?: () => void) => {
    if (focus) focus();
    onOpenScmTab(tab);
  };

  return (
    <div className="space-y-8 animate-in fade-in pb-20">
      <header className="px-2">
        <div className="text-4xl font-black text-slate-900 tracking-tighter uppercase italic">{UI_TEXT.TITLE}</div>
        <div className="mt-3 text-[10px] font-bold text-slate-400 uppercase tracking-[0.35em] border-l-4 border-indigo-600 pl-4">
          {UI_TEXT.SUBTITLE}
        </div>
      </header>

      <div className="grid grid-cols-12 gap-6 items-start">
        <Card className="col-span-12 lg:col-span-4 p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm space-y-4">
          <div>
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.COMPANY_SIZE}</div>
            <div className="grid grid-cols-3 gap-2">
              {[5, 50, 500].map((n) => (
                <button
                  key={`size-${n}`}
                  onClick={() => onChangeCompanySize(n as GoLiveCompanySize)}
                  className={`h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                    companySize === n ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                  }`}
                  type="button"
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <Card className="p-5 rounded-[1.5rem] border border-slate-100 bg-slate-50">
            <div className="flex items-center justify-between">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.LAST_RUN}</div>
              <Badge status={last ? 'READY' : 'EMPTY'} size="sm" />
            </div>
            {!last ? (
              <div className="mt-2 text-xs font-bold text-slate-400">{UI_TEXT.NO_RUN}</div>
            ) : (
              <div className="mt-2 space-y-2">
                <div className="text-[11px] font-mono text-slate-700 break-words">runId={last.runId}</div>
                <div className="text-[11px] font-mono text-slate-700 break-words">trace={last.traces.superTraceToken}</div>
                <div className="text-[10px] font-mono text-slate-500">events={traceEvents}</div>
              </div>
            )}
          </Card>

          {error && (
            <Card className="p-5 rounded-[1.5rem] border border-rose-200 bg-rose-50">
              <div className="text-[10px] font-black text-rose-700 uppercase tracking-widest">Error</div>
              <div className="mt-2 text-[11px] font-mono text-rose-800 break-words">{error}</div>
            </Card>
          )}

          <Button className="h-12 rounded-2xl font-black uppercase text-[10px] tracking-widest" disabled={running} onClick={run}>
            {running ? UI_TEXT.RUNNING : UI_TEXT.RUN}
          </Button>

          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
              disabled={!last}
              onClick={() => onNavigate?.('trace_center')}
            >
              {UI_TEXT.TRACE_CENTER}
            </Button>
            <Button
              variant="outline"
              className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
              disabled={!last}
              onClick={() => {
                if (!last) return;
                setFocusContext({ focusTraceToken: last.traces.superTraceToken });
                onNavigate?.('trace_center');
              }}
            >
              {UI_TEXT.REPLAY_TRACE}
            </Button>
          </div>
        </Card>

        <div className="col-span-12 lg:col-span-8 space-y-6">
          <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="text-xs font-black text-slate-900 uppercase tracking-widest">{UI_TEXT.REQUIRED}</div>
              <div className="text-[10px] font-mono text-slate-400">{checklist.modules.length} items</div>
            </div>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              {checklist.modules.map((m) => (
                <div key={m.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[10px] font-black text-slate-900 truncate">
                        {m.label}
                      </div>
                      <div className="mt-1 text-[10px] font-mono text-slate-400">{m.where} • {m.id}</div>
                      {m.note && <div className="mt-2 text-[11px] font-bold text-slate-500">{m.note}</div>}
                    </div>
                    <span className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase ${m.required ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
                      {m.required ? 'REQ' : 'OPT'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
            <div className="text-xs font-black text-slate-900 uppercase tracking-widest">{UI_TEXT.BLOCKERS}</div>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              {checklist.blockers.map((b) => (
                <div key={b.id} className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                  <div className="text-[10px] font-black text-amber-800 uppercase tracking-widest">{b.title}</div>
                  <div className="mt-2 text-[11px] font-bold text-amber-900">{b.note}</div>
                </div>
              ))}
            </div>
          </Card>

          {last && (
            <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="text-xs font-black text-slate-900 uppercase tracking-widest">This run created</div>
                <Badge status={last.runId} size="sm" />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    setFocusContext({ focusPoId: last.entities.poId });
                    openScmFor('PROCUREMENT');
                  }}
                  className="px-3 py-2 rounded-2xl bg-slate-100 text-slate-700 text-[10px] font-black hover:bg-slate-200 transition-colors"
                >
                  PO {last.entities.poId} • {UI_TEXT.OPEN_TAB} Procurement
                </button>
                <button
                  onClick={() => {
                    setFocusContext({ focusSkuId: last.entities.materialSkuId });
                    openScmFor('INVENTORY');
                  }}
                  className="px-3 py-2 rounded-2xl bg-slate-100 text-slate-700 text-[10px] font-black hover:bg-slate-200 transition-colors"
                >
                  SKU {last.entities.materialSkuId} • {UI_TEXT.OPEN_TAB} WMS
                </button>
                <button
                  onClick={() => {
                    setFocusContext({ focusMoId: last.entities.moIds[0] });
                    openScmFor('PRODUCTION');
                  }}
                  className="px-3 py-2 rounded-2xl bg-slate-100 text-slate-700 text-[10px] font-black hover:bg-slate-200 transition-colors"
                >
                  MO {last.entities.moIds[0]} • {UI_TEXT.OPEN_TAB} MOM
                </button>
                <button
                  onClick={() => {
                    setFocusContext({ focusOrderId: last.entities.soId });
                    onNavigate?.('sales');
                  }}
                  className="px-3 py-2 rounded-2xl bg-slate-100 text-slate-700 text-[10px] font-black hover:bg-slate-200 transition-colors"
                >
                  SO {last.entities.soId} • Open Sales
                </button>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};
























