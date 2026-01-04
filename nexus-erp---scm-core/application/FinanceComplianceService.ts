import { z } from 'zod';
import { mdmService } from './MdmService';
import { financeRepo } from '../infrastructure/FinanceRepo';
import { buildO2CProjection } from './projections/o2cProjection';

export type VatDraftStatus = 'DRAFT' | 'APPROVED' | 'VOID';

export type VatDraft = {
  kind: 'VAT_DRAFT_V1';
  id: string;
  orderId: string;
  traceToken: string;
  taxCodeId: string;
  taxCode: string;
  taxRate: number;
  pricingIncludesVat: boolean;
  netAmount: number;
  vatAmount: number;
  grossAmount: number;
  status: VatDraftStatus;
  createdAtIso: string;
  approvedAtIso?: string;
  approvedBy?: string;
};

export type FinanceApprovalStatus = 'OPEN' | 'APPROVED' | 'REJECTED';

export type FinanceApproval = {
  kind: 'FIN_APPROVAL_V1';
  id: string;
  subjectType: 'VAT_DRAFT_V1';
  subjectId: string;
  traceToken: string;
  requestedBy: string;
  requestedAtIso: string;
  status: FinanceApprovalStatus;
  decidedAtIso?: string;
  decidedBy?: string;
  decisionNote?: string;
};

function stableId(prefix: string, seed: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const hex = (h >>> 0).toString(16).padStart(8, '0').slice(-8);
  return `${prefix}-${hex}`;
}

export class FinanceComplianceService {
  private readonly fiscalPeriodId = 'FY2024-LIVE';

