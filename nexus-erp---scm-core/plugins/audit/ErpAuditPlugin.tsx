import React, { useMemo, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button, SearchInput } from '../../ui/components/SharedUI';
import { registry } from '../../core/Registry';
import { causalEngine } from '../../core/CausalEngine';
import { useToast } from '../../ui/interaction/toast/ToastContext';
import { listStateLogs } from '../../application/services/StateLogApi';
import { WorkspaceStrategyPanel } from './WorkspaceStrategyPanel';
import { DataModelDddMigrationPanel } from './DataModelDddMigrationPanel';
import { SchemaLensPanel } from './SchemaLensPanel';
import { StateLogContractPanel } from './StateLogContractPanel';
import { DocumentationHubPanel } from './DocumentationHubPanel';
import { BackendBlueprintPanel } from './BackendBlueprintPanel';
import { BackendArchitectureDecisionsPanel } from './BackendArchitectureDecisionsPanel';

const STORAGE_KEYS = {
  scmActiveTab: 'nexus:scm:activeTab',
} as const;

function safeSetStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

type NavigatorProps = {
  onNavigate?: (moduleId: string) => void;
  onOpenGlobalSearch?: () => void;
};

type GapStatus = 'IMPLEMENTED' | 'PARTIAL' | 'MISSING';

type GapItem = {
  id: string;
  area: string;
  title: string;
  status: GapStatus;
  evidence: Array<{ label: string; file: string; note?: string }>;
  nextAction?: { label: string; action: 'NAVIGATE' | 'OPEN_GLOBAL_SEARCH' | 'DISABLE_REMOTE_STATELOG'; target?: string };
};

type RoadmapTier = 'DEMO' | 'SMB' | 'ENTERPRISE';
type BackendIntegrationMode = 'STATELOG_ONLY' | 'HYBRID' | 'FULL';

const UI_TEXT = {
  TITLE: 'ERP Audit',
  SUBTITLE: 'A product-level checklist: what is live, what is partial, and what is missing (based on current code + runtime wiring).',
  SEARCH: 'Search',
  SEARCH_PLACEHOLDER: 'Filter by area / title / file...',
  ROADMAP: 'Roadmap calculator',
  ROADMAP_SUBTITLE: 'Use this to estimate “how long until big ERP” based on team size + foundations.',
  BACKEND: 'Backend readiness',
  BACKEND_SUBTITLE: 'Decide whether to integrate now, and what risks you’ll face.',
  BACKEND_CHECK: 'Check backend connectivity',
  BACKEND_MODE: 'Integration mode',
  BACKEND_MODE_STATELOG: 'StateLog-only (event store first)',
  BACKEND_MODE_HYBRID: 'Hybrid (StateLog + some repos)',
  BACKEND_MODE_FULL: 'Full backend (all repos API)',
  BACKEND_ONLINE: 'Backend reachable via /api/state-logs',
  BACKEND_OFFLINE: 'Backend not reachable (or not implemented)',
  BACKEND_GUIDE: 'Recommendation',
  BACKEND_RISKS: 'Risks to expect',
  TIER: 'Target tier',
  TEAM_SIZE: 'Team size (engineers)',
  PRESETS: 'Presets',
  FOUNDATIONS: 'Foundations',
  ESTIMATE: 'Estimate',
  SAP_LIKE: 'SAP-like snapshot',
  SAP_LIKE_SUBTITLE: 'Enterprise-scale assumptions (configurable, auditable, integration-heavy).',
  LIVE_MODULES: 'Live modules',
  GAPS: 'ERP gaps',
  ACTIONS: 'Actions',
  DISABLE_REMOTE: 'Disable remote StateLog',
  OPEN_GLOBAL_SEARCH: 'Open Global Search',
  OPEN_SCM_GOLIVE: 'Open SCM Go-Live MVP',
  NO_GAPS: 'No gap items matched your filter.',
} as const;

function statusTone(s: GapStatus): 'success' | 'warning' | 'error' | 'info' {
  if (s === 'IMPLEMENTED') return 'success';
  if (s === 'PARTIAL') return 'warning';
  if (s === 'MISSING') return 'error';
  return 'info';
}

function statusBadge(s: GapStatus): string {
  if (s === 'IMPLEMENTED') return 'OK';
  if (s === 'PARTIAL') return 'PARTIAL';
  return 'MISSING';
}

