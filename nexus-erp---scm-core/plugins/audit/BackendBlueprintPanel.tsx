import React, { useEffect, useMemo, useState } from 'react';
import { Button, Card, Badge } from '../../ui/components/SharedUI';
import type { PluginDefinition } from '../../types';

type BackendIntegrationMode = 'STATELOG_ONLY' | 'HYBRID' | 'FULL';

type BackendRuntime = 'NODE_NEST' | 'JAVA_SPRING' | 'DOTNET_ASPNET' | 'GO_FIBER';
type BackendDatabase = 'POSTGRES' | 'MYSQL';
type BackendAuth = 'JWT_REFRESH' | 'SESSION_COOKIE';
type BackendDeployment = 'DOCKER_COMPOSE' | 'K8S';
type BackendMessaging = 'NONE' | 'KAFKA' | 'RABBITMQ';

type BlueprintDecision = {
  id: string;
  title: string;
  rationale: string;
  createdAtIso: string;
};

type BlueprintPhaseId = 'P0_FOUNDATION' | 'P1_STATELOG' | 'P2_HYBRID' | 'P3_FULL';

type BlueprintPhase = {
  id: BlueprintPhaseId;
  enabled: boolean;
  weeks: number;
};

type BackendBlueprintState = {
  version: 1;
  mode: BackendIntegrationMode;
  runtime: BackendRuntime;
  database: BackendDatabase;
  auth: BackendAuth;
  deployment: BackendDeployment;
  messaging: BackendMessaging;
  phases: BlueprintPhase[];
  decisions: BlueprintDecision[];
};

const STORAGE_KEY = 'nexus:erp_audit:backend_blueprint:v1';

const UI_TEXT = {
  TITLE: 'Backend Blueprint',
  SUBTITLE: 'Brainstorm the backend shape with concrete decisions: stack, phases, APIs, and risks.',
  STACK: 'Stack',
  MODE: 'Integration mode',
  RUNTIME: 'Runtime',
  DATABASE: 'Database',
  AUTH: 'Auth',
  DEPLOYMENT: 'Deployment',
  MESSAGING: 'Messaging',
  PHASES: 'Phases',
  APIS: 'Required APIs (first cut)',
  RISKS: 'Primary risks to design for',
  DECISIONS: 'Decision log',
  ADD_DECISION: 'Add decision',
  EXPORT: 'Export JSON',
  COPY: 'Copy JSON',
  COPIED: 'Copied',
} as const;

function safeGetStorage(key: string): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

function safeJson(payload: unknown): string {
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return JSON.stringify({ error: 'Could not serialize payload' }, null, 2);
  }
}

