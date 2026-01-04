import React, { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card } from '../../ui/components/SharedUI';

type StateLogStatus = 'SUGGESTED' | 'PENDING' | 'COMMITTED' | 'REJECTED' | 'EXCEPTION';

type CrossDomainReadPolicy = 'COORDINATOR_ONLY' | 'READ_MODEL_ONLY' | 'DIRECT_READ_ALLOWED_FOR_QUERIES';
type CrossDomainWritePolicy = 'EVENT_FIRST' | 'STATE_FIRST';

type PendingPolicyDecision = 'AUTO_COMMIT' | 'REQUIRE_APPROVAL' | 'ASYNC_CONFIRM' | 'NOTIFY_ONLY';

type SupplierTier = 'Tier S' | 'Tier A' | 'Tier B' | 'Tier C';
type CustomerTier = 'VIP' | 'STANDARD' | 'RISK';
type ProcurementChannel = 'EXTERNAL' | 'INTRA_GROUP' | 'INTERNAL';

type PendingPolicyRule = {
  id: string;
  enabled: boolean;
  /**
   * Simple matching for now: exact eventType or prefix match.
   * Example: eventTypePrefix="OrderApproved" matches "OrderApproved@v1".
   */
  eventTypeExact?: string;
  eventTypePrefix?: string;
  domainId?: string;
  procurementChannelIn?: ProcurementChannel[];
  supplierTierIn?: SupplierTier[];
  customerTierIn?: CustomerTier[];
  supplierRiskWarningOnly?: boolean;
  /**
   * Optional weighted risk score threshold (0..1).
   * This helps avoid brittle “industry hardcoding” and supports “bad debt loops” by tuning weights.
   */
  minRiskScoreGte?: number;
  /**
   * Progressive governance thresholds.
   * If set, the rule only matches when the incoming signal crosses the threshold.
   *
   * surpriseValue is expected to be 0..1 (higher = more unexpected).
   * amountCny is the absolute money impact (or proxy) for the operation.
   * absQty is an optional proxy for physical magnitude.
   */
  minSurpriseGte?: number;
  minAbsAmountCnyGte?: number;
  minAbsQtyGte?: number;
  /**
   * Initial status to use when emitting the StateLog.
   */
  initialStatus: StateLogStatus;
  /**
   * How this event should move out of PENDING (when initialStatus is PENDING).
   */
  pendingDecision: PendingPolicyDecision;
  rationale: string;
};

type StateLogContractV1 = {
  version: 1;
  statuses: Array<{ id: StateLogStatus; meaning: string; terminal: boolean }>;
  allowedTransitions: Array<{ from: StateLogStatus; to: StateLogStatus; rationale: string }>;
  pendingPolicy: {
    mode: 'MIXED';
    rules: PendingPolicyRule[];
  };
  crossDomain: {
    readPolicy: CrossDomainReadPolicy;
    writePolicy: CrossDomainWritePolicy;
    notes: string[];
  };
  updatedAtIso: string;
};

const STORAGE_KEY = 'nexus:erp_audit:statelog_contract:v1';

