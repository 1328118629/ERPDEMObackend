import React, { useMemo, useState } from 'react';
import { Badge, Button, Card, SearchInput } from '../../ui/components/SharedUI';

type IntegrationStep = 'STATELOG_ONLY' | 'HYBRID' | 'FULL';
type ProductArea = 'ERP' | 'MES' | 'CRM';

type DomainId =
  | 'sales'
  | 'procurement'
  | 'inventory'
  | 'production'
  | 'finance'
  | 'logistics'
  | 'quality'
  | 'supplier'
  | 'planning'
  | 'customer'
  | 'mdm'
  | 'iam';

type ReferenceDoc = {
  id: string;
  title: string;
  note: string;
  path: string;
};

type ChecklistItem = {
  id: string;
  title: string;
  why: string;
  refs: Array<{ label: string; path: string }>;
};

const UI_TEXT = {
  TITLE: 'Data Model + DDD + Migration Planner',
  SUBTITLE:
    'Browse the real schema sources (Flyway/Prisma/docs) and generate a phased plan to migrate from in-memory repos to backend DB APIs.',
  FILTER: 'Filter',
  FILTER_PLACEHOLDER: 'Filter references and checklist...',
  SOURCES: 'Sources of truth in this repo',
  MIGRATION: 'Migration planner',
  INTEGRATION_STEP: 'Integration step',
  STEP_STATELOG: 'StateLog-only (event store first)',
  STEP_HYBRID: 'Hybrid (StateLog + selected repos)',
  STEP_FULL: 'Full backend (all repos + workflows)',
  PRODUCT_LAYERING: 'ERP / MES / CRM layering',
  PRODUCT_AREA: 'Product area',
  DOMAINS: 'Domains to migrate first',
  GENERATE: 'Generate checklist',
  COPY_PATH: 'Copy path',
  COPIED: 'Copied',
} as const;

function safeCopy(text: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
    return Promise.resolve(false);
  } catch {
    return Promise.resolve(false);
  }
}

