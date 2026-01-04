import React, { useEffect, useMemo, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Button, Badge, SearchInput } from '../../ui/components/SharedUI';
import { customerService } from '../../application/CustomerService';
import { CustomerAggregate } from '../../domains/customer/domain';
import { customerCrmService, Customer360 } from '../../application/CustomerCrmService';
import { customerCaseService } from '../../application/CustomerCaseService';
import { customerEvidenceService, CaseEvidenceBundle } from '../../application/CustomerEvidenceService';
import { governanceNoteService } from '../../application/GovernanceNoteService';
import { customerRollupService, AccountGroupRollup } from '../../application/CustomerRollupService';
import { salesRepo } from '../../infrastructure/SalesRepo';
import { financeRepo } from '../../infrastructure/FinanceRepo';
import { causalEngine } from '../../core/CausalEngine';
import { rankQuickSearch } from '../../ui/search/quickSearch';
import { clearFocusContext, getFocusContext } from '../../ui/interaction/FocusContext';

const UI_TEXT = {
  TITLE: 'Customer Center (CRM)',
  SUBTITLE: 'Master data + credit policy + AR exposure state',
  SAVE: 'Save',
  EDIT: 'Edit',
  CANCEL: 'Cancel',
  SEARCH: 'Search',
  PORTAL_TAB: 'Portal Preview',
} as const;