  async listVatDrafts(params: { orderId?: string; traceToken?: string } = {}): Promise<VatDraft[]> {
    const orderId = String(params.orderId || '').trim();
    const traceToken = String(params.traceToken || '').trim();
    const agg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);
    const suite = Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [];
    return suite
      .filter((x: any) => x?.kind === 'VAT_DRAFT_V1')
      .filter((x: any) => (orderId ? String(x.orderId || '') === orderId : true))
      .filter((x: any) => (traceToken ? String(x.traceToken || '') === traceToken : true))
      .slice()
      .reverse();
  }

  async listApprovals(params: { subjectId?: string; traceToken?: string } = {}): Promise<FinanceApproval[]> {
    const subjectId = String(params.subjectId || '').trim();
    const traceToken = String(params.traceToken || '').trim();
    const agg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);
    const suite = Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [];
    return suite
      .filter((x: any) => x?.kind === 'FIN_APPROVAL_V1')
      .filter((x: any) => (subjectId ? String(x.subjectId || '') === subjectId : true))
      .filter((x: any) => (traceToken ? String(x.traceToken || '') === traceToken : true))
      .slice()
      .reverse();
  }

  async createVatDraft(input: unknown): Promise<VatDraft> {
    const schema = z.object({
      orderId: z.string().min(1),
      taxCodeId: z.string().min(1),
      pricingIncludesVat: z.boolean().optional(),
      actor: z.string().min(1).optional(),
    });
    const params = schema.parse(input);
    const orderId = String(params.orderId).trim();
    const taxCodeId = String(params.taxCodeId).trim();
    const pricingIncludesVat = params.pricingIncludesVat !== false;
    const actor = String(params.actor || 'SYSTEM').trim() || 'SYSTEM';

    const projection = await buildO2CProjection(orderId);
    if (!projection) throw new Error(`O2C projection not found for orderId=${orderId}`);

    const taxCodes = await mdmService.listTaxCodes();
    const tax = taxCodes.find((t) => String(t.id) === taxCodeId);
    if (!tax) throw new Error(`Tax code not found: ${taxCodeId}`);
    const rate = Number((tax as any).rate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 1) throw new Error('Invalid tax rate.');

    const grossAmount = Number(projection.metrics.totalAmount || 0);
    const postedRevenue = Number(projection.metrics.postedRevenue || 0);
    const basis = postedRevenue > 0.0001 ? postedRevenue : grossAmount;

    const netAmount = pricingIncludesVat ? basis / (1 + rate) : basis;
    const vatAmount = pricingIncludesVat ? basis - netAmount : netAmount * rate;
    const gross = pricingIncludesVat ? basis : netAmount + vatAmount;

    const id = stableId('VAT', `${orderId}|${taxCodeId}|${pricingIncludesVat}|${Math.round(gross * 100)}`);
    const nowIso = new Date().toISOString();

    const agg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);
    const suite = Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [];
    const existing = suite.find((x: any) => x?.kind === 'VAT_DRAFT_V1' && String(x.id) === id && x.status !== 'VOID');
    if (existing) return existing as VatDraft;

    const draft: VatDraft = {
      kind: 'VAT_DRAFT_V1',
      id,
      orderId,
      traceToken: String(projection.traceToken || ''),
      taxCodeId,
      taxCode: String((tax as any).code || ''),
      taxRate: rate,
      pricingIncludesVat,
      netAmount: Math.round(netAmount * 100) / 100,
      vatAmount: Math.round(vatAmount * 100) / 100,
      grossAmount: Math.round(gross * 100) / 100,
      status: 'DRAFT',
      createdAtIso: nowIso,
    };

    suite.push(draft);
    suite.push({
      kind: 'FINANCE_EXT_NOTE',
      category: 'MANUAL_REVIEW',
      triggerEventId: `vat_draft:${id}`,
      subjectId: orderId,
      actor,
      note: `[VAT] Draft created. tax=${draft.taxCode} rate=${draft.taxRate} gross=${draft.grossAmount} vat=${draft.vatAmount} includesVat=${draft.pricingIncludesVat}`,
      createdAt: nowIso,
    });
    agg.acceptanceSuite = suite;
    await financeRepo.save(agg);

    return draft;
  }

  async requestApprovalForVatDraft(input: unknown): Promise<FinanceApproval> {
    const schema = z.object({
      vatDraftId: z.string().min(1),
      requestedBy: z.string().min(1),
    });
    const params = schema.parse(input);
    const vatDraftId = String(params.vatDraftId).trim();
    const requestedBy = String(params.requestedBy).trim();

    const agg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);
    const suite = Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [];
    const draft = suite.find((x: any) => x?.kind === 'VAT_DRAFT_V1' && String(x.id) === vatDraftId) as VatDraft | undefined;
    if (!draft) throw new Error('VAT draft not found.');

    const existing = suite.find((x: any) => x?.kind === 'FIN_APPROVAL_V1' && x.subjectType === 'VAT_DRAFT_V1' && x.subjectId === vatDraftId && x.status === 'OPEN');
    if (existing) return existing as FinanceApproval;

    const id = stableId('APR', `${vatDraftId}|${requestedBy}|OPEN`);
    const approval: FinanceApproval = {
      kind: 'FIN_APPROVAL_V1',
      id,
      subjectType: 'VAT_DRAFT_V1',
      subjectId: vatDraftId,
      traceToken: draft.traceToken,
      requestedBy,
      requestedAtIso: new Date().toISOString(),
      status: 'OPEN',
    };
    suite.push(approval);
    agg.acceptanceSuite = suite;
    await financeRepo.save(agg);
    return approval;
  }

  async approveVatDraft(input: unknown): Promise<VatDraft> {
    const schema = z.object({
      vatDraftId: z.string().min(1),
      approvedBy: z.string().min(1),
      note: z.string().optional(),
    });
    const params = schema.parse(input);
    const vatDraftId = String(params.vatDraftId).trim();
    const approvedBy = String(params.approvedBy).trim();
    const note = String(params.note || '').trim();

    const agg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);
    const suite = Array.isArray(agg.acceptanceSuite) ? agg.acceptanceSuite : [];
    const idx = suite.findIndex((x: any) => x?.kind === 'VAT_DRAFT_V1' && String(x.id) === vatDraftId);
    if (idx < 0) throw new Error('VAT draft not found.');

    const draft = suite[idx] as VatDraft;
    if (draft.status === 'VOID') throw new Error('VAT draft is VOID.');

    const nowIso = new Date().toISOString();
    const next: VatDraft = { ...draft, status: 'APPROVED', approvedAtIso: nowIso, approvedBy };
    suite[idx] = next;

    // Close open approvals for this draft
    for (let i = 0; i < suite.length; i++) {
      const a = suite[i] as any;
      if (a?.kind !== 'FIN_APPROVAL_V1') continue;
      if (a.subjectType !== 'VAT_DRAFT_V1') continue;
      if (String(a.subjectId) !== vatDraftId) continue;
      if (a.status !== 'OPEN') continue;
      suite[i] = { ...a, status: 'APPROVED', decidedAtIso: nowIso, decidedBy: approvedBy, decisionNote: note || undefined };
    }

    suite.push({
      kind: 'FINANCE_EXT_NOTE',
      category: 'MANUAL_REVIEW',
      triggerEventId: `vat_approve:${vatDraftId}`,
      subjectId: next.orderId,
      actor: approvedBy,
      note: `[VAT] Draft approved. ${note || ''}`.trim(),
      createdAt: nowIso,
    });

    agg.acceptanceSuite = suite;
    await financeRepo.save(agg);
    return next;
  }
}

export const financeComplianceService = new FinanceComplianceService();




















