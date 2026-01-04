import React, { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card } from '../../ui/components/SharedUI';

type BackendIntegrationMode = 'STATELOG_ONLY' | 'HYBRID' | 'FULL';

type CanonicalBackend = 'JAVA_SPRING' | 'NODE_NEST';
type AuthMode = 'JWT_REFRESH' | 'SESSION_COOKIE';
type TenancyMode = 'SINGLE_TENANT' | 'MULTI_ENTITY' | 'MULTI_TENANT';
type ApiVersioning = 'NONE' | 'URL_V1' | 'HEADER';
type PaginationStyle = 'OFFSET' | 'CURSOR';
type ErrorEnvelope = 'PLAIN' | 'PROBLEM_JSON' | 'NEXUS_ERROR_V1';
type WriteOrdering = 'EVENT_FIRST' | 'STATE_FIRST';
type ObservabilityLevel = 'MINIMAL' | 'STANDARD' | 'ENTERPRISE';

type DecisionStatus = 'DRAFT' | 'NEEDS_REVIEW' | 'APPROVED';

type BackendArchStateV1 = {
  version: 1;
  canonicalBackend: CanonicalBackend;
  integrationMode: BackendIntegrationMode;
  authMode: AuthMode;
  tenancyMode: TenancyMode;
  apiVersioning: ApiVersioning;
  pagination: PaginationStyle;
  errorEnvelope: ErrorEnvelope;
  correlationHeader: string;
  idempotencyHeader: string;
  writeOrdering: WriteOrdering;
  observability: ObservabilityLevel;
  readSidePolicy: 'READ_MODEL_DEFAULT';
  status: Record<string, DecisionStatus>;
  notes: Record<string, string>;
  updatedAtIso: string;
};

export interface BackendArchitectureDecisionsPanelProps {
  backendMode: BackendIntegrationMode;
  backendOnline?: boolean;
}

const STORAGE_KEY = 'nexus:erp_audit:backend_arch:v1';