function gapKeyText(g: GapItem): string {
  const ev = g.evidence.map(e => `${e.label} ${e.file} ${e.note || ''}`).join(' ');
  return `${g.area} ${g.title} ${g.status} ${ev}`;
}

function clampInt(n: unknown, min: number, max: number): number {
  const x = Math.floor(Number(n));
  if (!Number.isFinite(x)) return min;
  return Math.max(min, Math.min(max, x));
}

function baseWeeksForTier(tier: RoadmapTier): { min: number; max: number } {
  if (tier === 'DEMO') return { min: 2, max: 4 };
  if (tier === 'SMB') return { min: 6, max: 10 };
  // Enterprise ERPs are integration- and governance-heavy; base is larger even before foundations.
  return { min: 26, max: 52 };
}

function estimateWeeks(params: {
  tier: RoadmapTier;
  teamSize: number;
  foundation: {
    persistence: boolean;
    authRbac: boolean;
    integrations: boolean;
    approvals: boolean;
    exportDocs: boolean;
    multiEntity: boolean;
    workflowEngine: boolean;
    extensionPlatform: boolean;
    accountingClose: boolean;
    observabilityCompliance: boolean;
  };
}): { minWeeks: number; maxWeeks: number; reasons: Array<{ key: string; weeks: number; label: string }> } {
  const teamSize = clampInt(params.teamSize, 1, 30);
  const base = baseWeeksForTier(params.tier);
  const reasons: Array<{ key: string; weeks: number; label: string }> = [];

  // Missing foundations add time; this is intentionally conservative.
  if (!params.foundation.persistence) reasons.push({ key: 'persistence', weeks: 6, label: 'DB persistence (repos + migrations + backups)' });
  if (!params.foundation.authRbac) reasons.push({ key: 'authRbac', weeks: 3, label: 'Auth/RBAC enforcement across actions' });
  if (!params.foundation.integrations) reasons.push({ key: 'integrations', weeks: 6, label: 'Transactional integration (idempotency + retries + reconciliation)' });
  if (!params.foundation.approvals) reasons.push({ key: 'approvals', weeks: 3, label: 'Approval workflows + audit UI' });
  if (!params.foundation.exportDocs) reasons.push({ key: 'exportDocs', weeks: 2, label: 'Document export (PDF/Excel)' });

  // SAP-like / large ERP traits (the things that usually dominate “big ERP” timelines).
  if (!params.foundation.multiEntity) reasons.push({ key: 'multiEntity', weeks: 8, label: 'Multi-entity org model (plants/companies + permissions)' });
  if (!params.foundation.workflowEngine) reasons.push({ key: 'workflowEngine', weeks: 8, label: 'Workflow engine (approvals, escalations, SLAs)' });
  if (!params.foundation.extensionPlatform) reasons.push({ key: 'extensionPlatform', weeks: 10, label: 'Config/extension platform (fields, rules, forms, hooks)' });
  if (!params.foundation.accountingClose) reasons.push({ key: 'accountingClose', weeks: 10, label: 'Accounting close cycle (periods, locks, reconciliations)' });
  if (!params.foundation.observabilityCompliance) reasons.push({ key: 'observabilityCompliance', weeks: 6, label: 'Observability + compliance (audit, retention, security posture)' });

  const extra = reasons.reduce((s, r) => s + r.weeks, 0);
  // Diminishing returns: coordination overhead prevents linear scaling at large headcounts.
  const effectiveTeam = Math.min(teamSize, 20) + Math.sqrt(Math.max(0, teamSize - 20));
  const throughput = Math.max(0.45, Math.min(8.0, effectiveTeam / 3.0)); // ~3 engineers ~= 1x, capped

  const coordinationOverhead = teamSize >= 12 ? 1.15 : 1.0;

  let minWeeks = Math.max(2, Math.ceil(((base.min + extra) * coordinationOverhead) / throughput));
  let maxWeeks = Math.max(minWeeks + 1, Math.ceil(((base.max + extra * 1.25) * coordinationOverhead) / throughput));

  // Enterprise projects have non-negotiable integration/testing/rollout time.
  if (params.tier === 'ENTERPRISE') {
    minWeeks = Math.max(minWeeks, 24);
    maxWeeks = Math.max(maxWeeks, 36);
  }

  return { minWeeks, maxWeeks, reasons };
}