export const DataModelDddMigrationPanel: React.FC = () => {
  const [copiedPathAt, setCopiedPathAt] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState('');
  const [step, setStep] = useState<IntegrationStep>('STATELOG_ONLY');
  const [area, setArea] = useState<ProductArea>('ERP');
  const [selectedDomains, setSelectedDomains] = useState<Set<DomainId>>(() => new Set<DomainId>(['sales', 'procurement', 'inventory']));

  const references = useMemo<ReferenceDoc[]>(() => {
    return [
      {
        id: 'arch_root',
        title: 'Architecture Manifesto (root)',
        note: 'Defines the Quad-Model (Master/Business/State/Extension) and layering expectations.',
        path: 'ERPDEMO/ARCHITECTURE.md',
      },
      {
        id: 'arch_scm_core',
        title: 'Architecture Manifesto (scm-core)',
        note: 'Same manifesto, co-located with the plugin-based runtime.',
        path: 'ERPDEMO/nexus-erp---scm-core/ARCHITECTURE.md',
      },
      {
        id: 'biz_overview',
        title: 'Business Logic Overview',
        note: 'Event-driven flows (O2C/P2P/MOM/WMS) and how Finance follows operations via events.',
        path: 'ERPDEMO/nexus-erp---scm-core/BUSINESS_LOGIC_OVERVIEW.md',
      },
      {
        id: 'prisma_schema',
        title: 'Nest backend Prisma schema',
        note: 'Existing DB schema (orders, inventory, finance aggregate, state_logs).',
        path: 'ERPDEMO/backend/prisma/schema.prisma',
      },
      {
        id: 'flyway_v1',
        title: 'Java backend Flyway migration V1',
        note: 'Creates `state_logs` table + indexes + idempotency unique index.',
        path: 'ERPDEMO/backend-java/src/main/resources/db/migration/V1__create_state_logs.sql',
      },
      {
        id: 'flyway_v2',
        title: 'Java backend Flyway migration V2',
        note: 'Ensures `state_logs` exists even if V1 was baselined.',
        path: 'ERPDEMO/backend-java/src/main/resources/db/migration/V2__create_state_logs.sql',
      },
      {
        id: 'state_log_api',
        title: 'Frontend StateLog API client',
        note: 'Frontend best-effort remote persistence; integration point for backend URL + credentials.',
        path: 'ERPDEMO/nexus-erp---scm-core/application/services/StateLogApi.ts',
      },
      {
        id: 'java_state_log_ctrl',
        title: 'Java StateLog controller',
        note: 'GET/POST /api/state-logs (idempotency supported).',
        path: 'ERPDEMO/backend-java/src/main/java/com/nexus/erpbackend/presentation/statelog/StateLogController.java',
      },
    ];
  }, []);

  const domainCards = useMemo(() => {
    const cards: Array<{ id: DomainId; title: string; repoFile: string }> = [
      { id: 'sales', title: 'Sales (O2C)', repoFile: 'ERPDEMO/nexus-erp---scm-core/infrastructure/SalesRepo.ts' },
      { id: 'procurement', title: 'Procurement (P2P)', repoFile: 'ERPDEMO/nexus-erp---scm-core/infrastructure/ProcurementRepo.ts' },
      { id: 'inventory', title: 'Inventory', repoFile: 'ERPDEMO/nexus-erp---scm-core/infrastructure/InventoryRepo.ts' },
      { id: 'production', title: 'Production (MOM)', repoFile: 'ERPDEMO/nexus-erp---scm-core/infrastructure/ProductionRepo.ts' },
      { id: 'finance', title: 'Finance', repoFile: 'ERPDEMO/nexus-erp---scm-core/infrastructure/FinanceRepo.ts' },
      { id: 'logistics', title: 'Logistics', repoFile: 'ERPDEMO/nexus-erp---scm-core/infrastructure/LogisticsRepo.ts' },
      { id: 'quality', title: 'Quality', repoFile: 'ERPDEMO/nexus-erp---scm-core/infrastructure/QualityRepo.ts' },
      { id: 'supplier', title: 'Supplier', repoFile: 'ERPDEMO/nexus-erp---scm-core/infrastructure/SupplierRepo.ts' },
      { id: 'planning', title: 'Planning', repoFile: 'ERPDEMO/nexus-erp---scm-core/infrastructure/PlanningRepo.ts' },
      { id: 'customer', title: 'Customer', repoFile: 'ERPDEMO/nexus-erp---scm-core/infrastructure/CustomerRepo.ts' },
      { id: 'mdm', title: 'MDM', repoFile: 'ERPDEMO/nexus-erp---scm-core/infrastructure/MdmRepo.ts' },
      { id: 'iam', title: 'IAM', repoFile: 'ERPDEMO/nexus-erp---scm-core/infrastructure/IamRepo.ts' },
    ];
    return cards;
  }, []);

  const layeringChecklist = useMemo(() => {
    // "Optimize DDD" means making boundaries explicit, not rewriting everything.
    if (area === 'ERP') {
      return [
        { id: 'erp_ctx', title: 'Bounded contexts for ERP', note: 'Sales, Procurement, Inventory, Finance, Planning. Keep shared kernel minimal.' },
        { id: 'erp_acl', title: 'Anti-corruption layer (ACL)', note: 'When integrating with MES/WMS/3PL, do not leak their models into ERP domain.' },
        { id: 'erp_reporting', title: 'Read model separation', note: 'Operational reporting/search should be read-models, not aggregate roots.' },
      ];
    }
    if (area === 'MES') {
      return [
        { id: 'mes_ctx', title: 'Bounded contexts for MES', note: 'Work orders, routing, station execution, quality gates, time tracking.' },
        { id: 'mes_id', title: 'Execution identity model', note: 'StationId/OperatorId/BatchId should not reuse ERP document IDs blindly.' },
        { id: 'mes_events', title: 'Event contracts', note: 'Publish execution events that ERP consumes (WIP moved, scrap, completion).' },
      ];
    }
    return [
      { id: 'crm_ctx', title: 'Bounded contexts for CRM', note: 'Leads, opportunities, accounts, activities. CRM cadence differs from ERP doc flow.' },
      { id: 'crm_acl', title: 'CRM↔ERP integration boundary', note: 'Order creation is a handoff; do not treat CRM entities as ERP aggregates.' },
      { id: 'crm_privacy', title: 'Privacy boundary', note: 'CRM tends to hold personal data; enforce stricter access + retention.' },
    ];
  }, [area]);

  const migrationChecklist = useMemo<ChecklistItem[]>(() => {
    const domains = Array.from(selectedDomains);
    const picks = domains.length > 0 ? domains : (['sales', 'procurement', 'inventory'] as DomainId[]);

    const base: ChecklistItem[] = [
      {
        id: 'stl_contract',
        title: 'Freeze StateLog write contract (idempotencyKey required for commands)',
        why: 'StateLog is the cross-domain spine; stable contracts prevent churn when repos move to DB.',
        refs: [
          { label: 'StateLogApi (frontend)', path: 'ERPDEMO/nexus-erp---scm-core/application/services/StateLogApi.ts' },
          { label: 'Java StateLogRequest/Controller', path: 'ERPDEMO/backend-java/src/main/java/com/nexus/erpbackend/presentation/statelog/StateLogRequest.java' },
          { label: 'Flyway state_logs', path: 'ERPDEMO/backend-java/src/main/resources/db/migration/V1__create_state_logs.sql' },
        ],
      },
      {
        id: 'stl_retention',
        title: 'Decide retention + indexing strategy for StateLog',
        why: 'Trace Center and audits depend on fast reads; retention prevents DB bloat.',
        refs: [
          { label: 'Flyway indexes', path: 'ERPDEMO/backend-java/src/main/resources/db/migration/V1__create_state_logs.sql' },
          { label: 'Architecture manifesto', path: 'ERPDEMO/ARCHITECTURE.md' },
        ],
      },
    ];

    const hybrid: ChecklistItem[] =
      step === 'STATELOG_ONLY'
        ? []
        : [
            {
              id: 'hybrid_pick',
              title: `Select first repos to migrate: ${picks.join(', ')}`,
              why: 'Start with flows that unblock go-live: O2C/P2P/Inventory. Move one repo at a time to reduce risk.',
              refs: picks.map((d) => {
                const repo = domainCards.find((x) => x.id === d)?.repoFile || 'ERPDEMO/nexus-erp---scm-core/infrastructure';
                return { label: `${d} repo`, path: repo };
              }),
            },
            {
              id: 'hybrid_read_api',
              title: 'Introduce read APIs for migrated repos (query + by-id for FocusContext deep links)',
              why: 'The UI can remain plugin-based while the source of truth moves backend-side.',
              refs: [
                { label: 'FocusContext', path: 'ERPDEMO/nexus-erp---scm-core/ui/interaction/FocusContext.ts' },
                { label: 'Trace Center', path: 'ERPDEMO/nexus-erp---scm-core/plugins/explorer/TraceCenterPlugin.tsx' },
              ],
            },
            {
              id: 'hybrid_write_flow',
              title: 'Make commands “event-first”: write StateLog, then project/commit domain state',
              why: 'Prevents double-write ambiguity and keeps causal tracing accurate across ERP/MES/CRM.',
              refs: [
                { label: 'CausalEngine', path: 'ERPDEMO/nexus-erp---scm-core/core/CausalEngine.ts' },
                { label: 'Business logic overview', path: 'ERPDEMO/nexus-erp---scm-core/BUSINESS_LOGIC_OVERVIEW.md' },
              ],
            },
          ];

    const full: ChecklistItem[] =
      step !== 'FULL'
        ? []
        : [
            {
              id: 'full_auth',
              title: 'Enforce auth/RBAC in backend as source of truth',
              why: 'UI-only permission checks do not meet real go-live expectations (especially CRM privacy).',
              refs: [{ label: 'IamService', path: 'ERPDEMO/nexus-erp---scm-core/application/IamService.ts' }],
            },
            {
              id: 'full_workflow',
              title: 'Add workflow/approval engine boundaries (ERP approvals vs MES execution vs CRM selling)',
              why: 'A single global workflow model usually becomes a God object; keep per-context policies.',
              refs: [{ label: 'Architecture manifesto', path: 'ERPDEMO/ARCHITECTURE.md' }],
            },
          ];

    return [...base, ...hybrid, ...full];
  }, [domainCards, selectedDomains, step]);

  const filteredRefs = useMemo(() => {
    const q = String(filter || '').trim().toLowerCase();
    if (!q) return references;
    return references.filter((r) => `${r.title} ${r.note} ${r.path}`.toLowerCase().includes(q));
  }, [filter, references]);

  const filteredChecklist = useMemo(() => {
    const q = String(filter || '').trim().toLowerCase();
    if (!q) return migrationChecklist;
    return migrationChecklist.filter((c) => `${c.title} ${c.why} ${c.refs.map((r) => r.path).join(' ')}`.toLowerCase().includes(q));
  }, [filter, migrationChecklist]);

  return (
    <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-black text-slate-900 uppercase tracking-widest">{UI_TEXT.TITLE}</div>
          <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.SUBTITLE}</div>
        </div>
        <div className="flex items-center gap-2">
          <Badge status="PLANNING" size="sm" />
          <Badge status={step === 'STATELOG_ONLY' ? 'EVENT_STORE' : step === 'HYBRID' ? 'HYBRID' : 'FULL'} size="sm" />
        </div>
      </div>

      <div className="mt-5">
        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.FILTER}</div>
        <SearchInput value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={UI_TEXT.FILTER_PLACEHOLDER} />
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.SOURCES}</div>
            <div className="mt-3 space-y-2">
              {filteredRefs.map((r) => (
                <div key={r.id} className="rounded-2xl border border-slate-100 bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[10px] font-black text-slate-900">{r.title}</div>
                      <div className="mt-1 text-[11px] font-bold text-slate-500">{r.note}</div>
                      <div className="mt-2 text-[10px] font-mono text-slate-700 break-words">{r.path}</div>
                    </div>
                    <Button
                      variant="outline"
                      className="h-9 px-3 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
                      onClick={async () => {
                        const ok = await safeCopy(r.path);
                        if (ok) setCopiedPathAt((p) => ({ ...p, [r.id]: Date.now() }));
                      }}
                    >
                      {copiedPathAt[r.id] && Date.now() - copiedPathAt[r.id] < 1200 ? UI_TEXT.COPIED : UI_TEXT.COPY_PATH}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.PRODUCT_LAYERING}</div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {(['ERP', 'MES', 'CRM'] as ProductArea[]).map((x) => (
                <button
                  key={x}
                  type="button"
                  onClick={() => setArea(x)}
                  className={`h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                    area === x ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {x}
                </button>
              ))}
            </div>
            <div className="mt-3 space-y-2">
              {layeringChecklist.map((x) => (
                <div key={x.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-3">
                  <div className="text-[10px] font-black text-slate-900">{x.title}</div>
                  <div className="mt-1 text-[11px] font-bold text-slate-500">{x.note}</div>
                </div>
              ))}
          </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.MIGRATION}</div>
            <div className="mt-3">
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.INTEGRATION_STEP}</div>
              <select
                value={step}
                onChange={(e) => setStep(e.target.value as IntegrationStep)}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
              >
                <option value="STATELOG_ONLY">{UI_TEXT.STEP_STATELOG}</option>
                <option value="HYBRID">{UI_TEXT.STEP_HYBRID}</option>
                <option value="FULL">{UI_TEXT.STEP_FULL}</option>
              </select>
            </div>

            <div className="mt-4">
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.DOMAINS}</div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {domainCards.map((d) => {
                  const checked = selectedDomains.has(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() =>
                        setSelectedDomains((prev) => {
                          const next = new Set(prev);
                          if (next.has(d.id)) next.delete(d.id);
                          else next.add(d.id);
                          return next;
                        })
                      }
                      className={`h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                        checked ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                      }`}
                      title={d.repoFile}
                    >
                      {d.id}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.GENERATE}</div>
              <div className="text-[10px] font-mono text-slate-400">{filteredChecklist.length} items</div>
            </div>
            <div className="mt-3 space-y-3">
              {filteredChecklist.map((c) => (
                <div key={c.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                  <div className="text-[10px] font-black text-slate-900">{c.title}</div>
                  <div className="mt-2 text-[11px] font-bold text-slate-500">{c.why}</div>
                  <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                    {c.refs.map((r) => (
                      <div key={`${c.id}:${r.path}`} className="rounded-2xl border border-slate-100 bg-white p-3">
                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{r.label}</div>
                        <div className="mt-1 text-[10px] font-mono text-slate-700 break-words">{r.path}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
};





