const UI_TEXT = {
  TITLE: 'Backend Architecture Decisions',
  SUBTITLE: 'Define the contracts that must be stable before large-scale backend work: auth/tenancy, API conventions, idempotency, observability, read-side.',
  APPLY_JAVA_CANONICAL: 'Apply: Java canonical (defer IAM)',
  EXPORT: 'Export JSON',
  COPY: 'Copy JSON',
  COPIED: 'Copied',
  STATUS: 'Status',
  NOTES: 'Notes',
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

function defaultState(mode: BackendIntegrationMode): BackendArchStateV1 {
  return {
    version: 1,
    canonicalBackend: 'JAVA_SPRING',
    integrationMode: mode,
    authMode: 'SESSION_COOKIE',
    tenancyMode: 'MULTI_ENTITY',
    apiVersioning: 'URL_V1',
    pagination: 'CURSOR',
    errorEnvelope: 'NEXUS_ERROR_V1',
    correlationHeader: 'X-Trace-Token',
    idempotencyHeader: 'Idempotency-Key',
    writeOrdering: 'EVENT_FIRST',
    observability: 'STANDARD',
    readSidePolicy: 'READ_MODEL_DEFAULT',
    status: {
      canonicalBackend: 'NEEDS_REVIEW',
      authTenancy: 'DRAFT',
      apiConventions: 'DRAFT',
      idempotency: 'NEEDS_REVIEW',
      writeOrdering: 'NEEDS_REVIEW',
      observability: 'DRAFT',
      readSide: 'APPROVED',
    },
    notes: {
      canonicalBackend: 'Choose a single canonical backend runtime to avoid contract drift. Keep the other backend as reference only.',
      authTenancy: 'Define org model early (company→plant→warehouse) and how permissions are enforced.',
      apiConventions: 'Versioning + pagination + error envelope must be consistent across modules.',
      idempotency: 'All command-like endpoints must accept Idempotency-Key and behave deterministically.',
      writeOrdering: 'Event-first keeps causal tracing stable and reduces double-write ambiguity.',
      observability: 'Define minimum logs/metrics/traces for go-live (especially audit + correlation).',
      readSide: 'Cross-domain reads default to read-side (read models/query services).',
    },
    updatedAtIso: new Date().toISOString(),
  };
}

function clampText(s: unknown, max = 700): string {
  const t = String(s ?? '');
  return t.length > max ? t.slice(0, max) : t;
}

export const BackendArchitectureDecisionsPanel: React.FC<BackendArchitectureDecisionsPanelProps> = ({ backendMode, backendOnline }) => {
  const [copiedAt, setCopiedAt] = useState<number | null>(null);
  const [state, setState] = useState<BackendArchStateV1>(() => {
    const raw = safeGetStorage(STORAGE_KEY);
    if (!raw) return defaultState(backendMode);
    try {
      const parsed = JSON.parse(raw) as BackendArchStateV1;
      if (parsed?.version !== 1) return defaultState(backendMode);
      return { ...parsed, integrationMode: backendMode };
    } catch {
      return defaultState(backendMode);
    }
  });

  useEffect(() => {
    setState((p) => ({ ...p, integrationMode: backendMode, updatedAtIso: new Date().toISOString() }));
  }, [backendMode]);

  useEffect(() => {
    safeSetStorage(STORAGE_KEY, safeJson(state));
  }, [state]);

  const copyLabel = useMemo(() => {
    if (!copiedAt) return UI_TEXT.COPY;
    if (Date.now() - copiedAt < 1500) return UI_TEXT.COPIED;
    return UI_TEXT.COPY;
  }, [copiedAt]);

  const exported = useMemo(() => {
    return {
      ...state,
      computed: {
        backendReachability: typeof backendOnline === 'boolean' ? (backendOnline ? 'ONLINE' : 'OFFLINE') : 'UNKNOWN',
        generatedAtIso: new Date().toISOString(),
      },
    };
  }, [backendOnline, state]);

  const setDecisionStatus = (key: string, s: DecisionStatus) => {
    setState((p) => ({ ...p, status: { ...p.status, [key]: s }, updatedAtIso: new Date().toISOString() }));
  };

  const applyJavaCanonicalDeferIam = () => {
    setState((p) => ({
      ...p,
      canonicalBackend: 'JAVA_SPRING',
      writeOrdering: 'EVENT_FIRST',
      readSidePolicy: 'READ_MODEL_DEFAULT',
      status: {
        ...p.status,
        canonicalBackend: 'APPROVED',
        readSide: 'APPROVED',
        writeOrdering: 'APPROVED',
        idempotency: 'NEEDS_REVIEW',
        authTenancy: 'DRAFT',
      },
      notes: {
        ...p.notes,
        canonicalBackend: 'Decision: Java (Spring) is the canonical backend. Keep the Nest backend as reference only to avoid contract drift.',
        authTenancy:
          'Deferred for now. We will design the APIs and event store first. When we enable IAM, decide org model (company/plant/warehouse) + RBAC/ABAC enforcement and wire it through all endpoints.',
      },
      updatedAtIso: new Date().toISOString(),
    }));
  };

  return (
    <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-black text-slate-900 uppercase tracking-widest">{UI_TEXT.TITLE}</div>
          <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.SUBTITLE}</div>
        </div>
        <div className="flex items-center gap-2">
          <Badge status={backendMode === 'STATELOG_ONLY' ? 'EVENT_STORE' : backendMode === 'HYBRID' ? 'HYBRID' : 'FULL'} size="sm" />
          {typeof backendOnline === 'boolean' && <Badge status={backendOnline ? 'BACKEND_ONLINE' : 'BACKEND_OFFLINE'} size="sm" />}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <Button
            variant="outline"
            className="w-full h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
            onClick={applyJavaCanonicalDeferIam}
          >
            {UI_TEXT.APPLY_JAVA_CANONICAL}
          </Button>

          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Canonical backend</div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(['JAVA_SPRING', 'NODE_NEST'] as CanonicalBackend[]).map((x) => (
                <button
                  key={x}
                  type="button"
                  onClick={() => setState((p) => ({ ...p, canonicalBackend: x, updatedAtIso: new Date().toISOString() }))}
                  className={`h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                    state.canonicalBackend === x ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {x === 'JAVA_SPRING' ? 'Java (Spring)' : 'Node (Nest)'}
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <div className="text-[10px] font-black text-slate-700 uppercase">{UI_TEXT.STATUS}</div>
              <select
                value={state.status.canonicalBackend || 'DRAFT'}
                onChange={(e) => setDecisionStatus('canonicalBackend', e.target.value as DecisionStatus)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none"
              >
                <option value="DRAFT">DRAFT</option>
                <option value="NEEDS_REVIEW">NEEDS_REVIEW</option>
                <option value="APPROVED">APPROVED</option>
              </select>
            </div>
            <textarea
              value={state.notes.canonicalBackend || ''}
              onChange={(e) => setState((p) => ({ ...p, notes: { ...p.notes, canonicalBackend: clampText(e.target.value) }, updatedAtIso: new Date().toISOString() }))}
              className="mt-3 w-full min-h-[90px] rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 outline-none focus:border-indigo-500"
              aria-label="Canonical backend notes"
            />
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Auth + tenancy</div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <select
                value={state.authMode}
                onChange={(e) => setState((p) => ({ ...p, authMode: e.target.value as AuthMode, updatedAtIso: new Date().toISOString() }))}
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none"
              >
                <option value="SESSION_COOKIE">SESSION_COOKIE</option>
                <option value="JWT_REFRESH">JWT_REFRESH</option>
              </select>
              <select
                value={state.tenancyMode}
                onChange={(e) => setState((p) => ({ ...p, tenancyMode: e.target.value as TenancyMode, updatedAtIso: new Date().toISOString() }))}
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none"
              >
                <option value="SINGLE_TENANT">SINGLE_TENANT</option>
                <option value="MULTI_ENTITY">MULTI_ENTITY</option>
                <option value="MULTI_TENANT">MULTI_TENANT</option>
              </select>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <div className="text-[10px] font-black text-slate-700 uppercase">{UI_TEXT.STATUS}</div>
              <select
                value={state.status.authTenancy || 'DRAFT'}
                onChange={(e) => setDecisionStatus('authTenancy', e.target.value as DecisionStatus)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none"
              >
                <option value="DRAFT">DRAFT</option>
                <option value="NEEDS_REVIEW">NEEDS_REVIEW</option>
                <option value="APPROVED">APPROVED</option>
              </select>
            </div>
            <textarea
              value={state.notes.authTenancy || ''}
              onChange={(e) => setState((p) => ({ ...p, notes: { ...p.notes, authTenancy: clampText(e.target.value) }, updatedAtIso: new Date().toISOString() }))}
              className="mt-3 w-full min-h-[90px] rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 outline-none focus:border-indigo-500"
              aria-label="Auth tenancy notes"
            />
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">API conventions</div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <select
                value={state.apiVersioning}
                onChange={(e) => setState((p) => ({ ...p, apiVersioning: e.target.value as ApiVersioning, updatedAtIso: new Date().toISOString() }))}
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none"
              >
                <option value="URL_V1">URL_V1</option>
                <option value="HEADER">HEADER</option>
                <option value="NONE">NONE</option>
              </select>
              <select
                value={state.pagination}
                onChange={(e) => setState((p) => ({ ...p, pagination: e.target.value as PaginationStyle, updatedAtIso: new Date().toISOString() }))}
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none"
              >
                <option value="CURSOR">CURSOR</option>
                <option value="OFFSET">OFFSET</option>
              </select>
              <select
                value={state.errorEnvelope}
                onChange={(e) => setState((p) => ({ ...p, errorEnvelope: e.target.value as ErrorEnvelope, updatedAtIso: new Date().toISOString() }))}
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none"
              >
                <option value="NEXUS_ERROR_V1">NEXUS_ERROR_V1</option>
                <option value="PROBLEM_JSON">PROBLEM_JSON</option>
                <option value="PLAIN">PLAIN</option>
              </select>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <input
                value={state.correlationHeader}
                onChange={(e) => setState((p) => ({ ...p, correlationHeader: clampText(e.target.value, 80), updatedAtIso: new Date().toISOString() }))}
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                aria-label="Correlation header"
              />
              <input
                value={state.idempotencyHeader}
                onChange={(e) => setState((p) => ({ ...p, idempotencyHeader: clampText(e.target.value, 80), updatedAtIso: new Date().toISOString() }))}
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                aria-label="Idempotency header"
              />
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <div className="text-[10px] font-black text-slate-700 uppercase">{UI_TEXT.STATUS}</div>
              <select
                value={state.status.apiConventions || 'DRAFT'}
                onChange={(e) => setDecisionStatus('apiConventions', e.target.value as DecisionStatus)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none"
              >
                <option value="DRAFT">DRAFT</option>
                <option value="NEEDS_REVIEW">NEEDS_REVIEW</option>
                <option value="APPROVED">APPROVED</option>
              </select>
            </div>
            <textarea
              value={state.notes.apiConventions || ''}
              onChange={(e) => setState((p) => ({ ...p, notes: { ...p.notes, apiConventions: clampText(e.target.value) }, updatedAtIso: new Date().toISOString() }))}
              className="mt-3 w-full min-h-[90px] rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 outline-none focus:border-indigo-500"
              aria-label="API conventions notes"
            />
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Write ordering + observability</div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <select
                value={state.writeOrdering}
                onChange={(e) => setState((p) => ({ ...p, writeOrdering: e.target.value as WriteOrdering, updatedAtIso: new Date().toISOString() }))}
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none"
              >
                <option value="EVENT_FIRST">EVENT_FIRST</option>
                <option value="STATE_FIRST">STATE_FIRST</option>
              </select>
              <select
                value={state.observability}
                onChange={(e) => setState((p) => ({ ...p, observability: e.target.value as ObservabilityLevel, updatedAtIso: new Date().toISOString() }))}
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none"
              >
                <option value="MINIMAL">MINIMAL</option>
                <option value="STANDARD">STANDARD</option>
                <option value="ENTERPRISE">ENTERPRISE</option>
              </select>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-2xl border border-slate-100 bg-white p-4">
                <div className="text-[10px] font-black text-slate-900">Idempotency</div>
                <div className="mt-1 text-[11px] font-bold text-slate-500">Require Idempotency-Key for command endpoints.</div>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <div className="text-[10px] font-black text-slate-700 uppercase">{UI_TEXT.STATUS}</div>
                  <select
                    value={state.status.idempotency || 'DRAFT'}
                    onChange={(e) => setDecisionStatus('idempotency', e.target.value as DecisionStatus)}
                    className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none"
                  >
                    <option value="DRAFT">DRAFT</option>
                    <option value="NEEDS_REVIEW">NEEDS_REVIEW</option>
                    <option value="APPROVED">APPROVED</option>
                  </select>
                </div>
              </div>
              <div className="rounded-2xl border border-slate-100 bg-white p-4">
                <div className="text-[10px] font-black text-slate-900">Read-side</div>
                <div className="mt-1 text-[11px] font-bold text-slate-500">Cross-domain reads default to read models/query services.</div>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <div className="text-[10px] font-black text-slate-700 uppercase">{UI_TEXT.STATUS}</div>
                  <select
                    value={state.status.readSide || 'APPROVED'}
                    onChange={(e) => setDecisionStatus('readSide', e.target.value as DecisionStatus)}
                    className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none"
                  >
                    <option value="DRAFT">DRAFT</option>
                    <option value="NEEDS_REVIEW">NEEDS_REVIEW</option>
                    <option value="APPROVED">APPROVED</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white" onClick={() => downloadJsonFile('backend-architecture-decisions.json', exported)}>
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
    </Card>
  );
};