function buildGapCatalog(): GapItem[] {
  // These are "product gaps" backed by factual code signals (files / runtime wiring).
  return [
    {
      id: 'persistence-core',
      area: 'Foundation',
      title: 'Operational persistence (DB-backed repos) for business data',
      status: 'MISSING',
      evidence: [
        { label: 'In-memory repos', file: 'ERPDEMO/nexus-erp---scm-core/infrastructure/*Repo.ts', note: 'Repos are Map-backed; restart resets data.' },
        { label: 'StateLog remote is best-effort', file: 'ERPDEMO/nexus-erp---scm-core/application/services/StateLogApi.ts' },
      ],
      nextAction: { label: 'Open Engineering Map', action: 'NAVIGATE', target: 'engineering_map' },
    },
    {
      id: 'rbac',
      area: 'Foundation',
      title: 'Role-based access control enforced in UI actions',
      status: 'PARTIAL',
      evidence: [
        { label: 'Permission check exists', file: 'ERPDEMO/nexus-erp---scm-core/application/IamService.ts', note: 'assertPermission() exists; needs wiring in more actions.' },
        { label: 'Users are seeded locally', file: 'ERPDEMO/nexus-erp---scm-core/infrastructure/IamRepo.ts' },
      ],
      nextAction: { label: 'Open Personnel', action: 'NAVIGATE', target: 'personnel' },
    },
    {
      id: 'approvals',
      area: 'Governance',
      title: 'Approval workflows (PO approve, finance posting, schedule commit) with audit trail UI',
      status: 'PARTIAL',
      evidence: [
        { label: 'Causal intents + resolve', file: 'ERPDEMO/nexus-erp---scm-core/core/CausalEngine.ts', note: 'resolveIntent() exists.' },
        { label: 'Governance threshold policy', file: 'ERPDEMO/nexus-erp---scm-core/application/governance/ThresholdPolicy.ts' },
      ],
      nextAction: { label: 'Open Trace Center', action: 'NAVIGATE', target: 'trace_center' },
    },
    {
      id: 'documents-print',
      area: 'Execution',
      title: 'Printable documents (PO / MO / invoices) + export (PDF/Excel)',
      status: 'MISSING',
      evidence: [
        { label: 'No print/export service detected', file: 'ERPDEMO/nexus-erp---scm-core', note: 'No dedicated PDF/CSV export pipeline in frontend.' },
      ],
    },
    {
      id: 'integration-transactions',
      area: 'Integration',
      title: 'Transactional integration (idempotency, retries, reconciliation) for ERP↔WMS↔MES',
      status: 'PARTIAL',
      evidence: [
        { label: 'Integration Hub UI exists', file: 'ERPDEMO/nexus-erp---scm-core/plugins/integration/IntegrationHubPlugin.tsx' },
        { label: 'Idempotency key exists on StateLog', file: 'ERPDEMO/nexus-erp---scm-core/types.ts', note: 'Field exists; needs end-to-end enforcement.' },
      ],
      nextAction: { label: 'Open Integration Hub', action: 'NAVIGATE', target: 'integration_hub' },
    },
    {
      id: 'inventory-transactions',
      area: 'Inventory',
      title: 'Real stock transactions (GRN/GI/transfer/adjust) tied to documents',
      status: 'PARTIAL',
      evidence: [
        { label: 'Inventory movements model exists', file: 'ERPDEMO/nexus-erp---scm-core/infrastructure/InventoryRepo.ts', note: 'Has movements; needs more document-driven flows.' },
      ],
      nextAction: { label: 'Open Inventory', action: 'NAVIGATE', target: 'inventory' },
    },
    {
      id: 'planning-mrp',
      area: 'Planning',
      title: 'MRP that generates requisitions/POs with constraints (lead time, MOQ, supplier grade)',
      status: 'PARTIAL',
      evidence: [
        { label: 'Planning module exists', file: 'ERPDEMO/nexus-erp---scm-core/plugins/planning/PlanningPlugin.tsx' },
        { label: 'Procurement requirements exist', file: 'ERPDEMO/nexus-erp---scm-core/infrastructure/ProcurementRepo.ts', note: 'pendingRequirements exists; needs full MRP loop.' },
      ],
      nextAction: { label: 'Open Planning', action: 'NAVIGATE', target: 'planning' },
    },
    {
      id: 'reporting',
      area: 'Reporting',
      title: 'Operational reporting (KPIs, drilldowns, saved views)',
      status: 'PARTIAL',
      evidence: [
        { label: 'Dashboard exists', file: 'ERPDEMO/nexus-erp---scm-core/plugins/dashboard/DashboardPlugin.tsx' },
        { label: 'Global search exists', file: 'ERPDEMO/nexus-erp---scm-core/ui/search/GlobalSearchPalette.tsx' },
      ],
      nextAction: { label: UI_TEXT.OPEN_GLOBAL_SEARCH, action: 'OPEN_GLOBAL_SEARCH' },
    },
  ];
}

