import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card, SearchInput } from '../../ui/components/SharedUI';
import { registry } from '../../core/Registry';

type DocLink = {
  id: string;
  title: string;
  note: string;
  path: string;
};

type NextStepCategory = 'GO_LIVE' | 'DATA_MODEL' | 'EXECUTION' | 'FINANCE' | 'WMS' | 'GOVERNANCE' | 'BACKEND';

type NextStepItem = {
  id: string;
  category: NextStepCategory;
  title: string;
  why: string;
  refs: Array<{ label: string; path: string }>;
};

type ChecklistCategory =
  | 'FINANCE_INTEGRATION'
  | 'READ_SIDE'
  | 'MODAL_SYSTEM'
  | 'GOVERNANCE'
  | 'WMS_MES'
  | 'BACKEND'
  | 'GO_LIVE';

type ChecklistItem = {
  id: string;
  category: ChecklistCategory;
  title: string;
  why: string;
  refs: Array<{ label: string; path: string }>;
};

type SectionStatus = 'DRAFT' | 'NEEDS_REVIEW' | 'APPROVED';

type DevGuideSection = {
  id: string;
  title: string;
  status: SectionStatus;
  /**
   * Intentionally short and scannable. Prefer bullets over paragraphs.
   */
  content: string;
  refs: Array<{ label: string; path: string }>;
  updatedAtIso: string;
};

type CompletionRecord = {
  done: boolean;
  doneAtIso?: string;
};

type GanttTrackId = 'BIZ_FINANCE' | 'FIN_FINANCE';

type GanttTask = {
  id: string;
  trackId: GanttTrackId;
  title: string;
  note: string;
  startIso: string; // YYYY-MM-DD
  endIso: string; // YYYY-MM-DD
  refs: Array<{ label: string; path: string }>;
  dependsOn: string[];
};

type DocsHubGanttV1 = {
  version: 1;
  tasksById: Record<string, GanttTask>;
  tracks: Record<GanttTrackId, { id: GanttTrackId; title: string; subtitle: string; taskIds: string[] }>;
};

type DocsHubStateV4 = {
  version: 4;
  completionById: Record<string, CompletionRecord>;
  gantt: DocsHubGanttV1;
  devGuide: {
    title: string;
    sections: DevGuideSection[];
  };
  updatedAtIso: string;
};

const STORAGE_KEY = 'nexus:erp_audit:docs_hub:v1';

const UI_TEXT = {
  TITLE: 'Docs Hub',
  SUBTITLE: 'Turn the existing repo docs into an actionable checklist. Track progress locally and export a JSON snapshot for the team.',
  FILTER: 'Filter',
  FILTER_PLACEHOLDER: 'Filter docs and next steps...',
  DOCS: 'Repo docs (sources of truth)',
  NEXT: 'Next steps (derived from DEVELOPMENT_PLAN + go-live concerns)',
  FEATURE_INVENTORY: 'Feature inventory (auto)',
  FEATURE_INVENTORY_SUB: 'Auto-derived from the live plugin registry (what the app exposes today). Use this to remember the surface area.',
  CHECKLIST: 'Dev checklist (team progress)',
  CHECKLIST_SUB: 'Track completion across 40–50+ items. Update this whenever a feature is shipped or changed.',
  INTEGRATION_ETA: 'Integration ETA (burndown)',
  INTEGRATION_ETA_SUB: 'Estimates completion from checklist velocity. Mark items Done to improve accuracy.',
  ETA_SCOPE: 'Scope',
  ETA_SCOPE_ALL: 'All checklist items',
  ETA_SCOPE_FIN: 'Finance integration only',
  ETA_CAPACITY: 'Capacity (items/week)',
  ETA_CAPACITY_HELP: 'Optional override. If empty, we auto-estimate from the last completed items.',
  GANTT_BIZ_FIN_TITLE: 'Business ↔ Finance (Biz-Finance) Gantt',
  GANTT_BIZ_FIN_SUB: 'Margin, commission, risk and cost logic aligned with business events and ledger evidence.',
  GANTT_FIN_FIN_TITLE: 'Finance ↔ Finance (Fin-Finance) Gantt',
  GANTT_FIN_FIN_SUB: 'China tax + finance approvals and close governance aligned with the same posting rules and evidence.',
  GANTT_ADD_TASK: 'Add task',
  GANTT_TASKS: 'Tasks',
  GANTT_DATE_START: 'Start',
  GANTT_DATE_END: 'End',
  GANTT_DONE: 'Done',
  DEV_GUIDE: 'Developer Guide Draft',
  DEV_GUIDE_SUBTITLE: 'Edit sections, mark them as Needs Review, and export a review packet for approval.',
  REVIEW_PACKET: 'Review packet',
  MARK_REVIEW: 'Needs review',
  APPROVE: 'Approve',
  APPLY_READ_SIDE: 'Apply read-side policy',
  EXPORT: 'Export JSON',
  EXPORT_REVIEW: 'Export review packet',
  COPY: 'Copy JSON',
  COPIED: 'Copied',
  COPY_PATH: 'Copy path',
  COPIED_PATH: 'Copied',
  RESET: 'Reset checks',
  RESET_GUIDE: 'Reset guide',
} as const;

type EtaScope = 'ALL' | 'FINANCE';