const UI_TEXT = {
  TITLE: 'StateLog Contract (Status + Cross-Domain Policy)',
  SUBTITLE:
    'Freeze the status boundary and agree on cross-domain calling style. This reduces integration churn as ERP/MES/CRM grow.',
  STATUS_BOUNDARY: 'Status boundary',
  TRANSITIONS: 'Allowed transitions',
  PENDING_POLICY: 'PENDING policy (enterprise mixed-mode)',
  PENDING_POLICY_SUBTITLE:
    'Define which events require approvals (PENDING), which auto-commit, and which are async-confirmed. This is the key to multi-team collaboration.',
  CROSS_DOMAIN: 'Cross-domain calling policy',
  READ_POLICY: 'Read policy',
  WRITE_POLICY: 'Write policy',
  PRESETS: 'Presets',
  PRESET_VIRTUAL_PHYSICAL: 'Virtual auto-commit + Physical/Finance approval',
  PRESET_STRICT_GOV: 'Strict governance (more approvals)',
  ADD_RULE: 'Add rule',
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

function clampNumber(n: unknown, min: number, max: number): number {
  const x = Number(n);
  if (!Number.isFinite(x)) return min;
  return Math.max(min, Math.min(max, x));
}

function normalizePrefix(s: unknown): string {
  return String(s ?? '').trim();
}

type PolicySample = {
  eventType: string;
  domainId: string;
  surpriseValue?: number;
  amountCny?: number;
  absQty?: number;
  procurementChannel?: ProcurementChannel;
  supplierTier?: SupplierTier;
  customerTier?: CustomerTier;
  supplierRiskWarning?: boolean;
  riskScore?: number;
};

function matchesRule(rule: PendingPolicyRule, sample: PolicySample): boolean {
  if (!rule.enabled) return false;
  const eventType = normalizePrefix(sample.eventType);
  const domainId = normalizePrefix(sample.domainId);

  if (rule.domainId && normalizePrefix(rule.domainId) !== domainId) return false;
  if (rule.eventTypeExact && normalizePrefix(rule.eventTypeExact) !== eventType) return false;
  if (rule.eventTypePrefix && !eventType.startsWith(normalizePrefix(rule.eventTypePrefix))) return false;

  if (rule.procurementChannelIn && rule.procurementChannelIn.length > 0) {
    if (!sample.procurementChannel || !rule.procurementChannelIn.includes(sample.procurementChannel)) return false;
  }
  if (rule.supplierTierIn && rule.supplierTierIn.length > 0) {
    if (!sample.supplierTier || !rule.supplierTierIn.includes(sample.supplierTier)) return false;
  }
  if (rule.customerTierIn && rule.customerTierIn.length > 0) {
    if (!sample.customerTier || !rule.customerTierIn.includes(sample.customerTier)) return false;
  }
  if (rule.supplierRiskWarningOnly) {
    if (!sample.supplierRiskWarning) return false;
  }
  if (typeof rule.minRiskScoreGte === 'number' && Number.isFinite(rule.minRiskScoreGte)) {
    const rs = Number(sample.riskScore);
    if (!Number.isFinite(rs) || rs < rule.minRiskScoreGte) return false;
  }

  const surpriseValue = Number(sample.surpriseValue);
  const amountCny = Math.abs(Number(sample.amountCny));
  const absQty = Math.abs(Number(sample.absQty));

  if (typeof rule.minSurpriseGte === 'number' && Number.isFinite(rule.minSurpriseGte)) {
    if (!Number.isFinite(surpriseValue) || surpriseValue < rule.minSurpriseGte) return false;
  }
  if (typeof rule.minAbsAmountCnyGte === 'number' && Number.isFinite(rule.minAbsAmountCnyGte)) {
    if (!Number.isFinite(amountCny) || amountCny < rule.minAbsAmountCnyGte) return false;
  }
  if (typeof rule.minAbsQtyGte === 'number' && Number.isFinite(rule.minAbsQtyGte)) {
    if (!Number.isFinite(absQty) || absQty < rule.minAbsQtyGte) return false;
  }

  return true;
}

function evaluatePolicy(rules: PendingPolicyRule[], sample: PolicySample): { rule?: PendingPolicyRule; initialStatus: StateLogStatus; pendingDecision: PendingPolicyDecision } {
  for (const r of rules) {
    if (matchesRule(r, sample)) return { rule: r, initialStatus: r.initialStatus, pendingDecision: r.pendingDecision };
  }
  // Hard fallback: safe default.
  return { initialStatus: 'COMMITTED', pendingDecision: 'AUTO_COMMIT' };
}

function supplierTierScore(tier: SupplierTier | undefined): number {
  if (!tier) return 0.4;
  if (tier === 'Tier S') return 0.1;
  if (tier === 'Tier A') return 0.25;
  if (tier === 'Tier B') return 0.5;
  return 0.8; // Tier C
}

function normalizeAmountScore(amountCny: number): number {
  const a = Math.abs(Number(amountCny));
  if (!Number.isFinite(a)) return 0;
  // Saturate around 50k CNY by default.
  return clampNumber(a / 50000, 0, 1);
}

function normalizePaymentTermScore(days: number): number {
  const d = Math.abs(Number(days));
  if (!Number.isFinite(d)) return 0.2;
  // 90+ days is considered high risk in many industries; saturate there.
  return clampNumber(d / 90, 0, 1);
}

function computeRiskScore(params: { paymentTermDays: number; supplierTier?: SupplierTier; amountCny: number; weights: { term: number; tier: number; amount: number } }): number {
  const wSum = Math.max(0.0001, params.weights.term + params.weights.tier + params.weights.amount);
  const wTerm = params.weights.term / wSum;
  const wTier = params.weights.tier / wSum;
  const wAmt = params.weights.amount / wSum;
  const term = normalizePaymentTermScore(params.paymentTermDays);
  const tier = supplierTierScore(params.supplierTier);
  const amt = normalizeAmountScore(params.amountCny);
  return clampNumber(term * wTerm + tier * wTier + amt * wAmt, 0, 1);
}

function defaultContract(): StateLogContractV1 {
  return {
    version: 1,
    statuses: [
      { id: 'SUGGESTED', meaning: 'A recommendation exists, not executed (no side effects applied).', terminal: false },
      { id: 'PENDING', meaning: 'Accepted for execution but not finalized (e.g., approvals, async processing).', terminal: false },
      { id: 'COMMITTED', meaning: 'Finalized. Side effects are applied and auditable.', terminal: true },
      { id: 'REJECTED', meaning: 'Explicitly rejected (policy, validation, or human decision).', terminal: true },
      { id: 'EXCEPTION', meaning: 'Execution failed (requires manual review or retry policy).', terminal: true },
    ],
    allowedTransitions: [
      { from: 'SUGGESTED', to: 'PENDING', rationale: 'Human or policy accepts the recommendation.' },
      { from: 'SUGGESTED', to: 'REJECTED', rationale: 'Human or policy rejects the recommendation.' },
      { from: 'PENDING', to: 'COMMITTED', rationale: 'Execution succeeds and is finalized.' },
      { from: 'PENDING', to: 'REJECTED', rationale: 'Approval failed or validation rejects.' },
      { from: 'PENDING', to: 'EXCEPTION', rationale: 'Execution failed (timeout, infra, invariant break).' },
    ],
    pendingPolicy: {
      mode: 'MIXED',
      rules: [
        {
          id: 'enterprise_finance_approval',
          enabled: true,
          eventTypePrefix: 'Finance',
          initialStatus: 'PENDING',
          pendingDecision: 'REQUIRE_APPROVAL',
          rationale: 'Finance-impacting events should be reviewable and auditable before committing.',
        },
        {
          id: 'enterprise_order_approve',
          enabled: true,
          eventTypePrefix: 'OrderApproved',
          initialStatus: 'PENDING',
          pendingDecision: 'REQUIRE_APPROVAL',
          rationale: 'Order approval is a governance boundary in large orgs.',
        },
        {
          id: 'enterprise_stock_adjust',
          enabled: true,
          eventTypePrefix: 'PhysicalStockAdjusted',
          initialStatus: 'PENDING',
          pendingDecision: 'ASYNC_CONFIRM',
          rationale: 'High-frequency ops can be async-confirmed (WMS/MES reconciliation) to reduce human bottlenecks.',
        },
        {
          id: 'enterprise_default_commit',
          enabled: true,
          initialStatus: 'COMMITTED',
          pendingDecision: 'AUTO_COMMIT',
          rationale: 'Default: operational signals commit immediately unless a rule overrides it.',
        },
      ],
    },
    crossDomain: {
      readPolicy: 'READ_MODEL_ONLY',
      writePolicy: 'EVENT_FIRST',
      notes: [
        'Domain Services must not reach into other domains’ repositories directly.',
        'Cross-domain orchestration belongs in Application Coordinators.',
        'If a domain needs other-domain data, prefer a read model / query service, not aggregate internals.',
      ],
    },
    updatedAtIso: new Date().toISOString(),
  };
}

export const StateLogContractPanel: React.FC = () => {
  const [copiedAt, setCopiedAt] = useState<number | null>(null);
  const [state, setState] = useState<StateLogContractV1>(() => {
    const raw = safeGetStorage(STORAGE_KEY);
    if (!raw) return defaultContract();
    try {
      const parsed = JSON.parse(raw) as StateLogContractV1;
      if (parsed?.version !== 1) return defaultContract();
      return parsed;
    } catch {
      return defaultContract();
    }
  });

  useEffect(() => {
    safeSetStorage(STORAGE_KEY, safeJson(state));
  }, [state]);

  const exported = useMemo(() => ({ ...state, updatedAtIso: new Date().toISOString() }), [state]);

  const copyLabel = useMemo(() => {
    if (!copiedAt) return UI_TEXT.COPY;
    if (Date.now() - copiedAt < 1500) return UI_TEXT.COPIED;
    return UI_TEXT.COPY;
  }, [copiedAt]);

  const applyPresetVirtualPhysical = () => {
    const rules: PendingPolicyRule[] = [
      // --- Physical / finance (require review or async confirmation) ---
      // Finance-like: high amount or high surprise requires approvals.
      {
        id: 'preset_payment_large_requires_approval',
        enabled: true,
        eventTypePrefix: 'ProcurementPaymentReleased',
        initialStatus: 'PENDING',
        pendingDecision: 'REQUIRE_APPROVAL',
        minAbsAmountCnyGte: 30000,
        rationale: 'Large payments are high-risk; require approval before committing.',
      },
      {
        id: 'preset_payment_surprise_requires_approval',
        enabled: true,
        eventTypePrefix: 'ProcurementPaymentReleased',
        initialStatus: 'COMMITTED',
        pendingDecision: 'NOTIFY_ONLY',
        minSurpriseGte: 0.6,
        rationale: 'Unexpected payments must be recorded/notified, but should not block routine operations.',
      },
      {
        id: 'preset_invoice_surprise_requires_approval',
        enabled: true,
        eventTypePrefix: 'InvoiceReceived',
        initialStatus: 'COMMITTED',
        pendingDecision: 'NOTIFY_ONLY',
        minSurpriseGte: 0.6,
        rationale: 'Unexpected invoices should trigger audit/notification without stopping the flow.',
      },
      {
        id: 'preset_ar_tickets_require_approval',
        enabled: true,
        eventTypePrefix: 'ArbitrationTicket',
        initialStatus: 'PENDING',
        pendingDecision: 'REQUIRE_APPROVAL',
        rationale: 'Arbitration implies discrepancy or risk; require a human decision.',
      },
      // Physical: stock adjustments are usually async-confirmed, but surprises/large deltas require approval.
      {
        id: 'preset_stock_adjust_large_requires_approval',
        enabled: true,
        eventTypePrefix: 'PhysicalStockAdjusted',
        supplierTierIn: ['Tier S'],
        customerTierIn: ['VIP'],
        initialStatus: 'PENDING',
        pendingDecision: 'REQUIRE_APPROVAL',
        minAbsAmountCnyGte: 20000,
        rationale: 'For Tier S supplier + VIP customer, large physical movements require approval.',
      },
      {
        id: 'preset_stock_adjust_surprise_requires_approval',
        enabled: true,
        eventTypePrefix: 'PhysicalStockAdjusted',
        initialStatus: 'COMMITTED',
        pendingDecision: 'NOTIFY_ONLY',
        minSurpriseGte: 0.6,
        rationale: 'High-surprise physical movements must be recorded/notified, but should not block warehouse execution.',
      },
      {
        id: 'preset_stock_adjust_normal_async_confirm',
        enabled: true,
        eventTypePrefix: 'PhysicalStockAdjusted',
        initialStatus: 'PENDING',
        pendingDecision: 'ASYNC_CONFIRM',
        rationale: 'Normal physical stock changes should reconcile with WMS/MES; confirm asynchronously to avoid bottlenecks.',
      },
      // Production material issue: small & expected can go async, big or surprising requires approval.
      {
        id: 'preset_material_issue_large_requires_approval',
        enabled: true,
        eventTypePrefix: 'MaterialsIssuedToMo',
        initialStatus: 'PENDING',
        pendingDecision: 'REQUIRE_APPROVAL',
        supplierRiskWarningOnly: true,
        minAbsAmountCnyGte: 15000,
        rationale: 'Large material issues from risk-warning suppliers require approval (progressive governance).',
      },
      {
        id: 'preset_material_issue_surprise_requires_approval',
        enabled: true,
        eventTypePrefix: 'MaterialsIssuedToMo',
        initialStatus: 'COMMITTED',
        pendingDecision: 'NOTIFY_ONLY',
        minSurpriseGte: 0.6,
        rationale: 'Surprising material issues should be recorded/notified without stopping execution.',
      },
      {
        id: 'preset_material_issue_normal_async_confirm',
        enabled: true,
        eventTypePrefix: 'MaterialsIssuedToMo',
        initialStatus: 'PENDING',
        pendingDecision: 'ASYNC_CONFIRM',
        rationale: 'Normal material issues can be confirmed asynchronously to keep execution flowing.',
      },
      // --- Virtual / planning / master data (auto-commit) ---
      {
        id: 'preset_virtual_sku_auto_commit',
        enabled: true,
        domainId: 'SKU',
        initialStatus: 'COMMITTED',
        pendingDecision: 'AUTO_COMMIT',
        rationale: 'Virtual SKU registration is a master-data action (no physical movement).',
      },
      {
        id: 'preset_virtual_order_planning_auto_commit',
        enabled: true,
        eventTypePrefix: 'OrderMaterialPrePlanGenerated',
        initialStatus: 'COMMITTED',
        pendingDecision: 'AUTO_COMMIT',
        rationale: 'Planning outputs are virtual; commit immediately for collaboration.',
      },
      {
        id: 'preset_virtual_lead_time_auto_commit',
        enabled: true,
        eventTypePrefix: 'OrderLeadTimeEstimated',
        initialStatus: 'COMMITTED',
        pendingDecision: 'AUTO_COMMIT',
        rationale: 'Lead time estimates are virtual; commit immediately.',
      },
      {
        id: 'preset_virtual_mrp_auto_commit',
        enabled: true,
        eventTypePrefix: 'Mrp',
        initialStatus: 'COMMITTED',
        pendingDecision: 'AUTO_COMMIT',
        rationale: 'MRP runs produce virtual plans/requirements; commit immediately.',
      },
      {
        id: 'preset_virtual_aps_auto_commit',
        enabled: true,
        eventTypePrefix: 'Aps',
        initialStatus: 'COMMITTED',
        pendingDecision: 'AUTO_COMMIT',
        rationale: 'APS/scheduling runs are virtual until execution starts; commit immediately.',
      },
      {
        id: 'preset_virtual_production_schedule_auto_commit',
        enabled: true,
        eventTypePrefix: 'ProductionScheduled',
        initialStatus: 'COMMITTED',
        pendingDecision: 'AUTO_COMMIT',
        rationale: 'Scheduling is virtual; execution events are handled separately.',
      },
      // --- Default ---
      {
        id: 'preset_default_commit',
        enabled: true,
        initialStatus: 'COMMITTED',
        pendingDecision: 'AUTO_COMMIT',
        rationale: 'Default: commit unless a stricter rule overrides it.',
      },
    ];

    setState((p) => ({
      ...p,
      pendingPolicy: { mode: 'MIXED', rules },
      crossDomain: { ...p.crossDomain, readPolicy: 'READ_MODEL_ONLY', writePolicy: 'EVENT_FIRST' },
      updatedAtIso: new Date().toISOString(),
    }));
  };

  const applyPresetStrictGovernance = () => {
    const rules: PendingPolicyRule[] = [
      {
        id: 'strict_any_finance_requires_approval',
        enabled: true,
        eventTypePrefix: 'Finance',
        initialStatus: 'PENDING',
        pendingDecision: 'REQUIRE_APPROVAL',
        rationale: 'All finance-related events require approvals.',
      },
      {
        id: 'strict_any_order_approval_requires_approval',
        enabled: true,
        eventTypePrefix: 'OrderApproved',
        initialStatus: 'PENDING',
        pendingDecision: 'REQUIRE_APPROVAL',
        rationale: 'Order approvals are a governance boundary.',
      },
      {
        id: 'strict_any_stock_adjust_requires_approval',
        enabled: true,
        eventTypePrefix: 'PhysicalStockAdjusted',
        initialStatus: 'PENDING',
        pendingDecision: 'REQUIRE_APPROVAL',
        rationale: 'All physical stock adjustments require approval (strict mode).',
      },
      {
        id: 'strict_default_commit',
        enabled: true,
        initialStatus: 'COMMITTED',
        pendingDecision: 'AUTO_COMMIT',
        rationale: 'Default: commit when not matched by stricter rules.',
      },
    ];
    setState((p) => ({
      ...p,
      pendingPolicy: { mode: 'MIXED', rules },
      crossDomain: { ...p.crossDomain, readPolicy: 'READ_MODEL_ONLY', writePolicy: 'EVENT_FIRST' },
      updatedAtIso: new Date().toISOString(),
    }));
  };

  const [simEventType, setSimEventType] = useState('PhysicalStockAdjusted@v1');
  const [simDomainId, setSimDomainId] = useState('INVENTORY');
  const [simSurprise, setSimSurprise] = useState('0.2');
  const [simAmountCny, setSimAmountCny] = useState('1200');
  const [simAbsQty, setSimAbsQty] = useState('10');
  const [simProcurementChannel, setSimProcurementChannel] = useState<ProcurementChannel>('EXTERNAL');
  const [simSupplierTier, setSimSupplierTier] = useState<SupplierTier>('Tier A');
  const [simCustomerTier, setSimCustomerTier] = useState<CustomerTier>('STANDARD');
  const [simSupplierRiskWarning, setSimSupplierRiskWarning] = useState(false);
  const [simPaymentTermDays, setSimPaymentTermDays] = useState('30');
  const [riskWTerm, setRiskWTerm] = useState('0.5');
  const [riskWTier, setRiskWTier] = useState('0.3');
  const [riskWAmt, setRiskWAmt] = useState('0.2');
  const [riskWarnThreshold, setRiskWarnThreshold] = useState('0.65');

  const simResult = useMemo(() => {
    const weights = {
      term: clampNumber(riskWTerm, 0, 10),
      tier: clampNumber(riskWTier, 0, 10),
      amount: clampNumber(riskWAmt, 0, 10),
    };
    const riskScore = computeRiskScore({
      paymentTermDays: clampNumber(simPaymentTermDays, 0, 3650),
      supplierTier: simSupplierTier,
      amountCny: clampNumber(simAmountCny, 0, 1_000_000_000),
      weights,
    });
    const riskWarn = simSupplierRiskWarning || riskScore >= clampNumber(riskWarnThreshold, 0, 1);

    const sample: PolicySample = {
      eventType: simEventType,
      domainId: simDomainId,
      surpriseValue: clampNumber(simSurprise, 0, 1),
      amountCny: clampNumber(simAmountCny, 0, 1_000_000_000),
      absQty: clampNumber(simAbsQty, 0, 1_000_000_000),
      procurementChannel: simProcurementChannel,
      supplierTier: simSupplierTier,
      customerTier: simCustomerTier,
      supplierRiskWarning: riskWarn,
      riskScore,
    };
    return evaluatePolicy(state.pendingPolicy.rules, sample);
  }, [
    riskWAmt,
    riskWTerm,
    riskWTier,
    riskWarnThreshold,
    simAbsQty,
    simAmountCny,
    simCustomerTier,
    simDomainId,
    simEventType,
    simPaymentTermDays,
    simProcurementChannel,
    simSupplierRiskWarning,
    simSupplierTier,
    simSurprise,
    state.pendingPolicy.rules,
  ]);

  return (
    <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-black text-slate-900 uppercase tracking-widest">{UI_TEXT.TITLE}</div>
          <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.SUBTITLE}</div>
        </div>
        <Badge status="PLANNING" size="sm" />
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.STATUS_BOUNDARY}</div>
            <div className="mt-3 space-y-2">
              {state.statuses.map((s) => (
                <div key={s.id} className="rounded-2xl border border-slate-100 bg-white p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-[10px] font-black text-slate-900">{s.id}</div>
                    <Badge status={s.terminal ? 'OK' : 'PARTIAL'} size="sm" />
                  </div>
                  <div className="mt-2 text-[11px] font-bold text-slate-600">{s.meaning}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.TRANSITIONS}</div>
            <div className="mt-3 space-y-2">
              {state.allowedTransitions.map((t, idx) => (
                <div key={`${t.from}:${t.to}:${idx}`} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                  <div className="text-[10px] font-black text-slate-900">
                    <span className="font-mono">{t.from}</span> → <span className="font-mono">{t.to}</span>
                  </div>
                  <div className="mt-2 text-[11px] font-bold text-slate-500">{t.rationale}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.PENDING_POLICY}</div>
                <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.PENDING_POLICY_SUBTITLE}</div>
              </div>
              <Button
                variant="outline"
                className="h-10 px-4 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
                onClick={() =>
                  setState((p) => ({
                    ...p,
                    pendingPolicy: {
                      ...p.pendingPolicy,
                      rules: [
                        ...p.pendingPolicy.rules,
                        {
                          id: newId('rule'),
                          enabled: true,
                          initialStatus: 'PENDING',
                          pendingDecision: 'REQUIRE_APPROVAL',
                          rationale: 'New rule',
                        },
                      ],
                    },
                    updatedAtIso: new Date().toISOString(),
                  }))
                }
              >
                {UI_TEXT.ADD_RULE}
              </Button>
            </div>

            <div className="mt-3 rounded-2xl border border-slate-100 bg-white p-4">
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.PRESETS}</div>
              <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={applyPresetVirtualPhysical}
                  className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border bg-white text-slate-700 border-slate-200 hover:border-slate-900 hover:text-slate-900 transition-colors"
                >
                  {UI_TEXT.PRESET_VIRTUAL_PHYSICAL}
                </button>
                <button
                  type="button"
                  onClick={applyPresetStrictGovernance}
                  className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border bg-white text-slate-700 border-slate-200 hover:border-slate-900 hover:text-slate-900 transition-colors"
                >
                  {UI_TEXT.PRESET_STRICT_GOV}
                </button>
              </div>
            </div>

            <div className="mt-3 space-y-3">
              {state.pendingPolicy.rules.map((r) => (
                <div key={r.id} className="rounded-2xl border border-slate-100 bg-white p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-[10px] font-mono text-slate-400">{r.id}</div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setState((p) => ({
                            ...p,
                            pendingPolicy: { ...p.pendingPolicy, rules: p.pendingPolicy.rules.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)) },
                            updatedAtIso: new Date().toISOString(),
                          }))
                        }
                        className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                          r.enabled ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                        }`}
                        title="Toggle rule"
                      >
                        {r.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setState((p) => ({
                            ...p,
                            pendingPolicy: { ...p.pendingPolicy, rules: p.pendingPolicy.rules.filter((x) => x.id !== r.id) },
                            updatedAtIso: new Date().toISOString(),
                          }))
                        }
                        className="px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border bg-white text-rose-600 border-rose-200 hover:border-rose-500"
                        title="Remove rule"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2">
                    <input
                      value={r.domainId || ''}
                      onChange={(e) =>
                        setState((p) => ({
                          ...p,
                          pendingPolicy: { ...p.pendingPolicy, rules: p.pendingPolicy.rules.map((x) => (x.id === r.id ? { ...x, domainId: e.target.value || undefined } : x)) },
                          updatedAtIso: new Date().toISOString(),
                        }))
                      }
                      placeholder="domainId (optional)"
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                    />
                    <input
                      value={r.eventTypePrefix || ''}
                      onChange={(e) =>
                        setState((p) => ({
                          ...p,
                          pendingPolicy: { ...p.pendingPolicy, rules: p.pendingPolicy.rules.map((x) => (x.id === r.id ? { ...x, eventTypePrefix: e.target.value || undefined } : x)) },
                          updatedAtIso: new Date().toISOString(),
                        }))
                      }
                      placeholder="eventTypePrefix (optional)"
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                    />
                    <input
                      value={r.eventTypeExact || ''}
                      onChange={(e) =>
                        setState((p) => ({
                          ...p,
                          pendingPolicy: { ...p.pendingPolicy, rules: p.pendingPolicy.rules.map((x) => (x.id === r.id ? { ...x, eventTypeExact: e.target.value || undefined } : x)) },
                          updatedAtIso: new Date().toISOString(),
                        }))
                      }
                      placeholder="eventTypeExact (optional)"
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2">
                    <select
                      value={r.supplierTierIn?.[0] || ''}
                      onChange={(e) =>
                        setState((p) => ({
                          ...p,
                          pendingPolicy: {
                            ...p.pendingPolicy,
                            rules: p.pendingPolicy.rules.map((x) =>
                              x.id === r.id ? { ...x, supplierTierIn: e.target.value ? ([e.target.value] as SupplierTier[]) : undefined } : x,
                            ),
                          },
                          updatedAtIso: new Date().toISOString(),
                        }))
                      }
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                      aria-label="Supplier tier"
                    >
                      <option value="">Supplier tier (any)</option>
                      <option value="Tier S">Tier S</option>
                      <option value="Tier A">Tier A</option>
                      <option value="Tier B">Tier B</option>
                      <option value="Tier C">Tier C</option>
                    </select>
                    <select
                      value={r.customerTierIn?.[0] || ''}
                      onChange={(e) =>
                        setState((p) => ({
                          ...p,
                          pendingPolicy: {
                            ...p.pendingPolicy,
                            rules: p.pendingPolicy.rules.map((x) =>
                              x.id === r.id ? { ...x, customerTierIn: e.target.value ? ([e.target.value] as CustomerTier[]) : undefined } : x,
                            ),
                          },
                          updatedAtIso: new Date().toISOString(),
                        }))
                      }
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                      aria-label="Customer tier"
                    >
                      <option value="">Customer tier (any)</option>
                      <option value="VIP">VIP</option>
                      <option value="STANDARD">STANDARD</option>
                      <option value="RISK">RISK</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setState((p) => ({
                          ...p,
                          pendingPolicy: {
                            ...p.pendingPolicy,
                            rules: p.pendingPolicy.rules.map((x) => (x.id === r.id ? { ...x, supplierRiskWarningOnly: !x.supplierRiskWarningOnly } : x)),
                          },
                          updatedAtIso: new Date().toISOString(),
                        }))
                      }
                      className={`h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                        r.supplierRiskWarningOnly ? 'bg-rose-600 text-white border-rose-700' : 'bg-white text-slate-600 border-slate-200'
                      }`}
                      title="Only match risk-warning suppliers"
                    >
                      Risk only
                    </button>
                  </div>

                  <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2">
                    <input
                      value={typeof r.minSurpriseGte === 'number' ? String(r.minSurpriseGte) : ''}
                      onChange={(e) =>
                        setState((p) => ({
                          ...p,
                          pendingPolicy: {
                            ...p.pendingPolicy,
                            rules: p.pendingPolicy.rules.map((x) =>
                              x.id === r.id ? { ...x, minSurpriseGte: e.target.value === '' ? undefined : clampNumber(e.target.value, 0, 1) } : x,
                            ),
                          },
                          updatedAtIso: new Date().toISOString(),
                        }))
                      }
                      placeholder="minSurprise (0..1)"
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                      inputMode="decimal"
                    />
                    <input
                      value={typeof r.minAbsAmountCnyGte === 'number' ? String(r.minAbsAmountCnyGte) : ''}
                      onChange={(e) =>
                        setState((p) => ({
                          ...p,
                          pendingPolicy: {
                            ...p.pendingPolicy,
                            rules: p.pendingPolicy.rules.map((x) =>
                              x.id === r.id ? { ...x, minAbsAmountCnyGte: e.target.value === '' ? undefined : clampNumber(e.target.value, 0, 1_000_000_000) } : x,
                            ),
                          },
                          updatedAtIso: new Date().toISOString(),
                        }))
                      }
                      placeholder="minAbsAmountCny"
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                      inputMode="decimal"
                    />
                    <input
                      value={typeof r.minAbsQtyGte === 'number' ? String(r.minAbsQtyGte) : ''}
                      onChange={(e) =>
                        setState((p) => ({
                          ...p,
                          pendingPolicy: {
                            ...p.pendingPolicy,
                            rules: p.pendingPolicy.rules.map((x) =>
                              x.id === r.id ? { ...x, minAbsQtyGte: e.target.value === '' ? undefined : clampNumber(e.target.value, 0, 1_000_000_000) } : x,
                            ),
                          },
                          updatedAtIso: new Date().toISOString(),
                        }))
                      }
                      placeholder="minAbsQty"
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                      inputMode="decimal"
                    />
                  </div>

                  <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                    <select
                      value={r.initialStatus}
                      onChange={(e) =>
                        setState((p) => ({
                          ...p,
                          pendingPolicy: { ...p.pendingPolicy, rules: p.pendingPolicy.rules.map((x) => (x.id === r.id ? { ...x, initialStatus: e.target.value as StateLogStatus } : x)) },
                          updatedAtIso: new Date().toISOString(),
                        }))
                      }
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                    >
                      <option value="SUGGESTED">SUGGESTED</option>
                      <option value="PENDING">PENDING</option>
                      <option value="COMMITTED">COMMITTED</option>
                      <option value="REJECTED">REJECTED</option>
                      <option value="EXCEPTION">EXCEPTION</option>
                    </select>
                    <select
                      value={r.pendingDecision}
                      onChange={(e) =>
                        setState((p) => ({
                          ...p,
                          pendingPolicy: { ...p.pendingPolicy, rules: p.pendingPolicy.rules.map((x) => (x.id === r.id ? { ...x, pendingDecision: e.target.value as PendingPolicyDecision } : x)) },
                          updatedAtIso: new Date().toISOString(),
                        }))
                      }
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                    >
                      <option value="AUTO_COMMIT">AUTO_COMMIT</option>
                      <option value="REQUIRE_APPROVAL">REQUIRE_APPROVAL</option>
                      <option value="ASYNC_CONFIRM">ASYNC_CONFIRM</option>
                      <option value="NOTIFY_ONLY">NOTIFY_ONLY</option>
                    </select>
                  </div>

                  <textarea
                    value={r.rationale}
                    onChange={(e) =>
                      setState((p) => ({
                        ...p,
                        pendingPolicy: { ...p.pendingPolicy, rules: p.pendingPolicy.rules.map((x) => (x.id === r.id ? { ...x, rationale: e.target.value } : x)) },
                        updatedAtIso: new Date().toISOString(),
                      }))
                    }
                    className="mt-3 w-full min-h-[80px] rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 outline-none focus:border-indigo-500"
                    aria-label="Rule rationale"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Policy simulator</div>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
              <input
                value={simEventType}
                onChange={(e) => setSimEventType(e.target.value)}
                placeholder="eventType (e.g., PhysicalStockAdjusted@v1)"
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
              />
              <input
                value={simDomainId}
                onChange={(e) => setSimDomainId(e.target.value)}
                placeholder="domainId (e.g., INVENTORY)"
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
              />
              <input
                value={simSurprise}
                onChange={(e) => setSimSurprise(e.target.value)}
                placeholder="surpriseValue (0..1)"
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                inputMode="decimal"
              />
              <input
                value={simAmountCny}
                onChange={(e) => setSimAmountCny(e.target.value)}
                placeholder="absAmountCny"
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                inputMode="decimal"
              />
              <input
                value={simAbsQty}
                onChange={(e) => setSimAbsQty(e.target.value)}
                placeholder="absQty (optional)"
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                inputMode="decimal"
              />
            </div>

            <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2">
              <select
                value={simProcurementChannel}
                onChange={(e) => setSimProcurementChannel(e.target.value as ProcurementChannel)}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                aria-label="Procurement channel"
              >
                <option value="EXTERNAL">EXTERNAL</option>
                <option value="INTRA_GROUP">INTRA_GROUP</option>
                <option value="INTERNAL">INTERNAL</option>
              </select>
              <select
                value={simSupplierTier}
                onChange={(e) => setSimSupplierTier(e.target.value as SupplierTier)}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
              >
                <option value="Tier S">Tier S</option>
                <option value="Tier A">Tier A</option>
                <option value="Tier B">Tier B</option>
                <option value="Tier C">Tier C</option>
              </select>
              <select
                value={simCustomerTier}
                onChange={(e) => setSimCustomerTier(e.target.value as CustomerTier)}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
              >
                <option value="VIP">VIP</option>
                <option value="STANDARD">STANDARD</option>
                <option value="RISK">RISK</option>
              </select>
            </div>

            <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2">
              <input
                value={simPaymentTermDays}
                onChange={(e) => setSimPaymentTermDays(e.target.value)}
                placeholder="paymentTermDays (e.g., 30)"
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                inputMode="decimal"
              />
              <input
                value={riskWarnThreshold}
                onChange={(e) => setRiskWarnThreshold(e.target.value)}
                placeholder="riskWarnThreshold (0..1)"
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                inputMode="decimal"
              />
              <button
                type="button"
                onClick={() => setSimSupplierRiskWarning((p) => !p)}
                className={`h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
                  simSupplierRiskWarning ? 'bg-rose-600 text-white border-rose-700' : 'bg-white text-slate-600 border-slate-200'
                }`}
                title="Manual risk override (for edge cases)"
              >
                Manual risk
              </button>
            </div>

            <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2">
              <input
                value={riskWTerm}
                onChange={(e) => setRiskWTerm(e.target.value)}
                placeholder="wTerm (e.g., 0.5)"
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                inputMode="decimal"
              />
              <input
                value={riskWTier}
                onChange={(e) => setRiskWTier(e.target.value)}
                placeholder="wTier (e.g., 0.3)"
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                inputMode="decimal"
              />
              <input
                value={riskWAmt}
                onChange={(e) => setRiskWAmt(e.target.value)}
                placeholder="wAmount (e.g., 0.2)"
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                inputMode="decimal"
              />
            </div>

            <div className="mt-3 rounded-2xl border border-slate-100 bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-[10px] font-black text-slate-900">Decision</div>
                <Badge status={simResult.initialStatus === 'PENDING' ? 'PARTIAL' : 'OK'} size="sm" />
              </div>
              <div className="mt-2 text-[11px] font-mono text-slate-700">
                initialStatus={simResult.initialStatus} pendingDecision={simResult.pendingDecision}
              </div>
              <div className="mt-2 text-[11px] font-bold text-slate-500">
                matchedRule={simResult.rule ? simResult.rule.id : 'none'}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.CROSS_DOMAIN}</div>

            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.READ_POLICY}</div>
                <select
                  value={state.crossDomain.readPolicy}
                  onChange={(e) =>
                    setState((p) => ({
                      ...p,
                      crossDomain: { ...p.crossDomain, readPolicy: e.target.value as CrossDomainReadPolicy },
                      updatedAtIso: new Date().toISOString(),
                    }))
                  }
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                >
                  <option value="COORDINATOR_ONLY">Coordinator only</option>
                  <option value="READ_MODEL_ONLY">Read-model only (recommended)</option>
                  <option value="DIRECT_READ_ALLOWED_FOR_QUERIES">Direct read (queries only)</option>
                </select>
              </div>
              <div>
                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.WRITE_POLICY}</div>
                <select
                  value={state.crossDomain.writePolicy}
                  onChange={(e) =>
                    setState((p) => ({
                      ...p,
                      crossDomain: { ...p.crossDomain, writePolicy: e.target.value as CrossDomainWritePolicy },
                      updatedAtIso: new Date().toISOString(),
                    }))
                  }
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                >
                  <option value="EVENT_FIRST">Event-first (recommended)</option>
                  <option value="STATE_FIRST">State-first</option>
                </select>
              </div>
            </div>

            <div className="mt-3 space-y-2">
              {state.crossDomain.notes.map((n, i) => (
                <div key={`note-${i}`} className="rounded-2xl border border-slate-100 bg-white p-4">
                  <div className="text-[11px] font-bold text-slate-600">{n}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
              onClick={() => downloadJsonFile('statelog-contract.json', exported)}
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
    </Card>
  );
};