const ErpAuditView: React.FC<NavigatorProps> = ({ onNavigate, onOpenGlobalSearch }) => {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [tier, setTier] = useState<RoadmapTier>('SMB');
  const [teamSizeRaw, setTeamSizeRaw] = useState<string>('3');
  const [foundation, setFoundation] = useState({
    persistence: false,
    authRbac: false,
    integrations: false,
    approvals: false,
    exportDocs: false,
    multiEntity: false,
    workflowEngine: false,
    extensionPlatform: false,
    accountingClose: false,
    observabilityCompliance: false,
  });
  const [backendMode, setBackendMode] = useState<BackendIntegrationMode>('STATELOG_ONLY');
  const [backendChecking, setBackendChecking] = useState(false);
  const [backendStatus, setBackendStatus] = useState<{ ok: boolean; note: string } | null>(null);
  const [show, setShow] = useState<{ implemented: boolean; partial: boolean; missing: boolean }>({
    implemented: false,
    partial: true,
    missing: true,
  });

  const liveModules = useMemo(() => {
    return registry.getAll().map(p => ({ id: p.id, name: p.name, version: p.version }));
  }, []);

  const gaps = useMemo(() => buildGapCatalog(), []);

  const filtered = useMemo(() => {
    const q = String(query || '').trim().toLowerCase();
    const allow = (s: GapStatus) => {
      if (s === 'IMPLEMENTED') return show.implemented;
      if (s === 'PARTIAL') return show.partial;
      return show.missing;
    };
    return gaps.filter(g => {
      if (!allow(g.status)) return false;
      if (!q) return true;
      return gapKeyText(g).toLowerCase().includes(q);
    });
  }, [gaps, query, show]);

  const roadmap = useMemo(() => {
    const teamSize = clampInt(teamSizeRaw, 1, 500);
    return estimateWeeks({ tier, teamSize, foundation });
  }, [tier, teamSizeRaw, foundation]);

  const sapLike = useMemo(() => {
    const sapFoundation = {
      persistence: false,
      authRbac: false,
      integrations: false,
      approvals: false,
      exportDocs: false,
      multiEntity: false,
      workflowEngine: false,
      extensionPlatform: false,
      accountingClose: false,
      observabilityCompliance: false,
    };
    const cases = [5, 50, 500].map((n) => {
      const est = estimateWeeks({ tier: 'ENTERPRISE', teamSize: n, foundation: sapFoundation });
      return { team: n, ...est };
    });
    return cases;
  }, []);

  const toMonths = (weeks: number) => Math.max(1, Math.round((weeks / 4.3) * 10) / 10);

  const backendRecommendation = useMemo(() => {
    // This is intentionally opinionated but grounded in current architecture:
    // StateLog is already best-effort remote, and many modules rely on causal history.
    if (backendMode === 'STATELOG_ONLY') {
      return 'Start by making StateLog durable (DB + indexing + retention). Keep business repos in-memory for now; you’ll de-risk schema/versioning first.';
    }
    if (backendMode === 'HYBRID') {
      return 'Good next step: make StateLog durable + migrate 1-2 repos that unblock “go-live” (Sales/Procurement/Inventory). Avoid a big-bang rewrite.';
    }
    return 'Only do full backend if you already have a stable domain model + migrations + auth/tenancy strategy. Otherwise you will churn on contracts.';
  }, [backendMode]);

  const backendRisks = useMemo(() => {
    const base = [
      { id: 'contracts', title: 'Contract drift', note: 'Frontend models are rich; backend DTOs can diverge unless you freeze schemas and version them.' },
      { id: 'idempotency', title: 'Idempotency & double-write', note: 'Many actions publish StateLogs + mutate repos. If backend writes are added naïvely, you’ll get duplicate events or mismatched states.' },
      { id: 'consistency', title: 'Eventual consistency UX', note: 'If you move to async event processing, the UI needs clear “pending/confirmed” states everywhere (not just Finance).' },
      { id: 'auth', title: 'Auth/RBAC enforcement', note: 'Right now permissions exist in code, but backend must become the source of truth for authorization.' },
      { id: 'migration', title: 'Migrations & backfills', note: 'In-memory repos hide data evolution. With DB, every domain change needs migrations + backfills and rollback story.' },
    ];
    if (backendMode === 'FULL') {
      return [
        ...base,
        { id: 'tenancy', title: 'Multi-tenant isolation', note: 'A 50/500-person org usually needs plant/company separation. Add it early or you’ll rewrite tables.' },
        { id: 'observability', title: 'Observability & audit', note: 'You’ll need trace correlation, structured logs, and audit retention policies for compliance.' },
      ];
    }
    return base;
  }, [backendMode]);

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
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.SEARCH}</div>
            <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder={UI_TEXT.SEARCH_PLACEHOLDER} />
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4 space-y-3">
            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.BACKEND}</div>
              <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.BACKEND_SUBTITLE}</div>
            </div>

            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.BACKEND_MODE}</div>
              <select
                value={backendMode}
                onChange={(e) => setBackendMode(e.target.value as BackendIntegrationMode)}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
              >
                <option value="STATELOG_ONLY">{UI_TEXT.BACKEND_MODE_STATELOG}</option>
                <option value="HYBRID">{UI_TEXT.BACKEND_MODE_HYBRID}</option>
                <option value="FULL">{UI_TEXT.BACKEND_MODE_FULL}</option>
              </select>
            </div>

            <Button
              variant="outline"
              className="w-full h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
              disabled={backendChecking}
              onClick={async () => {
                setBackendChecking(true);
                try {
                  const res = await listStateLogs({ limit: 1 });
                  const ok = Array.isArray(res);
                  const note = ok ? `${UI_TEXT.BACKEND_ONLINE} • rows=${res.length}` : UI_TEXT.BACKEND_OFFLINE;
                  setBackendStatus({ ok, note });
                  toast.push({ title: ok ? 'Backend reachable' : 'Backend unreachable', message: note, tone: ok ? 'success' : 'warning' });
                } catch (e: any) {
                  const msg = e?.message || String(e);
                  setBackendStatus({ ok: false, note: `${UI_TEXT.BACKEND_OFFLINE} • ${msg}` });
                  toast.push({ title: 'Backend check failed', message: msg, tone: 'warning', ttlMs: 9000 });
                } finally {
                  setBackendChecking(false);
                }
              }}
            >
              {backendChecking ? 'Checking...' : UI_TEXT.BACKEND_CHECK}
            </Button>

            {backendStatus && (
              <div className={`rounded-2xl border p-4 ${backendStatus.ok ? 'border-emerald-200 bg-white' : 'border-rose-200 bg-white'}`}>
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Status</div>
                <div className={`mt-1 text-[11px] font-mono break-words ${backendStatus.ok ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {backendStatus.note}
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-slate-100 bg-white p-4">
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.BACKEND_GUIDE}</div>
              <div className="mt-2 text-[11px] font-bold text-slate-600">{backendRecommendation}</div>
            </div>

            <div className="rounded-2xl border border-slate-100 bg-white p-4">
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.BACKEND_RISKS}</div>
              <div className="mt-3 space-y-2">
                {backendRisks.slice(0, 6).map((r) => (
                  <div key={r.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-3">
                    <div className="text-[10px] font-black text-slate-900">{r.title}</div>
                    <div className="mt-1 text-[11px] font-bold text-slate-500">{r.note}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4 space-y-3">
            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.ROADMAP}</div>
              <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.ROADMAP_SUBTITLE}</div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-1">
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.TIER}</div>
                <select
                  value={tier}
                  onChange={(e) => setTier(e.target.value as RoadmapTier)}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                >
                  <option value="DEMO">DEMO</option>
                  <option value="SMB">SMB</option>
                  <option value="ENTERPRISE">ENTERPRISE</option>
                </select>
              </div>
              <div className="col-span-1">
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.TEAM_SIZE}</div>
                <input
                  value={teamSizeRaw}
                  onChange={(e) => setTeamSizeRaw(e.target.value)}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                  inputMode="numeric"
                />
              </div>
            </div>

            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.PRESETS}</div>
              <div className="grid grid-cols-3 gap-2">
                {[5, 50, 500].map((n) => (
                  <button
                    key={`preset-${n}`}
                    onClick={() => setTeamSizeRaw(String(n))}
                    className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border bg-white text-slate-700 border-slate-200 hover:border-slate-900 hover:text-slate-900 transition-colors"
                    type="button"
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.FOUNDATIONS}</div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { key: 'persistence', label: 'DB persistence', nav: 'engineering_map' },
                  { key: 'authRbac', label: 'Auth/RBAC', nav: 'personnel' },
                  { key: 'integrations', label: 'Integrations', nav: 'integration_hub' },
                  { key: 'approvals', label: 'Approvals', nav: 'trace_center' },
                  { key: 'exportDocs', label: 'PDF/Excel export', nav: 'erp_audit' },
                  { key: 'multiEntity', label: 'Multi-entity', nav: 'engineering_map' },
                  { key: 'workflowEngine', label: 'Workflow engine', nav: 'engineering_map' },
                  { key: 'extensionPlatform', label: 'Config platform', nav: 'engineering_map' },
                  { key: 'accountingClose', label: 'Accounting close', nav: 'finance' },
                  { key: 'observabilityCompliance', label: 'Compliance', nav: 'engineering_map' },
                ].map((f) => {
                  const checked = Boolean((foundation as any)[f.key]);
                  return (
                    <button
                      key={f.key}
                      onClick={() => setFoundation((prev) => ({ ...prev, [f.key]: !Boolean((prev as any)[f.key]) }))}
                      className={`h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                        checked ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                      }`}
                      title="Toggle"
                      type="button"
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {roadmap.reasons.slice(0, 3).map((r) => (
                  <span key={r.key} className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-[10px] font-black text-slate-600">
                    +{r.weeks}w {r.key}
                  </span>
                ))}
                {roadmap.reasons.length > 3 && (
                  <span className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-[10px] font-black text-slate-600">
                    +{roadmap.reasons.length - 3} more
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-100 bg-white p-4">
              <div className="flex items-center justify-between">
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.ESTIMATE}</div>
                <Badge status="PLANNING" size="sm" />
              </div>
              <div className="mt-2 text-3xl font-black text-slate-900 tracking-tighter">
                {roadmap.minWeeks}–{roadmap.maxWeeks}w
              </div>
              <div className="mt-1 text-[11px] font-bold text-slate-500">
                ≈ {toMonths(roadmap.minWeeks)}–{toMonths(roadmap.maxWeeks)} months
              </div>
              <div className="mt-2 text-[11px] font-bold text-slate-500">
                This range is driven by missing foundations and team throughput.
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
                  onClick={() => onNavigate?.('engineering_map')}
                >
                  Open Engineering Map
                </Button>
                <Button
                  variant="outline"
                  className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
                  onClick={() => {
                    safeSetStorage(STORAGE_KEYS.scmActiveTab, 'GOLIVE');
                    onNavigate?.('scm');
                  }}
                >
                  {UI_TEXT.OPEN_SCM_GOLIVE}
                </Button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-100 bg-white p-4">
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.SAP_LIKE}</div>
              <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.SAP_LIKE_SUBTITLE}</div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {sapLike.map((c) => (
                  <div key={`sap-${c.team}`} className="rounded-2xl border border-slate-100 bg-slate-50 p-3">
                    <div className="text-[10px] font-black text-slate-700 uppercase">{c.team} people</div>
                    <div className="mt-1 text-xl font-black text-slate-900">{c.minWeeks}–{c.maxWeeks}w</div>
                    <div className="mt-1 text-[10px] font-mono text-slate-500">≈ {toMonths(c.minWeeks)}–{toMonths(c.maxWeeks)} mo</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={() => setShow(s => ({ ...s, missing: !s.missing }))}
              className={`h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                show.missing ? 'bg-rose-600 text-white border-rose-700' : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              Missing
            </button>
            <button
              onClick={() => setShow(s => ({ ...s, partial: !s.partial }))}
              className={`h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                show.partial ? 'bg-amber-500 text-white border-amber-600' : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              Partial
            </button>
            <button
              onClick={() => setShow(s => ({ ...s, implemented: !s.implemented }))}
              className={`h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                show.implemented ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              OK
            </button>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4 space-y-2">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.ACTIONS}</div>
            <Button
              variant="outline"
              className="w-full h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
              onClick={() => {
                causalEngine.setRemoteEnabled(false);
                toast.push({ title: 'Remote StateLog disabled', message: 'UI will keep working without backend.', tone: 'info' });
              }}
            >
              {UI_TEXT.DISABLE_REMOTE}
            </Button>
            <Button
              variant="outline"
              className="w-full h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
              onClick={() => onOpenGlobalSearch?.()}
            >
              {UI_TEXT.OPEN_GLOBAL_SEARCH}
            </Button>
          </div>
        </Card>

        <div className="col-span-12 lg:col-span-8 space-y-6">
          <DocumentationHubPanel />
          <WorkspaceStrategyPanel />
          <DataModelDddMigrationPanel />
          <StateLogContractPanel />
          <BackendArchitectureDecisionsPanel backendMode={backendMode} backendOnline={backendStatus?.ok} />
          <BackendBlueprintPanel mode={backendMode} backendOnline={backendStatus?.ok} liveModules={registry.getAll()} />
          <SchemaLensPanel />

          <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs font-black text-slate-900 uppercase tracking-widest">{UI_TEXT.LIVE_MODULES}</div>
              <div className="text-[10px] font-mono text-slate-400">{liveModules.length} modules</div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {liveModules.map(m => (
                <button
                  key={m.id}
                  onClick={() => onNavigate?.(m.id)}
                  className="px-3 py-2 rounded-2xl bg-slate-100 text-slate-700 text-[10px] font-black hover:bg-slate-200 transition-colors"
                  title={`${m.name} • ${m.version}`}
                >
                  {m.id}
                </button>
              ))}
            </div>
          </Card>

          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <div className="text-xs font-black text-slate-900 uppercase tracking-widest">{UI_TEXT.GAPS}</div>
              <div className="text-[10px] font-mono text-slate-400">{filtered.length} items</div>
            </div>

            {filtered.length === 0 ? (
              <Card className="p-16 rounded-[3rem] bg-white border border-slate-100 shadow-sm text-center">
                <div className="text-sm font-black text-slate-400">{UI_TEXT.NO_GAPS}</div>
              </Card>
            ) : (
              filtered.map(g => (
                <Card key={g.id} className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm hover:shadow-lg transition-all">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge status={statusBadge(g.status)} size="sm" />
                        <div className="text-xs font-black text-slate-900 truncate">{g.title}</div>
                      </div>
                      <div className="mt-1 text-[10px] font-mono text-slate-400 truncate">{g.area} • {g.id}</div>
                    </div>
                    {g.nextAction && (
                      <Button
                        variant="outline"
                        className="h-9 px-4 rounded-xl text-[10px] font-black uppercase bg-white"
                        onClick={() => {
                          if (g.nextAction?.action === 'OPEN_GLOBAL_SEARCH') {
                            onOpenGlobalSearch?.();
                            return;
                          }
                          if (g.nextAction?.action === 'DISABLE_REMOTE_STATELOG') {
                            causalEngine.setRemoteEnabled(false);
                            toast.push({ title: 'Remote StateLog disabled', tone: 'info' });
                            return;
                          }
                          if (g.nextAction?.action === 'NAVIGATE' && g.nextAction.target) {
                            onNavigate?.(g.nextAction.target);
                          }
                        }}
                      >
                        {g.nextAction.label}
                      </Button>
                    )}
                  </div>

                  <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {g.evidence.map((e) => (
                      <div key={`${g.id}:${e.file}:${e.label}`} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{e.label}</div>
                        <div className="mt-1 text-[11px] font-mono text-slate-700 break-words">{e.file}</div>
                        {e.note && <div className="mt-2 text-[11px] font-bold text-slate-500">{e.note}</div>}
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    <span className="text-[10px] font-black text-slate-400 uppercase">Status</span>
                    <span className={`text-[10px] font-black uppercase ${statusTone(g.status) === 'error' ? 'text-rose-600' : statusTone(g.status) === 'warning' ? 'text-amber-600' : 'text-emerald-600'}`}>
                      {g.status}
                    </span>
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const erpAuditPlugin: PluginDefinition = {
  id: 'erp_audit',
  name: 'ERP Audit',
  version: '1.0.0',
  icon: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 4H7a2 2 0 01-2-2V6a2 2 0 012-2h7l5 5v11a2 2 0 01-2 2z" />
    </svg>
  ),
  component: ErpAuditView,
};