function clampNumber(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function parseIsoDateToMs(iso: string): number {
  const t = new Date(String(iso || '').trim()).getTime();
  return Number.isFinite(t) ? t : NaN;
}

function addDaysIso(iso: string, days: number): string {
  const t = parseIsoDateToMs(iso);
  const base = Number.isFinite(t) ? t : Date.now();
  return toIsoDate(new Date(base + Math.floor(days) * 86400000));
}

function clampIsoDate(iso: string): string {
  const t = parseIsoDateToMs(iso);
  if (!Number.isFinite(t)) return toIsoDate(new Date());
  return toIsoDate(new Date(t));
}

function stableTaskId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

function checklistCategoryLabel(c: ChecklistCategory): string {
  if (c === 'FINANCE_INTEGRATION') return 'FINANCE';
  if (c === 'READ_SIDE') return 'READ_SIDE';
  if (c === 'MODAL_SYSTEM') return 'UI_SYSTEM';
  if (c === 'GOVERNANCE') return 'GOVERNANCE';
  if (c === 'WMS_MES') return 'WMS/MES';
  if (c === 'BACKEND') return 'BACKEND';
  return 'GO_LIVE';
}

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

async function safeCopy(text: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function categoryLabel(c: NextStepCategory): string {
  if (c === 'GO_LIVE') return 'Go-live';
  if (c === 'DATA_MODEL') return 'Data model';
  if (c === 'EXECUTION') return 'Execution';
  if (c === 'FINANCE') return 'Finance';
  if (c === 'WMS') return 'WMS';
  if (c === 'GOVERNANCE') return 'Governance';
  return 'Backend';
}

function categoryBadge(c: NextStepCategory): 'PLANNING' | 'OK' | 'PARTIAL' | 'MISSING' {
  if (c === 'GO_LIVE') return 'PLANNING';
  if (c === 'DATA_MODEL') return 'PLANNING';
  if (c === 'EXECUTION') return 'PARTIAL';
  if (c === 'FINANCE') return 'PARTIAL';
  if (c === 'WMS') return 'PARTIAL';
  if (c === 'GOVERNANCE') return 'PARTIAL';
  return 'PLANNING';
}

function defaultDevGuide(): DocsHubStateV4['devGuide'] {
  const now = new Date().toISOString();
  return {
    title: 'Nexus ERP Developer Guide (Draft)',
    sections: [
      {
        id: 'guide_overview',
        title: '1) Overview',
        status: 'NEEDS_REVIEW',
        content: [
          '- This repo is a plugin-based ERP demo with a causal engine + StateLog as the cross-domain spine.',
          '- We optimize for runnable flows first (Go-Live MVP), then deepen correctness and governance.',
          '- Strategy: event-first, finance-integrated, explainable decisions (surprise/gating).',
        ].join('\n'),
        refs: [
          { label: 'Architecture manifesto', path: 'ERPDEMO/ARCHITECTURE.md' },
          { label: 'Business logic overview', path: 'ERPDEMO/nexus-erp---scm-core/BUSINESS_LOGIC_OVERVIEW.md' },
        ],
        updatedAtIso: now,
      },
      {
        id: 'guide_quad_model',
        title: '2) Data model convention (Quad-Model M/B/S/E)',
        status: 'NEEDS_REVIEW',
        content: [
          '- Master: identity + lifecycle status (+ financial totals when needed).',
          '- Business: rules/strategy and “planned baseline” (feeds surprise).',
          '- State: immutable journal of deltas + reasons (+ financial snapshots for audit).',
          '- Extension: context/policy snapshots + surprise signals + human feedback.',
          '- Rule: do not hardcode decisions in UI; decisions must be visible/auditable.',
        ].join('\n'),
        refs: [
          { label: 'Architecture manifesto', path: 'ERPDEMO/ARCHITECTURE.md' },
          { label: 'Dev manifesto', path: 'ERPDEMO/nexus-erp---scm-core/DEV_MANIFESTO.md' },
        ],
        updatedAtIso: now,
      },
      {
        id: 'guide_domains_layers',
        title: '3) DDD layering and cross-domain calls',
        status: 'NEEDS_REVIEW',
        content: [
          '- Domain Services: pure computation inside a bounded context (no cross-domain repo reads).',
          '- Application Coordinators: the only place allowed to orchestrate cross-domain flows.',
          '- Cross-domain reads (default): use read-side (read models / query services). Avoid cross-domain Repository reads.',
          '- Cross-domain writes: event-first. Keep idempotency keys stable.',
        ].join('\n'),
        refs: [
          { label: 'Architecture manifesto', path: 'ERPDEMO/ARCHITECTURE.md' },
          { label: 'StateLog contract', path: 'ERPDEMO/nexus-erp---scm-core/plugins/audit/StateLogContractPanel.tsx' },
        ],
        updatedAtIso: now,
      },
      {
        id: 'guide_execution_closures',
        title: '4) Execution closures (P2P + Production/WIP) — current behavior',
        status: 'NEEDS_REVIEW',
        content: [
          '- P2P: GR → InvoiceReceived → 3-way match → ProcurementPaymentReleased.',
          '- Production/WIP: MaterialsIssuedToMo → ProcessCompleted → Putaway (PhysicalStockAdjusted) → WIP close.',
          '- Goal: preserve traceToken to drill down from business action → events → finance postings.',
          '- Backend MVP (read-side): expose /api/read/p2p/summary?poId= and /api/read/wip/summary?moId= projected from StateLog.',
        ].join('\n'),
        refs: [{ label: 'Development plan', path: 'ERPDEMO/nexus-erp---scm-core/DEVELOPMENT_PLAN.md' }],
        updatedAtIso: now,
      },
      {
        id: 'guide_governance_surprise',
        title: '5) Governance: surprise-driven review (don’t block flow)',
        status: 'NEEDS_REVIEW',
        content: [
          '- Approval exists to explain and mitigate anomalies, not as a default workflow.',
          '- surpriseValue >= 0.6 should trigger recording + notification by default.',
          '- “Progressive governance”: small work orders auto/async confirm; large/high-risk require approval.',
          '- Risk is weighted (payment term + supplier tier + amount) and tunable.',
        ].join('\n'),
        refs: [
          { label: 'Gated attention', path: 'ERPDEMO/nexus-erp---scm-core/GATED_ATTENTION_IMPLEMENTATION.md' },
          { label: 'StateLog contract', path: 'ERPDEMO/nexus-erp---scm-core/plugins/audit/StateLogContractPanel.tsx' },
        ],
        updatedAtIso: now,
      },
      {
        id: 'guide_local_dev',
        title: '6) Local development (how to run)',
        status: 'DRAFT',
        content: [
          '- Frontend (scm-core): run Vite on port 5173.',
          '- Backend options: Nest backend or Java backend for StateLog.',
          '- Use /health and /api/state-logs for quick connectivity checks.',
        ].join('\n'),
        refs: [{ label: 'Start services', path: 'ERPDEMO/START_SERVICES.md' }],
        updatedAtIso: now,
      },
    ],
  };
}

function defaultState(): DocsHubStateV4 {
  return { version: 4, completionById: {}, gantt: defaultGantt(), devGuide: defaultDevGuide(), updatedAtIso: new Date().toISOString() };
}

function defaultGantt(): DocsHubGanttV1 {
  const today = toIsoDate(new Date());
  const w1 = addDaysIso(today, 7);
  const w2 = addDaysIso(today, 14);
  const w3 = addDaysIso(today, 21);
  const w4 = addDaysIso(today, 28);
  const w6 = addDaysIso(today, 42);

  const tasks: GanttTask[] = [
    // --- Biz-Finance ---
    {
      id: 'ck_fin_close_service',
      trackId: 'BIZ_FINANCE',
      title: 'Close primitives anchored on business docs (O2C + P2P)',
      note: 'Business-finance needs deterministic close so margin and risk can be computed from the same evidence chain.',
      startIso: today,
      endIso: w1,
      refs: [{ label: 'FinanceCloseService', path: 'ERPDEMO/nexus-erp---scm-core/application/FinanceCloseService.ts' }],
      dependsOn: [],
    },
    {
      id: 'gantt_biz_margin_model',
      trackId: 'BIZ_FINANCE',
      title: 'Profitability model: gross margin from revenue + WMS COGS',
      note: 'Define margin口径 and compute per SO: revenue postings vs WMS outbound cost and COGS postings.',
      startIso: w1,
      endIso: w2,
      refs: [
        { label: 'O2C projection', path: 'ERPDEMO/nexus-erp---scm-core/application/projections/o2cProjection.ts' },
        { label: 'FinancePlugin O2C', path: 'ERPDEMO/nexus-erp---scm-core/plugins/finance/FinancePlugin.tsx' },
      ],
      dependsOn: ['ck_fin_close_service'],
    },
    {
      id: 'gantt_biz_commission',
      trackId: 'BIZ_FINANCE',
      title: 'Commission model: payout from paid cash receipt + policy',
      note: 'Define commission口径: only when cash receipt is posted/cleared; attach policy version to traceToken.',
      startIso: w2,
      endIso: w3,
      refs: [{ label: 'FinanceService posting', path: 'ERPDEMO/nexus-erp---scm-core/application/FinanceService.ts' }],
      dependsOn: ['gantt_biz_margin_model'],
    },
    {
      id: 'gantt_biz_risk_model',
      trackId: 'BIZ_FINANCE',
      title: 'Risk model: credit exposure + surprise + governance tickets',
      note: 'Align risk口径 across Sales credit gate and Finance governance tickets (same trigger ids).',
      startIso: w2,
      endIso: w4,
      refs: [
        { label: 'SalesService credit gate', path: 'ERPDEMO/nexus-erp---scm-core/application/SalesService.ts' },
        { label: 'FinanceService tickets', path: 'ERPDEMO/nexus-erp---scm-core/application/FinanceService.ts' },
      ],
      dependsOn: ['ck_fin_close_service'],
    },
    {
      id: 'gantt_biz_cost_inclusion',
      trackId: 'BIZ_FINANCE',
      title: 'Cost inclusion: WIP + overhead + purchasing into a unified cost truth',
      note: 'Ensure cost口径 includes WIP absorption and inventory valuation; not necessarily cost-center based.',
      startIso: w3,
      endIso: w6,
      refs: [
        { label: 'WIP projection', path: 'ERPDEMO/nexus-erp---scm-core/application/projections/wipProjection.ts' },
        { label: 'Costing view', path: 'ERPDEMO/nexus-erp---scm-core/plugins/finance/FinancePlugin.tsx' },
      ],
      dependsOn: ['gantt_biz_margin_model'],
    },

    // --- Fin-Finance ---
    {
      id: 'gantt_fin_tax_scope',
      trackId: 'FIN_FINANCE',
      title: 'China tax scope: VAT/tax codes + invoice evidence mapping',
      note: 'Define tax口径: which business docs generate tax evidence and how it links to postings.',
      startIso: today,
      endIso: w2,
      refs: [
        { label: 'MDM tax codes', path: 'ERPDEMO/nexus-erp---scm-core/application/MdmService.ts' },
        { label: 'MdmRepo tax seed', path: 'ERPDEMO/nexus-erp---scm-core/infrastructure/MdmRepo.ts' },
      ],
      dependsOn: [],
    },
    {
      id: 'gantt_fin_approvals',
      trackId: 'FIN_FINANCE',
      title: 'Finance approvals: review gates for high-risk postings/close',
      note: 'Define which postings require approval and how approvals are evidenced (traceable to trigger ids).',
      startIso: w2,
      endIso: w4,
      refs: [{ label: 'Governance tickets', path: 'ERPDEMO/nexus-erp---scm-core/plugins/finance/FinancePlugin.tsx' }],
      dependsOn: ['gantt_fin_tax_scope'],
    },
    {
      id: 'gantt_fin_period_close',
      trackId: 'FIN_FINANCE',
      title: 'Period close rules: freeze/finalize voucher packs for audit',
      note: 'Make voucher chain immutable and period-close-friendly (who approved, when, what evidence).',
      startIso: w3,
      endIso: w6,
      refs: [
        { label: 'Voucher solidification', path: 'ERPDEMO/nexus-erp---scm-core/application/FinanceService.ts' },
        { label: 'Ledger schema', path: 'ERPDEMO/nexus-erp---scm-core/application/ViewSchemaAssembler.ts' },
      ],
      dependsOn: ['gantt_fin_approvals'],
    },
  ];

  const tasksById: Record<string, GanttTask> = {};
  for (const t of tasks) tasksById[t.id] = t;

  return {
    version: 1,
    tasksById,
    tracks: {
      BIZ_FINANCE: {
        id: 'BIZ_FINANCE',
        title: UI_TEXT.GANTT_BIZ_FIN_TITLE,
        subtitle: UI_TEXT.GANTT_BIZ_FIN_SUB,
        taskIds: tasks.filter((t) => t.trackId === 'BIZ_FINANCE').map((t) => t.id),
      },
      FIN_FINANCE: {
        id: 'FIN_FINANCE',
        title: UI_TEXT.GANTT_FIN_FIN_TITLE,
        subtitle: UI_TEXT.GANTT_FIN_FIN_SUB,
        taskIds: tasks.filter((t) => t.trackId === 'FIN_FINANCE').map((t) => t.id),
      },
    },
  };
}

export const DocumentationHubPanel: React.FC = () => {
  const [query, setQuery] = useState('');
  const [copiedAt, setCopiedAt] = useState<number | null>(null);
  const [copiedPathAt, setCopiedPathAt] = useState<Record<string, number>>({});
  const [etaScope, setEtaScope] = useState<EtaScope>('ALL');
  const [etaCapacityOverride, setEtaCapacityOverride] = useState<string>('');
  const [state, setState] = useState<DocsHubStateV4>(() => {
    const raw = safeGetStorage(STORAGE_KEY);
    if (!raw) return { version: 4, completionById: {}, gantt: defaultGantt(), devGuide: defaultDevGuide(), updatedAtIso: new Date().toISOString() };
    try {
      const parsed = JSON.parse(raw) as any;
      if (parsed?.version === 4) return parsed as DocsHubStateV4;

      // Migrate v3 -> v4
      if (parsed?.version === 3) {
        return {
          version: 4,
          completionById: (parsed?.completionById || {}) as Record<string, CompletionRecord>,
          gantt: defaultGantt(),
          devGuide: parsed?.devGuide || defaultDevGuide(),
          updatedAtIso: new Date().toISOString(),
        };
      }

      // Migrate v2 -> v3
      if (parsed?.version === 2) {
        const v2Completed = (parsed && typeof parsed === 'object' && parsed.completed && typeof parsed.completed === 'object' ? parsed.completed : {}) as Record<
          string,
          boolean
        >;
        const completionById: Record<string, CompletionRecord> = {};
        for (const [k, v] of Object.entries(v2Completed)) completionById[k] = { done: Boolean(v) };
        return { version: 4, completionById, gantt: defaultGantt(), devGuide: parsed?.devGuide || defaultDevGuide(), updatedAtIso: new Date().toISOString() };
      }

      // Migrate v1 -> v3 (best-effort)
      const v1Completed = (parsed && typeof parsed === 'object' && parsed.completed && typeof parsed.completed === 'object' ? parsed.completed : {}) as Record<
        string,
        boolean
      >;
      const completionById: Record<string, CompletionRecord> = {};
      for (const [k, v] of Object.entries(v1Completed)) completionById[k] = { done: Boolean(v) };
      return { version: 4, completionById, gantt: defaultGantt(), devGuide: defaultDevGuide(), updatedAtIso: new Date().toISOString() };
    } catch {
      return { version: 4, completionById: {}, gantt: defaultGantt(), devGuide: defaultDevGuide(), updatedAtIso: new Date().toISOString() };
    }
  });

  useEffect(() => {
    safeSetStorage(STORAGE_KEY, safeJson(state));
  }, [state]);

  const docs = useMemo<DocLink[]>(() => {
    return [
      { id: 'arch', title: 'Architecture Manifesto', note: 'Quad-model + layering conventions.', path: 'ERPDEMO/ARCHITECTURE.md' },
      { id: 'arch_core', title: 'Architecture Manifesto (scm-core)', note: 'Co-located with plugin runtime.', path: 'ERPDEMO/nexus-erp---scm-core/ARCHITECTURE.md' },
      { id: 'manifesto', title: 'Development Manifesto', note: 'Non-negotiable engineering constraints.', path: 'ERPDEMO/nexus-erp---scm-core/DEV_MANIFESTO.md' },
      { id: 'dev_plan', title: 'Development plan', note: 'Execution closure roadmap (DWO, kitting, FICO).', path: 'ERPDEMO/nexus-erp---scm-core/DEVELOPMENT_PLAN.md' },
      { id: 'biz_overview', title: 'Business logic overview', note: 'O2C/P2P/MOM/WMS flows, events, and integration points.', path: 'ERPDEMO/nexus-erp---scm-core/BUSINESS_LOGIC_OVERVIEW.md' },
      { id: 'gated_attention', title: 'Gated attention implementation', note: 'Surprise/gating mechanics that power anomaly-driven governance.', path: 'ERPDEMO/nexus-erp---scm-core/GATED_ATTENTION_IMPLEMENTATION.md' },
      { id: 'start', title: 'Start services', note: 'How to run frontend/backends locally.', path: 'ERPDEMO/START_SERVICES.md' },
    ];
  }, []);

  const featureInventory = useMemo(() => {
    const mods = registry.getAll();
    const q = String(query || '').trim().toLowerCase();
    const filtered = !q
      ? mods
      : mods.filter((m) => `${m.id} ${m.name} ${m.version}`.toLowerCase().includes(q));
    return { total: mods.length, filtered };
  }, [query]);

  const checklist = useMemo<ChecklistItem[]>(() => {
    // Keep this list stable and human-readable. It is our "team memory" for shipped capabilities.
    return [
      {
        id: 'ck_fin_close_service',
        category: 'FINANCE_INTEGRATION',
        title: 'Finance close service (O2C + P2P) extracted to application layer',
        why: 'Close logic must be reusable and not live inside a dev runner page.',
        refs: [
          { label: 'FinanceCloseService', path: 'ERPDEMO/nexus-erp---scm-core/application/FinanceCloseService.ts' },
          { label: 'FinancePlugin', path: 'ERPDEMO/nexus-erp---scm-core/plugins/finance/FinancePlugin.tsx' },
        ],
      },
      {
        id: 'ck_fin_p2p_close_posts',
        category: 'FINANCE_INTEGRATION',
        title: 'P2P close can post missing P2P_GR / P2P_MATCH / P2P_PAYMENT explicitly',
        why: 'Without deterministic posting, P2P can remain “NOT CLOSED” even after business events exist.',
        refs: [
          { label: 'FinanceCloseService', path: 'ERPDEMO/nexus-erp---scm-core/application/FinanceCloseService.ts' },
          { label: 'P2P projection rules', path: 'ERPDEMO/nexus-erp---scm-core/application/projections/p2pProjection.ts' },
        ],
      },
      {
        id: 'ck_fin_runner_hidden',
        category: 'GO_LIVE',
        title: 'Hide dev runner UI by default (enable via dev flag only)',
        why: 'Keep go-live surface clean while retaining diagnostics for developers.',
        refs: [{ label: 'FinancePlugin', path: 'ERPDEMO/nexus-erp---scm-core/plugins/finance/FinancePlugin.tsx' }],
      },
      {
        id: 'ck_modal_provider',
        category: 'MODAL_SYSTEM',
        title: 'Global ModalProvider (single instance) used across modules',
        why: 'Prevents duplicated modal DOM and inconsistent UX.',
        refs: [{ label: 'ModalContext', path: 'ERPDEMO/nexus-erp---scm-core/ui/modal/ModalContext.tsx' }],
      },
      {
        id: 'ck_modal_custom_node',
        category: 'MODAL_SYSTEM',
        title: 'ModalProvider supports custom node modals (openNodeModal)',
        why: 'Allows migrating “fixed overlay” dialogs into the global modal host.',
        refs: [{ label: 'ModalContext', path: 'ERPDEMO/nexus-erp---scm-core/ui/modal/ModalContext.tsx' }],
      },
      {
        id: 'ck_sales_bom_modal',
        category: 'MODAL_SYSTEM',
        title: 'Sales BOM builder migrated to global modal host',
        why: 'Avoids bespoke full-screen overlays and centralizes UX.',
        refs: [{ label: 'SalesPlugin', path: 'ERPDEMO/nexus-erp---scm-core/plugins/sales/SalesPlugin.tsx' }],
      },
      {
        id: 'ck_prod_board_guide_modal',
        category: 'MODAL_SYSTEM',
        title: 'Production board guide migrated to global modal host',
        why: 'Keeps dialogs consistent and single-instance.',
        refs: [{ label: 'ProductionPlugin', path: 'ERPDEMO/nexus-erp---scm-core/plugins/production/ProductionPlugin.tsx' }],
      },
      {
        id: 'ck_readside_search_p2p',
        category: 'READ_SIDE',
        title: 'P2P read-side fuzzy search endpoint + amountCny suggestions',
        why: 'Users need a single search entry point that works on real backend projections.',
        refs: [
          { label: 'P2P search service (Java)', path: 'ERPDEMO/backend-java/src/main/java/com/nexus/erpbackend/services/readside/P2PReadSideSearchService.java' },
          { label: 'ReadSideApi', path: 'ERPDEMO/nexus-erp---scm-core/application/services/ReadSideApi.ts' },
        ],
      },
      {
        id: 'ck_readside_search_wip',
        category: 'READ_SIDE',
        title: 'WIP read-side fuzzy search endpoint + amountCny suggestions',
        why: 'Same search experience across domains.',
        refs: [
          { label: 'WIP search service (Java)', path: 'ERPDEMO/backend-java/src/main/java/com/nexus/erpbackend/services/readside/WipReadSideSearchService.java' },
          { label: 'ReadSideApi', path: 'ERPDEMO/nexus-erp---scm-core/application/services/ReadSideApi.ts' },
        ],
      },
      {
        id: 'ck_readside_ui_kit',
        category: 'READ_SIDE',
        title: 'Read-side UI kit (SearchBar + Inspector) reusable across modules',
        why: 'Standardize search UX and inspection UX.',
        refs: [
          { label: 'ReadSideSearchBar', path: 'ERPDEMO/nexus-erp---scm-core/ui/components/ReadSideSearchBar.tsx' },
          { label: 'ReadSideInspector', path: 'ERPDEMO/nexus-erp---scm-core/ui/components/ReadSideInspector.tsx' },
        ],
      },
      {
        id: 'ck_wms_locations_seed',
        category: 'WMS_MES',
        title: 'Seed WMS locations aligned with Inventory bins',
        why: 'Prevents “Location not found” during inbound/putaway/ship-by-lot.',
        refs: [
          { label: 'WmsRepo', path: 'ERPDEMO/nexus-erp---scm-core/infrastructure/WmsRepo.ts' },
          { label: 'InventoryRepo', path: 'ERPDEMO/nexus-erp---scm-core/infrastructure/InventoryRepo.ts' },
        ],
      },
      {
        id: 'ck_flowrunner_real_mo',
        category: 'GO_LIVE',
        title: 'FlowRunner creates real MO via ProductionService (no guessed ids)',
        why: 'Ensures runnable end-to-end flows even when capability wiring changes.',
        refs: [{ label: 'FlowRunnerService', path: 'ERPDEMO/nexus-erp---scm-core/application/FlowRunnerService.ts' }],
      },
      {
        id: 'ck_governance_tickets',
        category: 'GOVERNANCE',
        title: 'Governance tickets created for close failures / anomalies',
        why: 'Large-team collaboration needs explicit manual review boundaries.',
        refs: [{ label: 'FinanceService tickets', path: 'ERPDEMO/nexus-erp---scm-core/application/FinanceService.ts' }],
      },
      // --- Add more items as the team ships new features ---
    ];
  }, []);

  const filteredChecklist = useMemo(() => {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return checklist;
    return checklist.filter((it) => `${it.category} ${it.title} ${it.why} ${it.refs.map((r) => r.path).join(' ')}`.toLowerCase().includes(q));
  }, [checklist, query]);

  const isDone = useCallback((id: string) => Boolean(state.completionById[id]?.done), [state.completionById]);

  const toggleDone = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    setState((p) => {
      const cur = Boolean(p.completionById[id]?.done);
      const nextDone = !cur;
      return {
        ...p,
        completionById: {
          ...p.completionById,
          [id]: nextDone ? { done: true, doneAtIso: nowIso } : { done: false },
        },
        updatedAtIso: nowIso,
      };
    });
  }, []);

  const updateGanttTask = useCallback((id: string, patch: Partial<GanttTask>) => {
    setState((p) => {
      const cur = p.gantt.tasksById[id];
      if (!cur) return p;
      const next: GanttTask = {
        ...cur,
        ...patch,
        startIso: clampIsoDate(String(patch.startIso ?? cur.startIso)),
        endIso: clampIsoDate(String(patch.endIso ?? cur.endIso)),
      };
      // Keep start <= end
      if (parseIsoDateToMs(next.endIso) < parseIsoDateToMs(next.startIso)) {
        next.endIso = next.startIso;
      }
      return {
        ...p,
        gantt: { ...p.gantt, tasksById: { ...p.gantt.tasksById, [id]: next } },
        updatedAtIso: new Date().toISOString(),
      };
    });
  }, []);

  const addGanttTask = useCallback((trackId: GanttTrackId) => {
    const today = toIsoDate(new Date());
    const id = stableTaskId(`gantt_${trackId}`);
    const task: GanttTask = {
      id,
      trackId,
      title: trackId === 'BIZ_FINANCE' ? 'Define Biz-Finance accounting scope' : 'Define Fin-Finance accounting scope',
      note:
        trackId === 'BIZ_FINANCE'
          ? 'Specify margin/commission/risk/cost definitions and the evidence boundaries.'
          : 'Specify China tax + approval boundaries and how they map to postings and evidence.',
      startIso: today,
      endIso: addDaysIso(today, 7),
      refs: [],
      dependsOn: [],
    };
    setState((p) => {
      const track = p.gantt.tracks[trackId];
      return {
        ...p,
        gantt: {
          ...p.gantt,
          tasksById: { ...p.gantt.tasksById, [id]: task },
          tracks: { ...p.gantt.tracks, [trackId]: { ...track, taskIds: [...track.taskIds, id] } },
        },
        updatedAtIso: new Date().toISOString(),
      };
    });
  }, []);

  const ganttWindow = useMemo(() => {
    const all = Object.values(state.gantt.tasksById);
    const today = toIsoDate(new Date());
    const start = addDaysIso(today, -7);
    const end = addDaysIso(today, 84);
    // Expand window if tasks go beyond
    const maxEndMs = all.map((t) => parseIsoDateToMs(t.endIso)).filter(Number.isFinite).reduce((m, v) => Math.max(m, v), parseIsoDateToMs(end));
    const minStartMs = all.map((t) => parseIsoDateToMs(t.startIso)).filter(Number.isFinite).reduce((m, v) => Math.min(m, v), parseIsoDateToMs(start));
    const winStartIso = toIsoDate(new Date(minStartMs));
    const winEndIso = toIsoDate(new Date(maxEndMs));
    const days = Math.max(1, Math.round((parseIsoDateToMs(winEndIso) - parseIsoDateToMs(winStartIso)) / 86400000));
    return { winStartIso, winEndIso, days };
  }, [state.gantt.tasksById]);

  const checklistProgress = useMemo(() => {
    const total = checklist.length;
    const done = checklist.filter((s) => isDone(s.id)).length;
    return { total, done };
  }, [checklist, isDone]);

  const checklistForEta = useMemo(() => {
    if (etaScope === 'FINANCE') return checklist.filter((c) => c.category === 'FINANCE_INTEGRATION');
    return checklist;
  }, [checklist, etaScope]);

  const etaStats = useMemo(() => {
    const total = checklistForEta.length;
    const done = checklistForEta.filter((c) => isDone(c.id)).length;
    const remaining = Math.max(0, total - done);

    const doneAtList = checklistForEta
      .map((c) => state.completionById[c.id])
      .filter((r): r is CompletionRecord => Boolean(r))
      .filter((r) => Boolean(r.done) && Boolean(r.doneAtIso))
      .map((r) => String(r.doneAtIso || ''))
      .filter(Boolean)
      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())
      .slice(0, 10);

    let autoVelocityPerWeek: number | null = null;
    if (doneAtList.length >= 2) {
      const newest = new Date(doneAtList[0]).getTime();
      const oldest = new Date(doneAtList[doneAtList.length - 1]).getTime();
      const spanDays = Math.max(1 / 24, (newest - oldest) / 86400000);
      const perDay = (doneAtList.length - 1) / spanDays;
      autoVelocityPerWeek = clampNumber(perDay * 7, 0.1, 200);
    }

    const override = Number(String(etaCapacityOverride || '').trim());
    const velocityPerWeek = Number.isFinite(override) && override > 0 ? clampNumber(override, 0.1, 200) : autoVelocityPerWeek;
    const etaDays = velocityPerWeek ? Math.ceil((remaining / velocityPerWeek) * 7) : null;
    const etaDateIso = etaDays ? new Date(Date.now() + etaDays * 86400000).toISOString().slice(0, 10) : null;

    return { total, done, remaining, autoVelocityPerWeek, velocityPerWeek, etaDays, etaDateIso };
  }, [checklistForEta, etaCapacityOverride, isDone, state.completionById]);

  const nextSteps = useMemo<NextStepItem[]>(() => {
    return [
      {
        id: 'ns_contracts_freeze',
        category: 'GOVERNANCE',
        title: 'Freeze contracts: StateLog status + idempotency + governance policy',
        why: 'Large-team collaboration needs stable contracts; policy changes should be explicit and reviewable.',
        refs: [
          { label: 'StateLog contract panel', path: 'ERPDEMO/nexus-erp---scm-core/plugins/audit/StateLogContractPanel.tsx' },
          { label: 'Dev manifesto', path: 'ERPDEMO/nexus-erp---scm-core/DEV_MANIFESTO.md' },
        ],
      },
      {
        id: 'ns_dwo_domain',
        category: 'EXECUTION',
        title: 'Define DWO (digital work order) domain model: WorkOrder + operation-level state',
        why: 'Current execution granularity is the biggest blocker for real MES/production workflows.',
        refs: [{ label: 'Development plan', path: 'ERPDEMO/nexus-erp---scm-core/DEVELOPMENT_PLAN.md' }],
      },
      {
        id: 'ns_kitting_interlock',
        category: 'WMS',
        title: 'Implement kitting interlock: enforce material readiness before start',
        why: 'Avoid “start without materials” and make delays explainable across SCM/SRM.',
        refs: [{ label: 'Development plan', path: 'ERPDEMO/nexus-erp---scm-core/DEVELOPMENT_PLAN.md' }],
      },
      {
        id: 'ns_fico_realtime',
        category: 'FINANCE',
        title: 'Real-time FICO: drill-down from work order to material/labor/overhead facts',
        why: 'This turns execution into auditable financial truth (the core promise of “integrated ERP”).',
        refs: [{ label: 'Business logic overview', path: 'ERPDEMO/nexus-erp---scm-core/BUSINESS_LOGIC_OVERVIEW.md' }],
      },
      {
        id: 'ns_master_data',
        category: 'DATA_MODEL',
        title: 'Master data governance: SKU/UoM/Tax/Partner terms must be single-source',
        why: 'Without master data normalization, every domain becomes a special case and integrations churn.',
        refs: [{ label: 'Architecture manifesto', path: 'ERPDEMO/ARCHITECTURE.md' }],
      },
      {
        id: 'ns_backend_shape',
        category: 'BACKEND',
        title: 'Backend shape: keep StateLog durable + pick the first repo to migrate (Hybrid later)',
        why: 'You can keep product velocity while de-risking persistence and contracts.',
        refs: [{ label: 'Backend blueprint', path: 'ERPDEMO/nexus-erp---scm-core/plugins/audit/BackendBlueprintPanel.tsx' }],
      },
      {
        id: 'ns_go_live_surface',
        category: 'GO_LIVE',
        title: 'Go-live surface: keep navigation in Focus Mode + define the MVP runbook',
        why: 'A small “runnable” surface is how you get to production confidence quickly.',
        refs: [
          { label: 'App Focus Mode', path: 'ERPDEMO/nexus-erp---scm-core/App.tsx' },
          { label: 'SCM Go-live MVP', path: 'ERPDEMO/nexus-erp---scm-core/plugins/scm/GoLiveMvpView.tsx' },
        ],
      },
    ];
  }, []);

  const filteredDocs = useMemo(() => {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return docs;
    return docs.filter((d) => `${d.title} ${d.note} ${d.path}`.toLowerCase().includes(q));
  }, [docs, query]);

  const filteredSteps = useMemo(() => {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return nextSteps;
    return nextSteps.filter((s) => `${s.category} ${s.title} ${s.why} ${s.refs.map((r) => r.path).join(' ')}`.toLowerCase().includes(q));
  }, [nextSteps, query]);

  const progress = useMemo(() => {
    const total = nextSteps.length;
    const done = nextSteps.filter((s) => isDone(s.id)).length;
    return { total, done };
  }, [nextSteps, isDone]);

  const exported = useMemo(() => {
    return {
      ...state,
      computed: {
        progress,
        checklistProgress,
        featureInventory: { total: featureInventory.total },
        docs,
        nextSteps,
        checklist,
        exportedAtIso: new Date().toISOString(),
      },
    };
  }, [checklist, checklistProgress, docs, featureInventory.total, nextSteps, progress, state]);

  const reviewPacket = useMemo(() => {
    const pending = state.devGuide.sections.filter((s) => s.status === 'NEEDS_REVIEW');
    return {
      title: state.devGuide.title,
      sections: pending,
      exportedAtIso: new Date().toISOString(),
    };
  }, [state.devGuide.sections, state.devGuide.title]);

  const copyLabel = useMemo(() => {
    if (!copiedAt) return UI_TEXT.COPY;
    if (Date.now() - copiedAt < 1500) return UI_TEXT.COPIED;
    return UI_TEXT.COPY;
  }, [copiedAt]);

  const applyReadSidePolicyToGuide = () => {
    setState((p) => {
      const nextSections: DevGuideSection[] = p.devGuide.sections.map((s) => {
        if (s.id !== 'guide_domains_layers') return s;
        if (s.status === 'APPROVED') return s; // do not overwrite approved content
        const lines = String(s.content || '').split('\n');
        const has = lines.some((l) => l.toLowerCase().includes('read-side'));
        const injected = has
          ? lines
          : [
              ...lines.filter(Boolean),
              '- Decision: cross-domain reads use read-side (read models / query services). Direct repo reads are transitional only.',
            ];
        return {
          ...s,
          status: 'NEEDS_REVIEW' as SectionStatus,
          content: injected.join('\n'),
          updatedAtIso: new Date().toISOString(),
        };
      });
      return {
        ...p,
        devGuide: { ...p.devGuide, sections: nextSections },
        updatedAtIso: new Date().toISOString(),
      };
    });
  };

  return (
    <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-black text-slate-900 uppercase tracking-widest">{UI_TEXT.TITLE}</div>
          <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.SUBTITLE}</div>
        </div>
        <div className="flex items-center gap-2">
          <Badge status="PLANNING" size="sm" />
          <div className="text-[10px] font-mono text-slate-500">
            {progress.done}/{progress.total}
          </div>
        </div>
      </div>

      <div className="mt-5">
        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.FILTER}</div>
        <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder={UI_TEXT.FILTER_PLACEHOLDER} />
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.DEV_GUIDE}</div>
                <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.DEV_GUIDE_SUBTITLE}</div>
              </div>
              <Badge status="PLANNING" size="sm" />
            </div>

            <div className="mt-3">
              <button
                type="button"
                onClick={applyReadSidePolicyToGuide}
                className="w-full h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border bg-white text-slate-700 border-slate-200 hover:border-slate-900 hover:text-slate-900 transition-colors"
              >
                {UI_TEXT.APPLY_READ_SIDE}
              </button>
            </div>

            <div className="mt-3 space-y-3">
              {state.devGuide.sections
                .filter((s) => {
                  const q = String(query || '').trim().toLowerCase();
                  if (!q) return true;
                  return `${s.title} ${s.content} ${s.status}`.toLowerCase().includes(q);
                })
                .map((s) => (
                  <div key={s.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[10px] font-black text-slate-900">{s.title}</div>
                        <div className="mt-1 text-[10px] font-mono text-slate-500">status={s.status}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setState((p) => ({
                              ...p,
                              devGuide: {
                                ...p.devGuide,
                                sections: p.devGuide.sections.map((x) =>
                                  x.id === s.id ? { ...x, status: 'NEEDS_REVIEW', updatedAtIso: new Date().toISOString() } : x,
                                ),
                              },
                              updatedAtIso: new Date().toISOString(),
                            }))
                          }
                          className="h-9 px-3 rounded-xl text-[10px] font-black uppercase tracking-widest border bg-white text-slate-700 border-slate-200 hover:border-slate-900"
                        >
                          {UI_TEXT.MARK_REVIEW}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setState((p) => ({
                              ...p,
                              devGuide: {
                                ...p.devGuide,
                                sections: p.devGuide.sections.map((x) =>
                                  x.id === s.id ? { ...x, status: 'APPROVED', updatedAtIso: new Date().toISOString() } : x,
                                ),
                              },
                              updatedAtIso: new Date().toISOString(),
                            }))
                          }
                          className="h-9 px-3 rounded-xl text-[10px] font-black uppercase tracking-widest border bg-slate-900 text-white border-slate-900"
                        >
                          {UI_TEXT.APPROVE}
                        </button>
                      </div>
                    </div>

                    <textarea
                      value={s.content}
                      onChange={(e) =>
                        setState((p) => ({
                          ...p,
                          devGuide: {
                            ...p.devGuide,
                            sections: p.devGuide.sections.map((x) =>
                              x.id === s.id ? { ...x, content: e.target.value, updatedAtIso: new Date().toISOString() } : x,
                            ),
                          },
                          updatedAtIso: new Date().toISOString(),
                        }))
                      }
                      className="mt-3 w-full min-h-[130px] rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 outline-none focus:border-indigo-500"
                      aria-label={`Section content: ${s.title}`}
                    />

                    <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                      {s.refs.map((r) => (
                        <div key={`${s.id}:${r.path}`} className="rounded-2xl border border-slate-100 bg-white p-3">
                          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{r.label}</div>
                          <div className="mt-1 text-[10px] font-mono text-slate-700 break-words">{r.path}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
                onClick={() => downloadJsonFile('nexus-dev-guide-review-packet.json', reviewPacket)}
              >
                {UI_TEXT.EXPORT_REVIEW}
              </Button>
              <Button
                variant="outline"
                className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
                onClick={async () => {
                  const text = safeJson(reviewPacket);
                  if (navigator?.clipboard?.writeText) {
                    await navigator.clipboard.writeText(text);
                    setCopiedAt(Date.now());
                  }
                }}
              >
                {copyLabel}
              </Button>
            </div>

            <Button
              variant="outline"
              className="mt-2 h-10 w-full rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
              onClick={() =>
                setState((p) => ({
                  ...p,
                  devGuide: defaultDevGuide(),
                  updatedAtIso: new Date().toISOString(),
                }))
              }
            >
              {UI_TEXT.RESET_GUIDE}
            </Button>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.DOCS}</div>
            <div className="mt-3 space-y-2">
              {filteredDocs.map((d) => (
                <div key={d.id} className="rounded-2xl border border-slate-100 bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[10px] font-black text-slate-900">{d.title}</div>
                      <div className="mt-1 text-[11px] font-bold text-slate-500">{d.note}</div>
                      <div className="mt-2 text-[10px] font-mono text-slate-700 break-words">{d.path}</div>
                    </div>
                    <Button
                      variant="outline"
                      className="h-9 px-3 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
                      onClick={async () => {
                        const ok = await safeCopy(d.path);
                        if (ok) setCopiedPathAt((p) => ({ ...p, [d.id]: Date.now() }));
                      }}
                    >
                      {copiedPathAt[d.id] && Date.now() - copiedPathAt[d.id] < 1200 ? UI_TEXT.COPIED_PATH : UI_TEXT.COPY_PATH}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
              onClick={() => downloadJsonFile('nexus-docs-hub.json', exported)}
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
          <Button
            variant="outline"
            className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
            onClick={() => setState(defaultState())}
          >
            {UI_TEXT.RESET}
          </Button>
        </div>

        <div className="lg:col-span-7 space-y-4">
          {(['BIZ_FINANCE', 'FIN_FINANCE'] as GanttTrackId[]).map((trackId) => {
            const track = state.gantt.tracks[trackId];
            const tasks = track.taskIds.map((id) => state.gantt.tasksById[id]).filter(Boolean);
            const winStartMs = parseIsoDateToMs(ganttWindow.winStartIso);
            const totalDays = ganttWindow.days;
            const maxEndIso = tasks
              .map((t) => t.endIso)
              .filter(Boolean)
              .reduce((m, v) => (parseIsoDateToMs(v) > parseIsoDateToMs(m) ? v : m), ganttWindow.winStartIso);
            const plannedFinishIso = maxEndIso;
            const doneCount = tasks.filter((t) => isDone(t.id)).length;
            return (
              <div key={trackId} className="rounded-2xl border border-slate-100 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{track.title}</div>
                    <div className="mt-1 text-[11px] font-bold text-slate-500">{track.subtitle}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] font-mono text-slate-400">
                      {doneCount}/{tasks.length}
                    </div>
                    <div className="mt-1 text-[10px] font-mono text-slate-500">planned finish: {plannedFinishIso}</div>
                  </div>
                </div>

                <div className="mt-4 rounded-2xl border border-slate-100 bg-slate-50 p-3 overflow-x-auto">
                  <div className="min-w-[840px]">
                    <div className="grid grid-cols-12 gap-2 items-center text-[9px] font-black text-slate-400 uppercase tracking-widest">
                      <div className="col-span-3">{UI_TEXT.GANTT_TASKS}</div>
                      <div className="col-span-9">
                        <div className="flex justify-between">
                          <span>{ganttWindow.winStartIso}</span>
                          <span>{ganttWindow.winEndIso}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 space-y-2">
                      {tasks.map((t) => {
                        const sMs = parseIsoDateToMs(t.startIso);
                        const eMs = parseIsoDateToMs(t.endIso);
                        const leftDays = Math.max(0, Math.floor((sMs - winStartMs) / 86400000));
                        const durDays = Math.max(1, Math.ceil((eMs - sMs) / 86400000) + 1);
                        const leftPct = (leftDays / totalDays) * 100;
                        const widthPct = (durDays / totalDays) * 100;
                        const done = isDone(t.id);
                        return (
                          <div key={t.id} className="grid grid-cols-12 gap-2 items-center">
                            <div className="col-span-3">
                              <div className="text-[10px] font-black text-slate-900">{t.title}</div>
                              <div className="mt-0.5 text-[10px] font-bold text-slate-500">{t.note}</div>
                            </div>
                            <div className="col-span-9">
                              <div className="h-10 rounded-xl border border-slate-100 bg-white relative overflow-hidden">
                                <div
                                  className={`absolute top-1/2 -translate-y-1/2 h-6 rounded-lg ${done ? 'bg-emerald-600' : 'bg-indigo-600'}`}
                                  style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                                />
                                <div className="absolute inset-0 flex items-center justify-between px-3 text-[10px] font-mono text-slate-400">
                                  <span>{t.startIso}</span>
                                  <span>{t.endIso}</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-3">
                  <Button
                    variant="outline"
                    className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
                    onClick={() => addGanttTask(trackId)}
                  >
                    {UI_TEXT.GANTT_ADD_TASK}
                  </Button>
                  <div className="text-[10px] font-mono text-slate-400">{UI_TEXT.GANTT_DONE}: tick the matching checklist/step id</div>
                </div>

                <div className="mt-3 space-y-2">
                  {tasks.map((t) => (
                    <div key={`${t.id}:edit`} className="rounded-2xl border border-slate-100 bg-white p-3">
                      <div className="grid grid-cols-12 gap-3 items-end">
                        <div className="col-span-12 md:col-span-5">
                          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Title</div>
                          <input
                            value={t.title}
                            onChange={(e) => updateGanttTask(t.id, { title: String((e.target as any).value || '') })}
                            className="mt-2 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-mono text-slate-800 outline-none focus:border-slate-900"
                          />
                        </div>
                        <div className="col-span-12 md:col-span-4">
                          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Note</div>
                          <input
                            value={t.note}
                            onChange={(e) => updateGanttTask(t.id, { note: String((e.target as any).value || '') })}
                            className="mt-2 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-mono text-slate-800 outline-none focus:border-slate-900"
                          />
                        </div>
                        <div className="col-span-6 md:col-span-1">
                          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.GANTT_DATE_START}</div>
                          <input
                            type="date"
                            value={t.startIso}
                            onChange={(e) => updateGanttTask(t.id, { startIso: String((e.target as any).value || '') })}
                            className="mt-2 h-9 w-full rounded-xl border border-slate-200 bg-white px-2 text-[11px] font-mono text-slate-800 outline-none focus:border-slate-900"
                          />
                        </div>
                        <div className="col-span-6 md:col-span-1">
                          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.GANTT_DATE_END}</div>
                          <input
                            type="date"
                            value={t.endIso}
                            onChange={(e) => updateGanttTask(t.id, { endIso: String((e.target as any).value || '') })}
                            className="mt-2 h-9 w-full rounded-xl border border-slate-200 bg-white px-2 text-[11px] font-mono text-slate-800 outline-none focus:border-slate-900"
                          />
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <div className="text-[10px] font-mono text-slate-400">id={t.id}</div>
                        <button
                          type="button"
                          onClick={() => toggleDone(t.id)}
                          className={`h-9 px-4 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                            isDone(t.id) ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          {isDone(t.id) ? UI_TEXT.GANTT_DONE : 'Todo'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.INTEGRATION_ETA}</div>
                <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.INTEGRATION_ETA_SUB}</div>
              </div>
              <div className="text-[10px] font-mono text-slate-400">
                {etaStats.done}/{etaStats.total}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-5">
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.ETA_SCOPE}</div>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEtaScope('ALL')}
                    className={`h-9 px-4 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                      etaScope === 'ALL' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {UI_TEXT.ETA_SCOPE_ALL}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEtaScope('FINANCE')}
                    className={`h-9 px-4 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                      etaScope === 'FINANCE' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {UI_TEXT.ETA_SCOPE_FIN}
                  </button>
                </div>
              </div>
              <div className="md:col-span-4">
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.ETA_CAPACITY}</div>
                <input
                  value={etaCapacityOverride}
                  onChange={(e) => setEtaCapacityOverride(String((e.target as any).value || ''))}
                  className="mt-2 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-mono text-slate-800 outline-none focus:border-slate-900"
                  placeholder={UI_TEXT.ETA_CAPACITY_HELP}
                />
              </div>
              <div className="md:col-span-3">
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">ETA</div>
                <div className="mt-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
                  <div className="text-[12px] font-black text-slate-900">
                    {etaStats.etaDateIso ? etaStats.etaDateIso : '—'}
                  </div>
                  <div className="mt-1 text-[10px] font-mono text-slate-500">
                    remaining={etaStats.remaining} • velocity/week={etaStats.velocityPerWeek ? etaStats.velocityPerWeek.toFixed(1) : '—'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.FEATURE_INVENTORY}</div>
                <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.FEATURE_INVENTORY_SUB}</div>
              </div>
              <div className="text-[10px] font-mono text-slate-400">
                {featureInventory.filtered.length}/{featureInventory.total}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {featureInventory.filtered.slice(0, 50).map((m) => (
                <div key={m.id} className="rounded-2xl border border-slate-100 bg-slate-50 px-3 py-2">
                  <div className="text-[10px] font-black text-slate-900">{m.id}</div>
                  <div className="mt-0.5 text-[9px] font-mono text-slate-500">{m.name} • {m.version}</div>
                </div>
              ))}
              {featureInventory.filtered.length > 50 && (
                <div className="text-[10px] font-mono text-slate-400">…and more (filter to narrow)</div>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.CHECKLIST}</div>
                <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.CHECKLIST_SUB}</div>
              </div>
              <div className="text-[10px] font-mono text-slate-400">
                {checklistProgress.done}/{checklistProgress.total}
              </div>
            </div>
            <div className="mt-3 space-y-3">
              {filteredChecklist.map((s) => {
                const done = isDone(s.id);
                return (
                  <div key={s.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge status={checklistCategoryLabel(s.category)} size="sm" />
                          <div className="text-[10px] font-black text-slate-700 uppercase">{checklistCategoryLabel(s.category)}</div>
                        </div>
                        <div className="mt-2 text-[12px] font-black text-slate-900">{s.title}</div>
                        <div className="mt-2 text-[11px] font-bold text-slate-500">{s.why}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleDone(s.id)}
                        className={`h-10 px-4 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                          done ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {done ? 'Done' : 'Todo'}
                      </button>
                    </div>

                    <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                      {s.refs.map((r) => (
                        <div key={`${s.id}:${r.path}`} className="rounded-2xl border border-slate-100 bg-white p-3">
                          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{r.label}</div>
                          <div className="mt-1 text-[10px] font-mono text-slate-700 break-words">{r.path}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.NEXT}</div>
              <div className="text-[10px] font-mono text-slate-400">{filteredSteps.length} items</div>
            </div>
            <div className="mt-3 space-y-3">
              {filteredSteps.map((s) => {
                const done = isDone(s.id);
                return (
                  <div key={s.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge status={categoryBadge(s.category)} size="sm" />
                          <div className="text-[10px] font-black text-slate-700 uppercase">{categoryLabel(s.category)}</div>
                        </div>
                        <div className="mt-2 text-[12px] font-black text-slate-900">{s.title}</div>
                        <div className="mt-2 text-[11px] font-bold text-slate-500">{s.why}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleDone(s.id)}
                        className={`h-10 px-4 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                          done ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {done ? 'Done' : 'Todo'}
                      </button>
                    </div>

                    <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                      {s.refs.map((r) => (
                        <div key={`${s.id}:${r.path}`} className="rounded-2xl border border-slate-100 bg-white p-3">
                          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{r.label}</div>
                          <div className="mt-1 text-[10px] font-mono text-slate-700 break-words">{r.path}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
};