function downloadJsonFile(filename: string, payload: unknown): void {
  const json = safeJson(payload);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function newId(prefix: string): string {
  const rnd = Math.random().toString(16).slice(2);
  return `${prefix}_${Date.now()}_${rnd}`;
}

function clampWeeks(n: unknown): number {
  const x = Math.floor(Number(n));
  if (!Number.isFinite(x)) return 1;
  return Math.max(1, Math.min(104, x));
}

function defaultState(mode: BackendIntegrationMode): BackendBlueprintState {
  const phases: BlueprintPhase[] = [
    { id: 'P0_FOUNDATION', enabled: true, weeks: 2 },
    { id: 'P1_STATELOG', enabled: true, weeks: 2 },
    { id: 'P2_HYBRID', enabled: mode !== 'STATELOG_ONLY', weeks: 4 },
    { id: 'P3_FULL', enabled: mode === 'FULL', weeks: 10 },
  ];
  return {
    version: 1,
    mode,
    runtime: 'NODE_NEST',
    database: 'POSTGRES',
    auth: 'JWT_REFRESH',
    deployment: 'DOCKER_COMPOSE',
    messaging: 'NONE',
    phases,
    decisions: [],
  };
}

function phaseLabel(id: BlueprintPhaseId): string {
  if (id === 'P0_FOUNDATION') return 'P0: Contracts + idempotency + auth shape';
  if (id === 'P1_STATELOG') return 'P1: Durable StateLog (DB + indexes + retention)';
  if (id === 'P2_HYBRID') return 'P2: Hybrid repos (Sales/Procurement/Inventory first)';
  return 'P3: Full backend (all repos + workflows + reporting)';
}

type ApiSpec = { id: string; method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; path: string; note: string };

function buildApiList(state: BackendBlueprintState): ApiSpec[] {
  const apis: ApiSpec[] = [
    { id: 'stateLogList', method: 'GET', path: '/api/state-logs?limit=&cursor=', note: 'List history (cursor pagination) for timeline/search.' },
    { id: 'stateLogAppend', method: 'POST', path: '/api/state-logs', note: 'Append StateLog (idempotencyKey required).' },
    // Read-side MVP (A+B): build minimal usable views directly from StateLog.
    { id: 'p2pReadSummary', method: 'GET', path: '/api/read/p2p/summary?poId=', note: 'P2P recon summary (Approved → GR → Invoice → Payment) projected from StateLog.' },
    { id: 'wipReadSummary', method: 'GET', path: '/api/read/wip/summary?moId=', note: 'MOM/WIP summary (Material → Process → Putaway) projected from StateLog.' },
  ];

  const needsHybrid = state.mode !== 'STATELOG_ONLY';
  const needsFull = state.mode === 'FULL';

  if (needsHybrid) {
    apis.push(
      { id: 'salesOrders', method: 'GET', path: '/api/sales/orders?query=', note: 'Quick search + list for O2C cockpit.' },
      { id: 'salesOrderGet', method: 'GET', path: '/api/sales/orders/:id', note: 'Read order for deep-link (FocusContext jump-in).' },
      { id: 'procPo', method: 'GET', path: '/api/procurement/pos?query=', note: 'Quick search + list for P2P cockpit.' },
      { id: 'invSku', method: 'GET', path: '/api/inventory/skus?query=', note: 'SKU lookup (trace center + inventory).' },
    );
  }

  if (needsFull) {
    apis.push(
      { id: 'iamSession', method: 'POST', path: '/api/auth/login', note: 'Auth entry point (JWT or cookie session).' },
      { id: 'iamMe', method: 'GET', path: '/api/auth/me', note: 'Resolve permissions + org scope.' },
      { id: 'workflow', method: 'POST', path: '/api/workflows/:key/submit', note: 'Approvals / governance.' },
      { id: 'exports', method: 'POST', path: '/api/exports', note: 'PDF/Excel generation (async + signed URLs).' },
    );
  }

  return apis;
}

function buildRiskList(state: BackendBlueprintState): Array<{ id: string; title: string; note: string }> {
  const base = [
    { id: 'contract', title: 'Contract drift', note: 'Freeze DTOs early; version APIs; consider schema-driven generation.' },
    { id: 'idempotency', title: 'Idempotency + double-write', note: 'Every command must be idempotent; decide “event first” vs “state first” write order.' },
    { id: 'consistency', title: 'Eventual consistency UX', note: 'UI must show pending/confirmed across flows (not only Finance).' },
    { id: 'auth', title: 'Authorization source of truth', note: 'Backend must enforce RBAC/ABAC; UI-only checks are not sufficient.' },
    { id: 'migration', title: 'Migrations + backfills', note: 'Introduce migration discipline before moving repos to DB.' },
  ];
  if (state.mode === 'FULL') {
    return [
      ...base,
      { id: 'tenancy', title: 'Multi-entity / tenancy', note: 'Define org model (company/plant/warehouse) early to avoid table rewrites.' },
      { id: 'observability', title: 'Observability + audit retention', note: 'Trace correlation, retention policy, and audit export are “go-live blockers”.' },
    ];
  }
  return base;
}

/**
 * BackendBlueprintPanel
 *
 * A UI-first "living document" for backend planning.
 * It persists choices in localStorage and can export a JSON plan for team discussion.
 */
export interface BackendBlueprintPanelProps {
  mode: BackendIntegrationMode;
  backendOnline?: boolean;
  liveModules?: PluginDefinition[];
}

export const BackendBlueprintPanel: React.FC<BackendBlueprintPanelProps> = ({ mode, backendOnline }) => {
  const [copiedAt, setCopiedAt] = useState<number | null>(null);
  const [state, setState] = useState<BackendBlueprintState>(() => {
    const raw = safeGetStorage(STORAGE_KEY);
    if (!raw) return defaultState(mode);
    try {
      const parsed = JSON.parse(raw) as BackendBlueprintState;
      if (parsed?.version !== 1) return defaultState(mode);
      return { ...parsed, mode };
    } catch {
      return defaultState(mode);
    }
  });

  useEffect(() => {
    // Keep in sync with ERP Audit sidebar mode selector.
    setState((prev) => {
      const next = { ...prev, mode };
      if (mode === 'STATELOG_ONLY') {
        next.phases = next.phases.map((p) => (p.id === 'P3_FULL' || p.id === 'P2_HYBRID' ? { ...p, enabled: false } : p));
      } else if (mode === 'HYBRID') {
        next.phases = next.phases.map((p) => (p.id === 'P2_HYBRID' ? { ...p, enabled: true } : p.id === 'P3_FULL' ? { ...p, enabled: false } : p));
      } else if (mode === 'FULL') {
        next.phases = next.phases.map((p) => (p.id === 'P2_HYBRID' || p.id === 'P3_FULL' ? { ...p, enabled: true } : p));
      }
      return next;
    });
  }, [mode]);

  useEffect(() => {
    safeSetStorage(STORAGE_KEY, safeJson(state));
  }, [state]);

  const apiList = useMemo(() => buildApiList(state), [state]);
  const riskList = useMemo(() => buildRiskList(state), [state]);

  const totalWeeks = useMemo(() => {
    return state.phases.filter((p) => p.enabled).reduce((sum, p) => sum + clampWeeks(p.weeks), 0);
  }, [state.phases]);

  const exported = useMemo(() => {
    return {
      ...state,
      computed: {
        totalWeeks,
        apis: apiList,
        risks: riskList,
        backendReachability: backendOnline ? 'ONLINE' : 'UNKNOWN_OR_OFFLINE',
        generatedAtIso: new Date().toISOString(),
      },
    };
  }, [apiList, backendOnline, riskList, state, totalWeeks]);

  const copyLabel = useMemo(() => {
    if (!copiedAt) return UI_TEXT.COPY;
    if (Date.now() - copiedAt < 1500) return UI_TEXT.COPIED;
    return UI_TEXT.COPY;
  }, [copiedAt]);

  return (
    <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-black text-slate-900 uppercase tracking-widest">{UI_TEXT.TITLE}</div>
          <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.SUBTITLE}</div>
        </div>
        <div className="flex items-center gap-2">
          <Badge status={mode === 'STATELOG_ONLY' ? 'EVENT_STORE' : mode === 'HYBRID' ? 'HYBRID' : 'FULL'} size="sm" />
          {typeof backendOnline === 'boolean' && <Badge status={backendOnline ? 'BACKEND_ONLINE' : 'BACKEND_OFFLINE'} size="sm" />}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.STACK}</div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.RUNTIME}</div>
                <select
                  value={state.runtime}
                  onChange={(e) => setState((prev) => ({ ...prev, runtime: e.target.value as BackendRuntime }))}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                >
                  <option value="NODE_NEST">Node (NestJS)</option>
                  <option value="JAVA_SPRING">Java (Spring Boot)</option>
                  <option value="DOTNET_ASPNET">.NET (ASP.NET)</option>
                  <option value="GO_FIBER">Go (Fiber)</option>
                </select>
              </div>
              <div>
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.DATABASE}</div>
                <select
                  value={state.database}
                  onChange={(e) => setState((prev) => ({ ...prev, database: e.target.value as BackendDatabase }))}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                >
                  <option value="POSTGRES">Postgres</option>
                  <option value="MYSQL">MySQL</option>
                </select>
              </div>
              <div>
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.AUTH}</div>
                <select
                  value={state.auth}
                  onChange={(e) => setState((prev) => ({ ...prev, auth: e.target.value as BackendAuth }))}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                >
                  <option value="JWT_REFRESH">JWT + refresh</option>
                  <option value="SESSION_COOKIE">Cookie session</option>
                </select>
              </div>
              <div>
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.DEPLOYMENT}</div>
                <select
                  value={state.deployment}
                  onChange={(e) => setState((prev) => ({ ...prev, deployment: e.target.value as BackendDeployment }))}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                >
                  <option value="DOCKER_COMPOSE">Docker Compose</option>
                  <option value="K8S">Kubernetes</option>
                </select>
              </div>
              <div className="col-span-2">
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.MESSAGING}</div>
                <select
                  value={state.messaging}
                  onChange={(e) => setState((prev) => ({ ...prev, messaging: e.target.value as BackendMessaging }))}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                >
                  <option value="NONE">None (DB only)</option>
                  <option value="KAFKA">Kafka</option>
                  <option value="RABBITMQ">RabbitMQ</option>
                </select>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="flex items-center justify-between">
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.PHASES}</div>
              <div className="text-[10px] font-mono text-slate-500">{totalWeeks}w</div>
            </div>
            <div className="mt-3 space-y-2">
              {state.phases.map((p) => (
                <div key={p.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setState((prev) => ({ ...prev, phases: prev.phases.map((x) => (x.id === p.id ? { ...x, enabled: !x.enabled } : x)) }))}
                      className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                        p.enabled ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                      }`}
                      title="Toggle"
                    >
                      {p.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-black text-slate-900">{phaseLabel(p.id)}</div>
                    </div>
                    <input
                      value={String(p.weeks)}
                      onChange={(e) =>
                        setState((prev) => ({
                          ...prev,
                          phases: prev.phases.map((x) => (x.id === p.id ? { ...x, weeks: clampWeeks(e.target.value) } : x)),
                        }))
                      }
                      className="w-20 h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                      inputMode="numeric"
                      aria-label="Weeks"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.APIS}</div>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
              {apiList.map((a) => (
                <div key={a.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                  <div className="text-[10px] font-black text-slate-900">
                    <span className="font-mono">{a.method}</span> <span className="font-mono">{a.path}</span>
                  </div>
                  <div className="mt-2 text-[11px] font-bold text-slate-500">{a.note}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.RISKS}</div>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
              {riskList.slice(0, 6).map((r) => (
                <div key={r.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                  <div className="text-[10px] font-black text-slate-900">{r.title}</div>
                  <div className="mt-2 text-[11px] font-bold text-slate-500">{r.note}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.DECISIONS}</div>
                <div className="mt-1 text-[11px] font-bold text-slate-500">Write down decisions to avoid churn later.</div>
              </div>
              <Button
                variant="outline"
                className="h-10 px-4 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
                onClick={() =>
                  setState((prev) => ({
                    ...prev,
                    decisions: [
                      ...prev.decisions,
                      { id: newId('decision'), title: 'Decision', rationale: '', createdAtIso: new Date().toISOString() },
                    ],
                  }))
                }
              >
                {UI_TEXT.ADD_DECISION}
              </Button>
            </div>

            {state.decisions.length === 0 ? (
              <div className="mt-3 rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <div className="text-[11px] font-bold text-slate-500">
                  Add a decision when you agree on a rule like “event-first writes” or “org model is company→plant→warehouse”.
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                {state.decisions.map((d) => (
                  <div key={d.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-[10px] font-mono text-slate-400">{d.createdAtIso}</div>
                      <button
                        type="button"
                        onClick={() => setState((prev) => ({ ...prev, decisions: prev.decisions.filter((x) => x.id !== d.id) }))}
                        className="px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border bg-white text-rose-600 border-rose-200 hover:border-rose-500"
                      >
                        Remove
                      </button>
                    </div>
                    <input
                      value={d.title}
                      onChange={(e) =>
                        setState((prev) => ({
                          ...prev,
                          decisions: prev.decisions.map((x) => (x.id === d.id ? { ...x, title: e.target.value } : x)),
                        }))
                      }
                      className="mt-3 w-full h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-900 outline-none focus:border-indigo-500"
                      aria-label="Decision title"
                    />
                    <textarea
                      value={d.rationale}
                      onChange={(e) =>
                        setState((prev) => ({
                          ...prev,
                          decisions: prev.decisions.map((x) => (x.id === d.id ? { ...x, rationale: e.target.value } : x)),
                        }))
                      }
                      className="mt-3 w-full min-h-[90px] rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 outline-none focus:border-indigo-500"
                      aria-label="Decision rationale"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
                onClick={() => downloadJsonFile('backend-blueprint.json', exported)}
              >
                {UI_TEXT.EXPORT}
              </Button>
              <Button
                variant="outline"
                className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
                onClick={async () => {
                  const text = safeJson(exported);
                  if (navigator?.clipboard?.writeText) {
                    await navigator.clipboard.writeText(text);
                    setCopiedAt(Date.now());
                  }
                }}
              >
                {copyLabel}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
};