function safeIso(d: any): string {
  try {
    return new Date(d).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function downloadTextFile(params: { filename: string; content: string; mime: string }): void {
  const blob = new Blob([params.content], { type: params.mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = params.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

type PortalBillingSummary = {
  currency: string;
  contractAmount: number;
  recognizedRevenue: number;
  paidAmount: number;
  outstandingAmount: number;
};

async function getPortalBillingSummaryForOrder(orderId: string): Promise<PortalBillingSummary> {
  const order = await salesRepo.findById(orderId);
  if (!order) throw new Error('Order not found.');

  const contractAmount = Number(order.master.totalAmount) || 0;
  const currency = String(order.master.currency || 'CNY');

  const fin = await financeRepo.getFiscalPeriod('FY2024-LIVE');
  const ruleCodeById = new Map<string, string>();
  fin.rules.forEach(r => ruleCodeById.set(r.master.id, r.master.code));
  const snapshotSourceById = new Map<string, string>();
  fin.snapshots.forEach(s => snapshotSourceById.set(s.id, s.sourceId));

  const linked = fin.ledger.filter(e => snapshotSourceById.get(e.contextSnapshotId) === orderId);
  const sumByRule = (code: string): number => {
    const rows = linked.filter(e => ruleCodeById.get(e.ruleVersionId) === code);
    // Count DR only to avoid double counting (DR+CR).
    return rows.filter(r => r.direction === 'DR').reduce((s, r) => s + (Number(r.amount) || 0), 0);
  };

  const recognizedRevenue = sumByRule('O2C_REVENUE');
  const paidAmount = sumByRule('O2C_PAYMENT');
  const outstandingAmount = Math.max(0, contractAmount - paidAmount);

  return { currency, contractAmount, recognizedRevenue, paidAmount, outstandingAmount };
}

function buildPortalHtml(params: {
  customerName: string;
  customerId: string;
  orderId: string;
  status: string;
  createdAtIso: string;
  shippingAddress: string;
  itemsHtml: string;
  milestonesHtml: string;
  billing: PortalBillingSummary;
  changeSummaryHtml: string;
}): string {
  const t = new Date().toISOString();
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Order Portal Preview • ${escapeHtml(params.orderId)}</title>
    <style>
      body { font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial; margin: 24px; color: #0f172a; }
      .muted { color: #64748b; font-size: 12px; }
      .row { display: flex; gap: 16px; flex-wrap: wrap; }
      .card { border: 1px solid #e2e8f0; border-radius: 16px; padding: 16px; background: white; flex: 1; min-width: 260px; }
      h1 { margin: 0 0 6px 0; font-size: 20px; }
      h2 { margin: 0 0 10px 0; font-size: 14px; letter-spacing: .06em; text-transform: uppercase; color: #475569; }
      table { width: 100%; border-collapse: collapse; font-size: 12px; }
      th, td { border-bottom: 1px solid #f1f5f9; padding: 10px 6px; text-align: left; }
      th { color: #475569; font-weight: 800; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; }
      .kpi { font-size: 18px; font-weight: 900; }
      .tag { display: inline-block; padding: 3px 8px; border-radius: 999px; background: #f1f5f9; font-size: 11px; font-weight: 800; }
      .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace; }
    </style>
  </head>
  <body>
    <div class="muted">Generated at ${escapeHtml(t)}</div>
    <h1>Order Portal Preview</h1>
    <div class="muted">Customer: ${escapeHtml(params.customerName)} (${escapeHtml(params.customerId)})</div>
    <div class="muted">Order: <span class="mono">${escapeHtml(params.orderId)}</span> • Status: <span class="tag">${escapeHtml(params.status)}</span> • Created: ${escapeHtml(params.createdAtIso)}</div>

    <div style="height:16px"></div>

    <div class="row">
      <div class="card">
        <h2>Delivery</h2>
        <div class="muted">Shipping address</div>
        <div class="mono" style="white-space: pre-wrap;">${escapeHtml(params.shippingAddress)}</div>
        <div style="height:10px"></div>
        <div class="muted">Milestones</div>
        ${params.milestonesHtml}
      </div>
      <div class="card">
        <h2>Billing</h2>
        <div class="muted">Currency</div>
        <div class="mono">${escapeHtml(params.billing.currency)}</div>
        <div style="height:10px"></div>
        <div class="muted">Contract amount</div>
        <div class="kpi">${escapeHtml(params.billing.currency)} ${escapeHtml(params.billing.contractAmount.toLocaleString())}</div>
        <div style="height:10px"></div>
        <div class="muted">Paid</div>
        <div class="kpi">${escapeHtml(params.billing.currency)} ${escapeHtml(params.billing.paidAmount.toLocaleString())}</div>
        <div style="height:10px"></div>
        <div class="muted">Outstanding</div>
        <div class="kpi">${escapeHtml(params.billing.currency)} ${escapeHtml(params.billing.outstandingAmount.toLocaleString())}</div>
      </div>
    </div>

    <div style="height:16px"></div>
    <div class="card">
      <h2>Items</h2>
      ${params.itemsHtml}
    </div>

    <div style="height:16px"></div>
    <div class="card">
      <h2>Change summary</h2>
      ${params.changeSummaryHtml}
    </div>
  </body>
</html>`;
}

const PortalPreviewBody: React.FC<{ customer: CustomerAggregate; orderId: string; billing: PortalBillingSummary | null }> = ({ customer, orderId, billing }) => {
  const [order, setOrder] = useState<any | null>(null);
  const [milestones, setMilestones] = useState<any[]>([]);

  useEffect(() => {
    salesRepo.findById(orderId).then(setOrder);
    const history = causalEngine.getFullHistory();
    const rows = history
      .filter(h => {
        const sid = String(h.subjectId || '').trim();
        const out: any = h.decisionOutput || {};
        const outOrderId = String(out.orderId || '').trim();
        if (sid === orderId) return true;
        if (outOrderId === orderId) return true;
        return false;
      })
      .filter(h => ['OrderSubmitted', 'ShipmentDelivered@v1', 'LogisticsShipmentDelivered@v1', 'OrderPaymentReceived@v1'].includes(String(h.eventType)))
      .slice(-20);
    setMilestones(rows);
  }, [orderId]);

  const shippingAddress = useMemo(() => {
    if (order?.extension?.shippingAddress) return String(order.extension.shippingAddress);
    const a = customer.extension.addresses.find(x => x.isDefaultShipping);
    if (!a) return '';
    return `${a.city} • ${a.line1}`;
  }, [customer.extension.addresses, order?.extension?.shippingAddress]);

  if (!order) return <div className="mt-4 text-sm font-bold text-slate-400">Loading order...</div>;

  const b = billing || { currency: String(order.master.currency || 'CNY'), contractAmount: Number(order.master.totalAmount) || 0, recognizedRevenue: 0, paidAmount: 0, outstandingAmount: Math.max(0, Number(order.master.totalAmount) || 0) };

  return (
    <div className="mt-6 space-y-6">
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-6 p-6 rounded-[2rem] bg-slate-50 border border-slate-100">
          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Order overview</div>
          <div className="mt-2 text-sm font-black text-slate-900">{order.id}</div>
          <div className="mt-1 text-[10px] font-mono text-slate-500">Created: {safeIso(order.master.createdAt).slice(0, 19)}</div>
          <div className="mt-2 flex items-center gap-2">
            <Badge status={order.master.status} size="sm" />
            <Badge status={customer.biz.paymentTerm} size="sm" />
          </div>
          <div className="mt-4 text-[9px] font-black text-slate-400 uppercase tracking-widest">Shipping address</div>
          <div className="mt-1 text-[11px] font-mono text-slate-700 whitespace-pre-wrap">{shippingAddress || '(no shipping address)'}</div>
        </div>

        <div className="col-span-12 lg:col-span-6 p-6 rounded-[2rem] bg-white border border-slate-100">
          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Billing</div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <div className="text-[8px] font-black text-slate-400 uppercase">Contract</div>
              <div className="text-[12px] font-black text-slate-900">{b.currency} {b.contractAmount.toLocaleString()}</div>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <div className="text-[8px] font-black text-slate-400 uppercase">Paid</div>
              <div className="text-[12px] font-black text-slate-900">{b.currency} {b.paidAmount.toLocaleString()}</div>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <div className="text-[8px] font-black text-slate-400 uppercase">Outstanding</div>
              <div className="text-[12px] font-black text-slate-900">{b.currency} {b.outstandingAmount.toLocaleString()}</div>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <div className="text-[8px] font-black text-slate-400 uppercase">Recognized</div>
              <div className="text-[12px] font-black text-slate-900">{b.currency} {b.recognizedRevenue.toLocaleString()}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="p-6 rounded-[2rem] bg-white border border-slate-100">
        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Items</div>
        <div className="mt-4 space-y-2">
          {order.items.map((it: any) => (
            <div key={it.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-mono text-slate-900 truncate">{it.productName}</div>
                <div className="mt-1 text-[10px] font-mono text-slate-500 truncate">{it.skuId}</div>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-[10px] font-black text-slate-700">x{it.quantity}</div>
                <div className="text-[10px] font-black text-slate-900">{b.currency} {(Number(it.total) || 0).toLocaleString()}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="p-6 rounded-[2rem] bg-white border border-slate-100">
        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Milestones</div>
        <div className="mt-4 space-y-2">
          {milestones.length === 0 ? (
            <div className="text-sm font-bold text-slate-400">No milestones yet.</div>
          ) : milestones.map(m => (
            <div key={m.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3">
              <div className="text-[10px] font-mono text-slate-500">{safeIso(m.occurredOn).slice(0, 19)}</div>
              <div className="text-[10px] font-black text-slate-900">{m.eventType}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="p-6 rounded-[2rem] bg-white border border-slate-100">
        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Change summary</div>
        <div className="mt-2 text-sm font-bold text-slate-400">No customer-impacting changes are recorded in current session.</div>
        <div className="mt-2 text-[10px] font-mono text-slate-400">Reason codes: DATE_CHANGE / ADDRESS_CHANGE / SCOPE_CHANGE / PRICE_CHANGE</div>
      </div>
    </div>
  );
};

const CustomerCard: React.FC<{ c: CustomerAggregate; onSaved: () => void }> = ({ c, onSaved }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({
    status: c.master.status,
    tier: c.biz.tier,
    creditLimit: String(c.biz.creditLimit),
    paymentTerm: c.biz.paymentTerm,
    settlementTermCode: c.biz.settlementTermCode || c.biz.paymentTerm,
    reconciliationCycleDays: String(c.biz.reconciliationCycleDays || 30),
    taxId: c.biz.taxId || '',
    invoiceType: c.biz.invoiceType || 'VAT_NORMAL',
    isBlocked: String(c.biz.isBlocked),
    blockReason: c.biz.blockReason,
  });

  return (
    <Card className="p-8 rounded-[3rem] bg-white border border-slate-100 shadow-xl">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[10px] font-mono text-slate-400">{c.id}</div>
          <div className="mt-1 text-2xl font-black text-slate-900">{c.master.name}</div>
          <div className="mt-2 flex items-center gap-2">
            <Badge status={c.master.status} size="sm" />
            <Badge status={c.biz.tier} size="sm" />
            {c.biz.isBlocked && <Badge status="BLOCKED" size="sm" />}
          </div>
        </div>
        <Button
          variant="outline"
          className="h-10 px-5 rounded-2xl text-[10px] font-black uppercase bg-white"
          onClick={() => setEditing(v => !v)}
        >
          {editing ? UI_TEXT.CANCEL : UI_TEXT.EDIT}
        </Button>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-6">
        <div>
          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Credit limit</div>
          <div className="text-xl font-black text-slate-900">¥{c.biz.creditLimit.toLocaleString()}</div>
          <div className="mt-1 text-[10px] font-mono text-slate-400">openAR=¥{c.state.openAr.toLocaleString()}</div>
        </div>
        <div>
          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Payment term</div>
          <div className="text-sm font-black text-slate-900">{c.biz.paymentTerm}</div>
          <div className="mt-1 text-[10px] font-mono text-slate-400">currency={c.biz.currency}</div>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-6">
        <div>
          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Settlement term code</div>
          <div className="text-sm font-black text-slate-900">{c.biz.settlementTermCode || c.biz.paymentTerm}</div>
          <div className="mt-1 text-[10px] font-mono text-slate-400">reconCycleDays={Number(c.biz.reconciliationCycleDays || 30)}</div>
        </div>
        <div>
          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Tax profile</div>
          <div className="text-sm font-black text-slate-900">{c.biz.invoiceType || 'VAT_NORMAL'}</div>
          <div className="mt-1 text-[10px] font-mono text-slate-400">taxId={c.biz.taxId || '-'}</div>
        </div>
      </div>

      {editing && (
        <div className="mt-6 p-6 bg-slate-50 border border-slate-100 rounded-[2rem] space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Status</div>
              <select
                value={draft.status}
                onChange={e => setDraft(d => ({ ...d, status: e.target.value as any }))}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="SUSPENDED">SUSPENDED</option>
              </select>
            </div>
            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Tier</div>
              <select
                value={draft.tier}
                onChange={e => setDraft(d => ({ ...d, tier: e.target.value as any }))}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest"
              >
                <option value="VIP">VIP</option>
                <option value="STANDARD">STANDARD</option>
                <option value="RISK">RISK</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Credit limit (CNY)</div>
              <input
                value={draft.creditLimit}
                onChange={e => setDraft(d => ({ ...d, creditLimit: e.target.value }))}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono"
              />
            </div>
            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Payment term</div>
              <input
                value={draft.paymentTerm}
                onChange={e => setDraft(d => ({ ...d, paymentTerm: e.target.value }))}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Settlement term code</div>
              <input
                value={draft.settlementTermCode}
                onChange={e => setDraft(d => ({ ...d, settlementTermCode: e.target.value }))}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono"
              />
            </div>
            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Reconciliation cycle (days)</div>
              <input
                value={draft.reconciliationCycleDays}
                onChange={e => setDraft(d => ({ ...d, reconciliationCycleDays: e.target.value }))}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Invoice type</div>
              <select
                value={draft.invoiceType}
                onChange={e => setDraft(d => ({ ...d, invoiceType: e.target.value }))}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest"
              >
                <option value="VAT_NORMAL">VAT_NORMAL</option>
                <option value="VAT_SPECIAL">VAT_SPECIAL</option>
                <option value="NONE">NONE</option>
              </select>
            </div>
            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Tax ID</div>
              <input
                value={draft.taxId}
                onChange={e => setDraft(d => ({ ...d, taxId: e.target.value }))}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Blocked</div>
              <select
                value={draft.isBlocked}
                onChange={e => setDraft(d => ({ ...d, isBlocked: e.target.value }))}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest"
              >
                <option value="false">false</option>
                <option value="true">true</option>
              </select>
            </div>
            <div>
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Block reason</div>
              <input
                value={draft.blockReason}
                onChange={e => setDraft(d => ({ ...d, blockReason: e.target.value }))}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase"
              onClick={async () => {
                await customerService.updateCustomerBiz({
                  customerId: c.id,
                  tier: draft.tier,
                  creditLimit: Number(draft.creditLimit),
                  paymentTerm: draft.paymentTerm,
                  settlementTermCode: draft.settlementTermCode,
                  reconciliationCycleDays: Number(draft.reconciliationCycleDays),
                  taxId: draft.taxId,
                  invoiceType: draft.invoiceType,
                  status: draft.status as any,
                  isBlocked: String(draft.isBlocked) === 'true',
                  blockReason: draft.blockReason,
                });
                setEditing(false);
                onSaved();
              }}
            >
              {UI_TEXT.SAVE}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
};

const CustomerView: React.FC = () => {
  const [items, setItems] = useState<CustomerAggregate[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [groups, setGroups] = useState<AccountGroupRollup[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'CONTACTS' | 'ADDRESSES' | 'ACTIVITY' | 'PORTAL' | 'GOV'>('OVERVIEW');
  const [detail, setDetail] = useState<CustomerAggregate | null>(null);
  const [crm360, setCrm360] = useState<Customer360 | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [contactDraft, setContactDraft] = useState({ name: '', email: '', phone: '', title: '', isPrimary: 'false' });
  const [addressDraft, setAddressDraft] = useState({
    label: 'Default',
    country: 'CN',
    region: 'CN',
    city: '',
    line1: '',
    postalCode: '',
    isDefaultShipping: 'true',
    isDefaultBilling: 'true',
  });
  const [caseDraft, setCaseDraft] = useState({ severity: 'HIGH', description: '' });
  const [caseError, setCaseError] = useState<string | null>(null);
  const [expandedTicketId, setExpandedTicketId] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<CaseEvidenceBundle | null>(null);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [evidenceNoteDraft, setEvidenceNoteDraft] = useState('');

  const [portalOrders, setPortalOrders] = useState<any[]>([]);
  const [portalOrderId, setPortalOrderId] = useState<string>('');
  const [portalBilling, setPortalBilling] = useState<PortalBillingSummary | null>(null);
  const [portalBillingLoading, setPortalBillingLoading] = useState(false);
  const [portalBillingError, setPortalBillingError] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    const [res, rollups] = await Promise.all([customerService.listCustomers(), customerRollupService.listAccountGroups()]);
    setItems(res);
    setGroups(rollups);
    setLoading(false);
  };

  useEffect(() => {
    refresh();
  }, []);

  useEffect(() => {
    const ctx = getFocusContext() as any;
    const cid = String(ctx.focusCustomerId || '').trim();
    if (!cid) return;
    setQuery(cid);
    setSelectedId(cid);
    clearFocusContext(['focusCustomerId']);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadSelected = async (id: string) => {
    const c = await customerService.getCustomer(id);
    setDetail(c);
    const x = await customerCrmService.getCustomer360(id);
    setCrm360(x);

    const orders = (await salesRepo.findAll())
      .filter(o => o.master.customerId === id)
      .sort((a, b) => b.master.createdAt.getTime() - a.master.createdAt.getTime());
    setPortalOrders(orders);
    const first = orders[0]?.id ? String(orders[0].id) : '';
    setPortalOrderId(prev => prev || first);
  };

  useEffect(() => {
    if (selectedId) loadSelected(selectedId);
  }, [selectedId]);

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return items;
    return rankQuickSearch(
      items,
      q,
      (c) => `${c.id} ${c.master.name} ${c.biz.tier} ${c.master.status} ${c.biz.creditLimit} ${c.state.openAr}`,
      { limit: items.length }
    ).map((h) => h.item);
  }, [items, query]);

  return (
    <div className="space-y-10 animate-in fade-in pb-32">
      <header className="flex justify-between items-end px-4">
        <div>
          <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase italic">{UI_TEXT.TITLE}</h1>
          <p className="text-slate-400 mt-4 font-bold uppercase text-[10px] tracking-[0.4em] border-l-4 border-indigo-600 pl-6">
            {UI_TEXT.SUBTITLE}
          </p>
        </div>
        <Button variant="outline" className="h-12 px-6 rounded-2xl bg-white text-[10px] font-black uppercase" onClick={refresh}>
          刷新
        </Button>
      </header>

      {loading ? (
        <div className="p-40 text-center text-slate-300 font-black animate-pulse uppercase tracking-widest">Loading CRM...</div>
      ) : (
        <div className="grid grid-cols-12 gap-8 px-4">
          <div className="col-span-12 lg:col-span-4 space-y-4">
            <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">账号组汇总 (Rollup)</div>
              <div className="mt-3 space-y-3">
                {groups.slice(0, 6).map(g => (
                  <button
                    key={g.rootCustomerId}
                    onClick={() => setSelectedId(g.rootCustomerId)}
                    className="w-full text-left p-4 rounded-2xl border border-slate-100 hover:border-indigo-200 transition-all bg-white"
                  >
                    <div className="flex items-center justify-between">
                      <div className="text-sm font-black text-slate-900">{g.rootName}</div>
                      <div className="text-[9px] font-mono text-slate-400">{g.memberCount} accts</div>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
                        <div className="text-[8px] font-black text-slate-400 uppercase">OpenAR</div>
                        <div className="text-[10px] font-black text-slate-900">¥{g.openArTotal.toLocaleString()}</div>
                      </div>
                      <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
                        <div className="text-[8px] font-black text-slate-400 uppercase">Util</div>
                        <div className="text-[10px] font-black text-slate-900">{g.utilizationPct}%</div>
                      </div>
                      <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
                        <div className="text-[8px] font-black text-slate-400 uppercase">Tickets</div>
                        <div className="text-[10px] font-black text-slate-900">{g.openTicketCount}</div>
                      </div>
                    </div>
                  </button>
                ))}
                {groups.length === 0 && <div className="text-xs font-bold text-slate-400">未找到账号组。</div>}
              </div>
            </Card>

            <Card className="p-4 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
              <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.SEARCH}</div>
              <SearchInput
                value={query}
                onChange={e => setQuery(String((e.target as any).value || ''))}
                className="w-full"
                placeholder="Search by id / name / tier…"
              />
              <div className="mt-2 text-[10px] font-mono text-slate-400">Showing {filtered.length}/{items.length}</div>
            </Card>
            <div className="space-y-3">
              {filtered.map(c => (
                <button
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full text-left p-5 rounded-[2rem] border transition-all ${
                    selectedId === c.id ? 'bg-slate-950 text-white border-slate-950' : 'bg-white border-slate-100 hover:border-indigo-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="font-black">{c.master.name}</div>
                    <span className={`text-[9px] font-black ${selectedId === c.id ? 'text-indigo-300' : 'text-slate-400'}`}>{c.id}</span>
                  </div>
                  <div className={`mt-2 text-[10px] font-mono ${selectedId === c.id ? 'text-white/60' : 'text-slate-500'}`}>
                    tier={c.biz.tier} • openAR=¥{c.state.openAr.toLocaleString()}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="col-span-12 lg:col-span-8 min-h-[600px]">
            {!detail ? (
              <Card className="p-16 rounded-[3rem] bg-white border border-slate-100 shadow-sm text-center">
                <div className="text-sm font-black text-slate-400">Select a customer to view CRM 360.</div>
              </Card>
            ) : (
              <div className="space-y-6">
                <Card className="p-10 rounded-[3rem] bg-white border border-slate-100 shadow-xl">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-[10px] font-mono text-slate-400">{detail.id}</div>
                      <div className="mt-1 text-3xl font-black text-slate-900">{detail.master.name}</div>
                      <div className="mt-2 flex items-center gap-2">
                        <Badge status={detail.master.status} size="sm" />
                        <Badge status={detail.biz.tier} size="sm" />
                        {detail.biz.isBlocked && <Badge status="BLOCKED" size="sm" />}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Credit utilization</div>
                      <div className="mt-1 text-2xl font-black text-slate-900">
                        {crm360 ? `${crm360.utilizationPct}%` : '-'}
                      </div>
                      <div className="mt-1 text-[10px] font-mono text-slate-400">
                        openAR=¥{detail.state.openAr.toLocaleString()} / limit=¥{detail.biz.creditLimit.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <div className="mt-8 flex gap-1 p-1.5 bg-slate-100 rounded-2xl shadow-inner">
                    {([
                      ['OVERVIEW', 'Overview'],
                      ['CONTACTS', 'Contacts'],
                      ['ADDRESSES', 'Addresses'],
                      ['ACTIVITY', 'Activity'],
                      ['PORTAL', UI_TEXT.PORTAL_TAB],
                      ['GOV', 'Governance'],
                    ] as const).map(([id, label]) => (
                      <button
                        key={id}
                        onClick={() => setActiveTab(id)}
                        className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${
                          activeTab === id ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </Card>

                {activeTab === 'OVERVIEW' && (
                  <div className="grid grid-cols-2 gap-6">
                    <CustomerCard c={detail} onSaved={async () => { await refresh(); await loadSelected(detail.id); }} />
                    <Card className="p-8 rounded-[3rem] bg-white border border-slate-100 shadow-sm">
                      <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Business KPIs</div>
                      <div className="mt-4 space-y-3 text-sm font-bold text-slate-800">
                        <div className="flex justify-between"><span>Orders</span><span>{crm360?.orderCount ?? 0}</span></div>
                        <div className="flex justify-between"><span>Shipped</span><span>{crm360?.shippedCount ?? 0}</span></div>
                        <div className="flex justify-between"><span>Total ordered</span><span>¥{(crm360?.totalOrderedAmount ?? 0).toLocaleString()}</span></div>
                        <div className="flex justify-between"><span>Last activity</span><span className="text-[10px] font-mono text-slate-500">{crm360?.lastActivityAt ?? '-'}</span></div>
                      </div>
                    </Card>
                  </div>
                )}

                {activeTab === 'OVERVIEW' && (
                  <Card className="p-8 rounded-[3rem] bg-white border border-slate-100 shadow-sm">
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Account hierarchy</div>
                    <div className="mt-4 grid grid-cols-2 gap-6 items-end">
                      <div>
                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Parent account</div>
                        <select
                          value={crm360?.parentCustomerId || ''}
                          onChange={async (e) => {
                            const parentId = e.target.value ? e.target.value : null;
                            await customerService.updateHierarchy({ customerId: detail.id, parentCustomerId: parentId });
                            await loadSelected(detail.id);
                          }}
                          className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                        >
                          <option value="">(none)</option>
                          {items.filter(x => x.id !== detail.id).map(x => (
                            <option key={x.id} value={x.id}>{x.master.name} • {x.id}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Child accounts</div>
                        <div className="flex flex-wrap gap-2">
                          {(crm360?.childCustomerIds || []).length === 0 ? (
                            <span className="text-[10px] font-mono text-slate-400">(none)</span>
                          ) : (crm360?.childCustomerIds || []).map(cid => (
                            <button
                              key={cid}
                              onClick={() => setSelectedId(cid)}
                              className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-[10px] font-black uppercase"
                            >
                              {cid}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </Card>
                )}

                {activeTab === 'CONTACTS' && (
                  <div className="space-y-6">
                    <Card className="p-8 rounded-[3rem] bg-white border border-slate-100 shadow-sm">
                      <div className="flex items-end justify-between">
                        <div>
                          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Add contact</div>
                          <div className="mt-1 text-xs text-slate-500 font-bold">Primary contact will be used for delivery/collections.</div>
                        </div>
                        <Button
                          className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase"
                          onClick={async () => {
                            await customerService.addContact({
                              customerId: detail.id,
                              name: contactDraft.name,
                              email: contactDraft.email,
                              phone: contactDraft.phone,
                              title: contactDraft.title,
                              isPrimary: contactDraft.isPrimary === 'true',
                            });
                            setContactDraft({ name: '', email: '', phone: '', title: '', isPrimary: 'false' });
                            await loadSelected(detail.id);
                          }}
                        >
                          Add
                        </Button>
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-4">
                        {[
                          ['name', 'Name'],
                          ['title', 'Title'],
                          ['email', 'Email'],
                          ['phone', 'Phone'],
                        ].map(([k, label]) => (
                          <div key={k}>
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{label}</div>
                            <input
                              value={(contactDraft as any)[k]}
                              onChange={e => setContactDraft(d => ({ ...d, [k]: e.target.value } as any))}
                              className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono outline-none focus:border-indigo-500"
                            />
                          </div>
                        ))}
                        <div>
                          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Primary</div>
                          <select
                            value={contactDraft.isPrimary}
                            onChange={e => setContactDraft(d => ({ ...d, isPrimary: e.target.value }))}
                            className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest"
                          >
                            <option value="false">false</option>
                            <option value="true">true</option>
                          </select>
                        </div>
                      </div>
                    </Card>

                    <Card className="p-0 overflow-hidden border-none shadow-2xl rounded-[3rem] bg-white">
                      <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-10 py-6 text-[9px] font-black uppercase tracking-widest italic">
                        <div className="col-span-4">Name</div>
                        <div className="col-span-3">Title</div>
                        <div className="col-span-3">Contact</div>
                        <div className="col-span-2 text-right">Primary</div>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {detail.extension.contacts.map(ct => (
                          <div key={ct.id} className="grid grid-cols-12 px-10 py-5 items-center hover:bg-slate-50 transition-colors">
                            <div className="col-span-4 font-black text-slate-900">{ct.name}</div>
                            <div className="col-span-3 text-[10px] font-mono text-slate-600">{ct.title}</div>
                            <div className="col-span-3 text-[10px] font-mono text-slate-600">{ct.email || ct.phone || '-'}</div>
                            <div className="col-span-2 text-right text-[10px] font-black">{ct.isPrimary ? '✓' : ''}</div>
                          </div>
                        ))}
                        {detail.extension.contacts.length === 0 && (
                          <div className="px-10 py-10 text-sm font-bold text-slate-400">No contacts.</div>
                        )}
                      </div>
                    </Card>
                  </div>
                )}

                {activeTab === 'ADDRESSES' && (
                  <div className="space-y-6">
                    <Card className="p-8 rounded-[3rem] bg-white border border-slate-100 shadow-sm">
                      <div className="flex items-end justify-between">
                        <div>
                          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Add address</div>
                          <div className="mt-1 text-xs text-slate-500 font-bold">Default shipping/billing are used by O2C settlement.</div>
                        </div>
                        <Button
                          className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase"
                          onClick={async () => {
                            await customerService.addAddress({
                              customerId: detail.id,
                              label: addressDraft.label,
                              country: addressDraft.country,
                              region: addressDraft.region,
                              city: addressDraft.city,
                              line1: addressDraft.line1,
                              postalCode: addressDraft.postalCode,
                              isDefaultShipping: addressDraft.isDefaultShipping === 'true',
                              isDefaultBilling: addressDraft.isDefaultBilling === 'true',
                            });
                            setAddressDraft({ label: 'Default', country: 'CN', region: 'CN', city: '', line1: '', postalCode: '', isDefaultShipping: 'true', isDefaultBilling: 'true' });
                            await loadSelected(detail.id);
                          }}
                        >
                          Add
                        </Button>
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-4">
                        {[
                          ['label', 'Label'],
                          ['city', 'City'],
                          ['line1', 'Line1'],
                          ['postalCode', 'Postal code'],
                        ].map(([k, label]) => (
                          <div key={k}>
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{label}</div>
                            <input
                              value={(addressDraft as any)[k]}
                              onChange={e => setAddressDraft(d => ({ ...d, [k]: e.target.value } as any))}
                              className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono outline-none focus:border-indigo-500"
                            />
                          </div>
                        ))}
                        <div>
                          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Default shipping</div>
                          <select
                            value={addressDraft.isDefaultShipping}
                            onChange={e => setAddressDraft(d => ({ ...d, isDefaultShipping: e.target.value }))}
                            className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest"
                          >
                            <option value="false">false</option>
                            <option value="true">true</option>
                          </select>
                        </div>
                        <div>
                          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Default billing</div>
                          <select
                            value={addressDraft.isDefaultBilling}
                            onChange={e => setAddressDraft(d => ({ ...d, isDefaultBilling: e.target.value }))}
                            className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest"
                          >
                            <option value="false">false</option>
                            <option value="true">true</option>
                          </select>
                        </div>
                      </div>
                    </Card>

                    <Card className="p-0 overflow-hidden border-none shadow-2xl rounded-[3rem] bg-white">
                      <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-10 py-6 text-[9px] font-black uppercase tracking-widest italic">
                        <div className="col-span-3">Label</div>
                        <div className="col-span-5">Location</div>
                        <div className="col-span-2 text-right">Ship</div>
                        <div className="col-span-2 text-right">Bill</div>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {detail.extension.addresses.map(a => (
                          <div key={a.id} className="grid grid-cols-12 px-10 py-5 items-center hover:bg-slate-50 transition-colors">
                            <div className="col-span-3 font-black text-slate-900">{a.label}</div>
                            <div className="col-span-5 text-[10px] font-mono text-slate-700">{a.city} • {a.line1}</div>
                            <div className="col-span-2 text-right text-[10px] font-black">{a.isDefaultShipping ? '✓' : ''}</div>
                            <div className="col-span-2 text-right text-[10px] font-black">{a.isDefaultBilling ? '✓' : ''}</div>
                          </div>
                        ))}
                        {detail.extension.addresses.length === 0 && (
                          <div className="px-10 py-10 text-sm font-bold text-slate-400">No addresses.</div>
                        )}
                      </div>
                    </Card>
                  </div>
                )}

                {activeTab === 'ACTIVITY' && (
                  <div className="space-y-6">
                    <Card className="p-8 rounded-[3rem] bg-white border border-slate-100 shadow-sm">
                      <div className="flex items-end justify-between">
                        <div>
                          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Account note</div>
                          <div className="mt-1 text-xs text-slate-500 font-bold">Stored in customer Extension for CRM context.</div>
                        </div>
                        <Button
                          className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase"
                          onClick={async () => {
                            await customerService.addAccountNote({ customerId: detail.id, note: noteDraft });
                            setNoteDraft('');
                            await loadSelected(detail.id);
                          }}
                        >
                          Save note
                        </Button>
                      </div>
                      <textarea
                        value={noteDraft}
                        onChange={e => setNoteDraft(e.target.value)}
                        className="mt-4 w-full min-h-[110px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                      />
                    </Card>

                    <Card className="p-0 overflow-hidden border-none shadow-2xl rounded-[3rem] bg-white">
                      <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-10 py-6 text-[9px] font-black uppercase tracking-widest italic">
                        <div className="col-span-3">Time</div>
                        <div className="col-span-3">Event</div>
                        <div className="col-span-6">Payload</div>
                      </div>
                      <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto custom-scrollbar">
                        {(crm360?.activity || []).map(a => (
                          <div key={a.id} className="grid grid-cols-12 px-10 py-5 items-start hover:bg-slate-50 transition-colors">
                            <div className="col-span-3 text-[10px] font-mono text-slate-500">{a.at}</div>
                            <div className="col-span-3 text-[10px] font-black text-slate-900">{a.eventType}</div>
                            <div className="col-span-6 text-[10px] font-mono text-slate-600 break-words">{JSON.stringify(a.payload)}</div>
                          </div>
                        ))}
                        {(crm360?.activity || []).length === 0 && (
                          <div className="px-10 py-10 text-sm font-bold text-slate-400">No activity yet.</div>
                        )}
                      </div>
                    </Card>
                  </div>
                )}

                {activeTab === 'PORTAL' && detail && (
                  <div className="space-y-6">
                    <Card className="p-8 rounded-[3rem] bg-white border border-slate-100 shadow-sm">
                      <div className="flex items-end justify-between gap-6">
                        <div>
                          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Customer Portal Preview (C1)</div>
                          <div className="mt-1 text-xs text-slate-500 font-bold">Read-only bundle. Export as HTML/Print for customer sharing.</div>
                          {portalBillingError && <div className="mt-2 text-[10px] font-mono text-rose-600 break-words">{portalBillingError}</div>}
                        </div>
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase bg-white"
                            disabled={!portalOrderId}
                            onClick={async () => {
                              if (!portalOrderId) return;
                              setPortalBillingError(null);
                              setPortalBillingLoading(true);
                              try {
                                const b = await getPortalBillingSummaryForOrder(portalOrderId);
                                setPortalBilling(b);
                              } catch (e: any) {
                                setPortalBillingError(e?.message || 'Failed to compute billing summary.');
                              } finally {
                                setPortalBillingLoading(false);
                              }
                            }}
                          >
                            刷新账单
                          </Button>
                          <Button
                            className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase"
                            disabled={!portalOrderId}
                            onClick={async () => {
                              if (!portalOrderId || !detail) return;
                              const order = await salesRepo.findById(portalOrderId);
                              if (!order) return;

                              const shipAddr = String(order.extension.shippingAddress || '').trim()
                                || (detail.extension.addresses.find(a => a.isDefaultShipping) ? `${detail.extension.addresses.find(a => a.isDefaultShipping)?.city} • ${detail.extension.addresses.find(a => a.isDefaultShipping)?.line1}` : '');

                              const billing = portalBilling || (await getPortalBillingSummaryForOrder(portalOrderId));

                              const itemsHtml = `<table>
  <thead><tr><th>SKU</th><th>Product</th><th style="text-align:right">Qty</th><th style="text-align:right">Unit</th><th style="text-align:right">Line total</th></tr></thead>
  <tbody>
    ${order.items.map(it => `<tr>
      <td class="mono">${escapeHtml(it.skuId)}</td>
      <td>${escapeHtml(it.productName)}</td>
      <td style="text-align:right">${escapeHtml(String(it.quantity))}</td>
      <td style="text-align:right">${escapeHtml(order.master.currency)} ${escapeHtml(String(Math.round(it.unitPrice * 100) / 100))}</td>
      <td style="text-align:right">${escapeHtml(order.master.currency)} ${escapeHtml(String(Math.round(it.total * 100) / 100))}</td>
    </tr>`).join('')}
  </tbody>
</table>`;

                              const history = causalEngine.getFullHistory();
                              const milestones = history.filter(h => {
                                const sid = String(h.subjectId || '').trim();
                                const out: any = h.decisionOutput || {};
                                const outOrderId = String(out.orderId || '').trim();
                                if (sid === portalOrderId) return true;
                                if (outOrderId === portalOrderId) return true;
                                return false;
                              }).filter(h => ['OrderSubmitted', 'ShipmentDelivered@v1', 'LogisticsShipmentDelivered@v1', 'OrderPaymentReceived@v1'].includes(String(h.eventType)));

                              const milestonesHtml = `<table>
  <thead><tr><th>Time</th><th>Milestone</th></tr></thead>
  <tbody>
    ${milestones.slice(-12).map(m => `<tr><td class="mono">${escapeHtml(safeIso(m.occurredOn).slice(0, 19))}</td><td>${escapeHtml(String(m.eventType))}</td></tr>`).join('') || '<tr><td class="mono">-</td><td>No milestones yet.</td></tr>'}
  </tbody>
</table>`;

                              const changeSummaryHtml = `<div class="muted">Customer-impacting changes recorded: <b>0</b></div>
<div class="muted">Reason codes: DATE_CHANGE / ADDRESS_CHANGE / SCOPE_CHANGE / PRICE_CHANGE</div>
<div class="muted">No customer-impacting changes are recorded in current session.</div>`;

                              const html = buildPortalHtml({
                                customerName: detail.master.name,
                                customerId: detail.id,
                                orderId: order.id,
                                status: order.master.status,
                                createdAtIso: safeIso(order.master.createdAt).slice(0, 19),
                                shippingAddress: shipAddr || '(no shipping address)',
                                itemsHtml,
                                milestonesHtml,
                                billing,
                                changeSummaryHtml,
                              });

                              downloadTextFile({
                                filename: `CustomerPortal-${detail.id}-${portalOrderId}.html`,
                                content: html,
                                mime: 'text/html;charset=utf-8',
                              });
                            }}
                          >
                            导出HTML
                          </Button>
                          <Button
                            variant="outline"
                            className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase bg-white"
                            disabled={!portalOrderId}
                            onClick={async () => {
                              if (!portalOrderId || !detail) return;
                              const order = await salesRepo.findById(portalOrderId);
                              if (!order) return;
                              const shipAddr = String(order.extension.shippingAddress || '').trim()
                                || (detail.extension.addresses.find(a => a.isDefaultShipping) ? `${detail.extension.addresses.find(a => a.isDefaultShipping)?.city} • ${detail.extension.addresses.find(a => a.isDefaultShipping)?.line1}` : '');

                              const billing = portalBilling || (await getPortalBillingSummaryForOrder(portalOrderId));
                              const itemsHtml = `<table>
  <thead><tr><th>SKU</th><th>Product</th><th style="text-align:right">Qty</th><th style="text-align:right">Unit</th><th style="text-align:right">Line total</th></tr></thead>
  <tbody>
    ${order.items.map(it => `<tr>
      <td class="mono">${escapeHtml(it.skuId)}</td>
      <td>${escapeHtml(it.productName)}</td>
      <td style="text-align:right">${escapeHtml(String(it.quantity))}</td>
      <td style="text-align:right">${escapeHtml(order.master.currency)} ${escapeHtml(String(Math.round(it.unitPrice * 100) / 100))}</td>
      <td style="text-align:right">${escapeHtml(order.master.currency)} ${escapeHtml(String(Math.round(it.total * 100) / 100))}</td>
    </tr>`).join('')}
  </tbody>
</table>`;

                              const history = causalEngine.getFullHistory();
                              const milestones = history.filter(h => {
                                const sid = String(h.subjectId || '').trim();
                                const out: any = h.decisionOutput || {};
                                const outOrderId = String(out.orderId || '').trim();
                                if (sid === portalOrderId) return true;
                                if (outOrderId === portalOrderId) return true;
                                return false;
                              }).filter(h => ['OrderSubmitted', 'ShipmentDelivered@v1', 'LogisticsShipmentDelivered@v1', 'OrderPaymentReceived@v1'].includes(String(h.eventType)));

                              const milestonesHtml = `<table>
  <thead><tr><th>Time</th><th>Milestone</th></tr></thead>
  <tbody>
    ${milestones.slice(-12).map(m => `<tr><td class="mono">${escapeHtml(safeIso(m.occurredOn).slice(0, 19))}</td><td>${escapeHtml(String(m.eventType))}</td></tr>`).join('') || '<tr><td class="mono">-</td><td>No milestones yet.</td></tr>'}
  </tbody>
</table>`;

                              const changeSummaryHtml = `<div class="muted">Customer-impacting changes recorded: <b>0</b></div>
<div class="muted">Reason codes: DATE_CHANGE / ADDRESS_CHANGE / SCOPE_CHANGE / PRICE_CHANGE</div>
<div class="muted">No customer-impacting changes are recorded in current session.</div>`;

                              const html = buildPortalHtml({
                                customerName: detail.master.name,
                                customerId: detail.id,
                                orderId: order.id,
                                status: order.master.status,
                                createdAtIso: safeIso(order.master.createdAt).slice(0, 19),
                                shippingAddress: shipAddr || '(no shipping address)',
                                itemsHtml,
                                milestonesHtml,
                                billing,
                                changeSummaryHtml,
                              });

                              const w = window.open('', '_blank');
                              if (!w) return;
                              w.document.open();
                              w.document.write(html);
                              w.document.close();
                              w.focus();
                              w.print();
                            }}
                          >
                            打印
                          </Button>
                        </div>
                      </div>

                      <div className="mt-6 grid grid-cols-12 gap-4">
                        <div className="col-span-12 lg:col-span-5">
                          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Select order</div>
                          <select
                            value={portalOrderId}
                            onChange={async (e) => {
                              const oid = String(e.target.value || '').trim();
                              setPortalOrderId(oid);
                              if (!oid) return;
                              setPortalBillingError(null);
                              setPortalBillingLoading(true);
                              try {
                                const b = await getPortalBillingSummaryForOrder(oid);
                                setPortalBilling(b);
                              } catch (err: any) {
                                setPortalBillingError(err?.message || 'Failed to compute billing summary.');
                              } finally {
                                setPortalBillingLoading(false);
                              }
                            }}
                            className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                          >
                            {portalOrders.map(o => (
                              <option key={o.id} value={o.id}>{o.id} • {o.master.status} • ¥{Number(o.master.totalAmount || 0).toLocaleString()}</option>
                            ))}
                            {portalOrders.length === 0 && <option value="">(no orders)</option>}
                          </select>
                        </div>
                        <div className="col-span-12 lg:col-span-7">
                          <div className="grid grid-cols-4 gap-3">
                            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                              <div className="text-[8px] font-black text-slate-400 uppercase">Contract</div>
                              <div className="text-[11px] font-black text-slate-900">{portalBillingLoading ? '...' : `¥${(portalBilling?.contractAmount || 0).toLocaleString()}`}</div>
                            </div>
                            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                              <div className="text-[8px] font-black text-slate-400 uppercase">Recognized</div>
                              <div className="text-[11px] font-black text-slate-900">{portalBillingLoading ? '...' : `¥${(portalBilling?.recognizedRevenue || 0).toLocaleString()}`}</div>
                            </div>
                            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                              <div className="text-[8px] font-black text-slate-400 uppercase">Paid</div>
                              <div className="text-[11px] font-black text-slate-900">{portalBillingLoading ? '...' : `¥${(portalBilling?.paidAmount || 0).toLocaleString()}`}</div>
                            </div>
                            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                              <div className="text-[8px] font-black text-slate-400 uppercase">Outstanding</div>
                              <div className="text-[11px] font-black text-slate-900">{portalBillingLoading ? '...' : `¥${(portalBilling?.outstandingAmount || 0).toLocaleString()}`}</div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </Card>

                    {portalOrderId ? (
                      <Card className="p-8 rounded-[3rem] bg-white border border-slate-100 shadow-sm">
                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Preview (in-app)</div>
                        <PortalPreviewBody customer={detail} orderId={portalOrderId} billing={portalBilling} />
                      </Card>
                    ) : (
                      <Card className="p-16 rounded-[3rem] bg-white border border-slate-100 shadow-sm text-center">
                        <div className="text-sm font-black text-slate-400">No orders for this customer.</div>
                      </Card>
                    )}
                  </div>
                )}

                {activeTab === 'GOV' && (
                  <div className="space-y-6">
                    <Card className="p-8 rounded-[3rem] bg-white border border-slate-100 shadow-sm">
                      <div className="flex items-end justify-between">
                        <div>
                          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Create customer case</div>
                          <div className="mt-1 text-xs text-slate-500 font-bold">Creates a real Governance ticket (ArbitrationTicket) linked to CRM.</div>
                          {caseError && <div className="mt-2 text-[10px] font-mono text-rose-600 break-words">{caseError}</div>}
                        </div>
                        <Button
                          className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase"
                          onClick={async () => {
                            setCaseError(null);
                            try {
                              await customerCaseService.openCase({
                                customerId: detail.id,
                                traceToken: `TRC-CUST-${detail.id}`,
                                severity: caseDraft.severity as any,
                                description: caseDraft.description,
                                category: 'RISK_ALERT',
                              });
                              setCaseDraft({ severity: 'HIGH', description: '' });
                              await loadSelected(detail.id);
                            } catch (e: any) {
                              setCaseError(e?.message || 'Failed to open case.');
                            }
                          }}
                        >
                          Open case
                        </Button>
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-4">
                        <div>
                          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Severity</div>
                          <select
                            value={caseDraft.severity}
                            onChange={(e) => setCaseDraft(d => ({ ...d, severity: e.target.value }))}
                            className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest"
                          >
                            <option value="LOW">LOW</option>
                            <option value="MED">MED</option>
                            <option value="HIGH">HIGH</option>
                            <option value="CRITICAL">CRITICAL</option>
                          </select>
                        </div>
                        <div>
                          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Description</div>
                          <input
                            value={caseDraft.description}
                            onChange={(e) => setCaseDraft(d => ({ ...d, description: e.target.value }))}
                            className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono"
                          />
                        </div>
                      </div>
                    </Card>

                    <Card className="p-0 overflow-hidden border-none shadow-2xl rounded-[3rem] bg-white">
                      <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-10 py-6 text-[9px] font-black uppercase tracking-widest italic">
                        <div className="col-span-3">Ticket</div>
                        <div className="col-span-3">Status</div>
                        <div className="col-span-2">Severity</div>
                        <div className="col-span-4">Description</div>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {(crm360?.openTickets || []).map((t: any) => (
                          <div key={t.id} className="px-10 py-5 hover:bg-slate-50 transition-colors">
                            <div className="grid grid-cols-12 items-start">
                              <div className="col-span-3 text-[10px] font-mono text-slate-700">{t.id}</div>
                              <div className="col-span-3 text-[10px] font-black text-slate-900">{t.status}</div>
                              <div className="col-span-2 text-[10px] font-black text-slate-900">{t.severity}</div>
                              <div className="col-span-4 text-[10px] font-mono text-slate-600 break-words">{t.description}</div>
                            </div>
                            <div className="mt-3 flex justify-end">
                              <Button
                                variant="outline"
                                className="h-8 px-3 rounded-xl text-[10px] font-black uppercase bg-white"
                                onClick={async () => {
                                  const next = expandedTicketId === t.id ? null : t.id;
                                  setExpandedTicketId(next);
                                  setEvidence(null);
                                  setEvidenceError(null);
                                  setEvidenceNoteDraft('');
                                  if (!next) return;
                                  setEvidenceLoading(true);
                                  try {
                                    const bundle = await customerEvidenceService.buildEvidence({
                                      customerId: detail.id,
                                      ticketId: t.id,
                                      triggerLogId: t.triggerLogId,
                                      traceToken: t.sourceTraceToken,
                                    });
                                    setEvidence(bundle);
                                  } catch (e: any) {
                                    setEvidenceError(e?.message || 'Failed to load evidence.');
                                  } finally {
                                    setEvidenceLoading(false);
                                  }
                                }}
                              >
                                {expandedTicketId === t.id ? 'Hide evidence' : 'Show evidence'}
                              </Button>
                            </div>
                            {expandedTicketId === t.id && (
                              <div className="mt-5 space-y-4">
                                {evidenceLoading && (
                                  <div className="text-[10px] font-black text-slate-300 uppercase tracking-widest animate-pulse">Loading evidence...</div>
                                )}
                                {evidenceError && (
                                  <div className="text-[10px] font-mono text-rose-600 break-words">{evidenceError}</div>
                                )}
                                {evidence && (
                                  <>
                                    <div className="grid grid-cols-3 gap-4">
                                      <Card className="p-4 rounded-2xl bg-white border border-slate-100">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Orders</div>
                                        <div className="mt-1 text-xl font-black text-slate-900">{evidence.orders.length}</div>
                                      </Card>
                                      <Card className="p-4 rounded-2xl bg-white border border-slate-100">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">WMS moves</div>
                                        <div className="mt-1 text-xl font-black text-slate-900">{evidence.wms.length}</div>
                                      </Card>
                                      <Card className="p-4 rounded-2xl bg-white border border-slate-100">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Ledger lines</div>
                                        <div className="mt-1 text-xl font-black text-slate-900">{evidence.ledger.length}</div>
                                      </Card>
                                    </div>

                                    <Card className="p-6 rounded-[2rem] bg-white border border-slate-100">
                                      <div className="flex items-end justify-between">
                                        <div>
                                          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Attach evidence note (Extension)</div>
                                          <div className="mt-1 text-xs text-slate-500 font-bold">
                                            Stored in `FinanceAggregate.acceptanceSuite` and linked to this ticket trigger.
                                          </div>
                                        </div>
                                        <Button
                                          className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase"
                                          onClick={async () => {
                                            await governanceNoteService.addDebugNote({
                                              triggerEventId: String(t.triggerLogId),
                                              subjectId: String(t.id),
                                              traceToken: String(t.sourceTraceToken),
                                              note: evidenceNoteDraft,
                                            });
                                            setEvidenceNoteDraft('');
                                          }}
                                        >
                                          Save note
                                        </Button>
                                      </div>
                                      <textarea
                                        value={evidenceNoteDraft}
                                        onChange={(e) => setEvidenceNoteDraft(e.target.value)}
                                        className="mt-4 w-full min-h-[110px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                                      />
                                    </Card>

                                    <Card className="p-0 overflow-hidden border-none shadow-sm rounded-[2rem] bg-white">
                                      <div className="grid grid-cols-12 bg-slate-900 text-white/60 px-6 py-3 text-[9px] font-black uppercase tracking-widest">
                                        <div className="col-span-3">Order</div>
                                        <div className="col-span-3">Status</div>
                                        <div className="col-span-3">Amount</div>
                                        <div className="col-span-3">Created</div>
                                      </div>
                                      <div className="divide-y divide-slate-100">
                                        {evidence.orders.map(o => (
                                          <div key={o.orderId} className="grid grid-cols-12 px-6 py-4 items-start">
                                            <div className="col-span-3 text-[10px] font-mono text-slate-700">{o.orderId}</div>
                                            <div className="col-span-3 text-[10px] font-black text-slate-900">{o.status}</div>
                                            <div className="col-span-3 text-[10px] font-mono text-slate-700">¥{o.totalAmount.toLocaleString()}</div>
                                            <div className="col-span-3 text-[10px] font-mono text-slate-500">{o.createdAt}</div>
                                          </div>
                                        ))}
                                        {evidence.orders.length === 0 && (
                                          <div className="px-6 py-6 text-sm font-bold text-slate-400">No orders found for this customer scope.</div>
                                        )}
                                      </div>
                                    </Card>

                                    <Card className="p-0 overflow-hidden border-none shadow-sm rounded-[2rem] bg-white">
                                      <div className="grid grid-cols-12 bg-slate-900 text-white/60 px-6 py-3 text-[9px] font-black uppercase tracking-widest">
                                        <div className="col-span-3">When</div>
                                        <div className="col-span-3">Event</div>
                                        <div className="col-span-6">Payload</div>
                                      </div>
                                      <div className="divide-y divide-slate-100 max-h-[320px] overflow-y-auto custom-scrollbar">
                                        {evidence.events.map(ev => (
                                          <div key={ev.id} className="grid grid-cols-12 px-6 py-4 items-start">
                                            <div className="col-span-3 text-[10px] font-mono text-slate-500">{ev.occurredOn}</div>
                                            <div className="col-span-3 text-[10px] font-black text-slate-900">{ev.eventType}</div>
                                            <div className="col-span-6 text-[10px] font-mono text-slate-600 break-words">{JSON.stringify(ev.payload)}</div>
                                          </div>
                                        ))}
                                        {evidence.events.length === 0 && (
                                          <div className="px-6 py-6 text-sm font-bold text-slate-400">No events found.</div>
                                        )}
                                      </div>
                                    </Card>

                                    <Card className="p-0 overflow-hidden border-none shadow-sm rounded-[2rem] bg-white">
                                      <div className="grid grid-cols-12 bg-slate-900 text-white/60 px-6 py-3 text-[9px] font-black uppercase tracking-widest">
                                        <div className="col-span-3">SKU</div>
                                        <div className="col-span-2">Type</div>
                                        <div className="col-span-3">Reference</div>
                                        <div className="col-span-2 text-right">Qty</div>
                                        <div className="col-span-2 text-right">Value</div>
                                      </div>
                                      <div className="divide-y divide-slate-100 max-h-[320px] overflow-y-auto custom-scrollbar">
                                        {evidence.wms.map((m, idx) => (
                                          <div key={`${m.skuId}-${idx}`} className="grid grid-cols-12 px-6 py-4 items-start">
                                            <div className="col-span-3 text-[10px] font-mono text-slate-700">{m.skuId}</div>
                                            <div className="col-span-2 text-[10px] font-black text-slate-900">{m.type}</div>
                                            <div className="col-span-3 text-[10px] font-mono text-slate-600">{m.referenceId}</div>
                                            <div className="col-span-2 text-right text-[10px] font-mono text-slate-700">{m.quantity}</div>
                                            <div className="col-span-2 text-right text-[10px] font-mono text-slate-700">{m.totalValueChange}</div>
                                          </div>
                                        ))}
                                        {evidence.wms.length === 0 && (
                                          <div className="px-6 py-6 text-sm font-bold text-slate-400">No WMS movements found.</div>
                                        )}
                                      </div>
                                    </Card>

                                    <Card className="p-0 overflow-hidden border-none shadow-sm rounded-[2rem] bg-white">
                                      <div className="grid grid-cols-12 bg-slate-900 text-white/60 px-6 py-3 text-[9px] font-black uppercase tracking-widest">
                                        <div className="col-span-3">Date</div>
                                        <div className="col-span-2">Account</div>
                                        <div className="col-span-2">Dir</div>
                                        <div className="col-span-2 text-right">Amount</div>
                                        <div className="col-span-3">Trigger</div>
                                      </div>
                                      <div className="divide-y divide-slate-100 max-h-[320px] overflow-y-auto custom-scrollbar">
                                        {evidence.ledger.map(l => (
                                          <div key={l.id} className="grid grid-cols-12 px-6 py-4 items-start">
                                            <div className="col-span-3 text-[10px] font-mono text-slate-500">{l.date}</div>
                                            <div className="col-span-2 text-[10px] font-mono text-slate-700">{l.account}</div>
                                            <div className="col-span-2 text-[10px] font-black text-slate-900">{l.direction}</div>
                                            <div className="col-span-2 text-right text-[10px] font-mono text-slate-700">{l.amount}</div>
                                            <div className="col-span-3 text-[10px] font-mono text-slate-600 break-words">{l.triggerEventId}</div>
                                          </div>
                                        ))}
                                        {evidence.ledger.length === 0 && (
                                          <div className="px-6 py-6 text-sm font-bold text-slate-400">No ledger lines found.</div>
                                        )}
                                      </div>
                                    </Card>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                        {(crm360?.openTickets || []).length === 0 && (
                          <div className="px-10 py-10 text-sm font-bold text-slate-400">No open tickets for this customer.</div>
                        )}
                      </div>
                    </Card>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const customerPlugin: PluginDefinition = {
  id: 'customer',
  name: '客户中心 (CRM)',
  version: '1.0.0',
  icon: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2a3 3 0 00-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857M12 12a4 4 0 10-4-4 4 4 0 004 4z" />
    </svg>
  ),
  component: CustomerView,
};


