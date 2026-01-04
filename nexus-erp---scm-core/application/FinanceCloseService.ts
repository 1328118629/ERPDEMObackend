import { financeCausalService } from './FinanceCausalService';
import { financeRepo } from '../infrastructure/FinanceRepo';
import { financeService } from './FinanceService';
import { procurementRepo } from '../infrastructure/ProcurementRepo';
import { procurementService } from './ProcurementService';
import { salesService } from './SalesService';
import { buildP2PProjection } from './projections/p2pProjection';

export type CloseResult = {
  ok: boolean;
  issues: string[];
  error: string | null;
};

export type FinanceCloseOutcome = {
  o2c: CloseResult;
  p2p: CloseResult;
  createdTicketIds: string[];
};

async function ensureTicket(params: {
  triggerEventId: string;
  traceToken: string;
  description: string;
  createdTicketIds: string[];
}): Promise<void> {
  const triggerEventId = String(params.triggerEventId || '').trim();
  const traceToken = String(params.traceToken || '').trim();
  const description = String(params.description || '').trim();
  if (!triggerEventId) return;
  try {
    const t = await financeService.ensureGovernanceTicketForTrigger({
      kind: 'MANUAL_REVIEW_ESCALATION',
      triggerEventId,
      traceToken,
      actor: 'SYSTEM',
      category: 'RISK_ALERT',
      severity: 'HIGH',
      description,
    });
    await financeService.markTicketInvestigatingByTrigger({ triggerEventId, actor: 'SYSTEM' });
    if (!params.createdTicketIds.includes(t.id)) params.createdTicketIds.push(t.id);
  } catch {
    // best-effort only
  }
}

export class FinanceCloseService {
  /**
   * Close O2C financially (revenue, COGS, cash receipt, AR clearing), or return issues.
   * This is intentionally explicit (does not depend on capability wiring).
   */
  async closeO2C(params: { orderId: string }): Promise<CloseResult> {
    const orderId = String(params.orderId || '').trim();
    if (!orderId) throw new Error('orderId is required.');

    const findRow = async () => {
      const rows = await financeCausalService.getO2CReconciliation();
      const r = rows.find((x) => x.orderId === orderId);
      if (!r) throw new Error(`O2C row not found: ${orderId}`);
      return r;
    };

    try {
      let cur = await findRow();
      if (!cur.hasShipment || (cur.outboundMoves > 0 && cur.outboundLotsUsed === 0)) {
        throw new Error('Shipment is not ready for financial close. Ship by lot in Sales, then close again.');
      }

      if (cur.postedRevenue <= 0.0001) {
        await financeService.postWithRule({
          ruleCode: 'O2C_REVENUE',
          amount: cur.totalAmount,
          traceToken: cur.traceToken,
          triggerEventId: `manual:o2c:revenue:${cur.orderId}`,
          sourceId: cur.orderId,
          description: `[O2C] Financial close: revenue posting for order ${cur.orderId}`,
        });
      }

      cur = await findRow();
      const revenueDelta = Number(cur.totalAmount) - Number(cur.postedRevenue);
      if (cur.hasShipment && revenueDelta > 0.01) {
        await financeService.postWithRule({
          ruleCode: 'O2C_REVENUE',
          amount: revenueDelta,
          traceToken: cur.traceToken,
          triggerEventId: `manual:o2c:revenue_delta:${cur.orderId}`,
          sourceId: cur.orderId,
          description: `[O2C] Financial close: revenue delta posting for order ${cur.orderId} (delta=${revenueDelta})`,
        });
      }
      cur = await findRow();
      if (cur.postedCogs <= 0.0001 || Math.abs(Number(cur.cogsDelta)) > 1e-6) {
        await financeService.postWithRule({
          ruleCode: 'O2C_FULFILL',
          amount: cur.wmsOutboundCost,
          traceToken: cur.traceToken,
          triggerEventId: `manual:o2c:cogs:${cur.orderId}`,
          sourceId: cur.orderId,
          description: `[O2C] Financial close: COGS posting (from WMS) for order ${cur.orderId}`,
        });
      }

      cur = await findRow();
      if (!cur.hasPayment) {
        await salesService.receiveOrderPayment(cur.orderId, cur.totalAmount, cur.traceToken);
      }

      cur = await findRow();
      const arOutstanding = Math.max(0, Number(cur.arBalance) || 0);
      if (cur.hasPayment && (cur.postedPayment <= 0.0001 || arOutstanding > 0.01)) {
        if (arOutstanding > 0.01) {
          await financeService.postWithRule({
            ruleCode: 'O2C_PAYMENT',
            amount: arOutstanding,
            traceToken: cur.traceToken,
            triggerEventId: `manual:o2c:payment:${cur.orderId}`,
            sourceId: cur.orderId,
            description: `[O2C] Financial close: payment posting (AR clearing) for order ${cur.orderId}`,
          });
        }
      }

      cur = await findRow();
      if (!cur.isClosed) {
        return { ok: false, issues: cur.issues || [], error: `Financial close not reached. Issues: ${(cur.issues || []).join(', ')}` };
      }
      return { ok: true, issues: cur.issues || [], error: null };
    } catch (e: any) {
      const msg = String(e?.message || e || 'O2C close failed.');
      try {
        const cur = await findRow();
        return { ok: false, issues: cur.issues || [], error: msg };
      } catch {
        return { ok: false, issues: [], error: msg };
      }
    }
  }

  /**
   * Close P2P financially. Unlike the old UI-only flow, this explicitly posts missing rules
   * to make it deterministic and runnable.
   */
  async closeP2P(params: { poId: string; traceTokenOverride?: string }): Promise<CloseResult> {
    const poId = String(params.poId || '').trim();
    if (!poId) throw new Error('poId is required.');
    const traceToken = String(params.traceTokenOverride || `TRC-PO-${poId}`);

    try {
      const findProj = async () => {
        const proj = await buildP2PProjection(poId);
        if (!proj) throw new Error(`P2P projection not found: ${poId}`);
        return proj;
      };

      let cur = await findProj();

      // 0) Ensure PO approval exists (may trigger accrual via capability) but do not depend on it.
      if (cur.metrics.postedAccrual <= 0.0001) {
        try {
          await procurementService.approveOrder(poId, 'Financial close (P2P)', traceToken);
        } catch {
          // ignore
        }
      }

      cur = await findProj();

      // 0b) Explicit accrual posting if still missing.
      if (cur.metrics.postedAccrual <= 0.0001) {
        const poAgg = await procurementRepo.findById(poId);
        if (!poAgg) throw new Error(`PO not found: ${poId}`);
        await financeService.postWithRule({
          ruleCode: 'P2P_ACCRUAL',
          amount: Number(poAgg.master.totalAmount) || 0,
          traceToken,
          triggerEventId: `manual:p2p:accrual:${poId}`,
          sourceId: poId,
          description: `[P2P] Financial close: accrual posting for po ${poId}`,
        });
      }

      cur = await findProj();
      if (cur.metrics.receivedValue <= 0.0001) {
        throw new Error('GR is required for P2P close. Receive goods in Inbound, then close again.');
      }

      // 1) Explicit GR posting if missing.
      if (cur.metrics.postedGr <= 0.0001) {
        await financeService.postWithRule({
          ruleCode: 'P2P_GR',
          amount: cur.metrics.receivedValue,
          traceToken,
          triggerEventId: `manual:p2p:gr:${poId}`,
          sourceId: poId,
          description: `[P2P] Financial close: GR posting for po ${poId}`,
        });
      }

      cur = await findProj();

      // 2) Ensure invoice exists (business event).
      if (cur.metrics.invoicedAmount <= 0.0001) {
        const poAgg = await procurementRepo.findById(poId);
        if (!poAgg) throw new Error(`PO not found: ${poId}`);
        await financeService.receiveInvoice({
          poId,
          vendorId: String(poAgg.master.supplierId || ''),
          invoiceNo: `IV-${poId}-${Date.now().toString().slice(-6)}`,
          amount: Number(poAgg.master.totalAmount) || 0,
          traceTokenOverride: traceToken,
        } as any);
      }

      cur = await findProj();
      if (cur.metrics.matchStatusCode !== 3) {
        return { ok: false, issues: cur.issues || [], error: `P2P is not matched yet. matchStatusCode=${cur.metrics.matchStatusCode}.` };
      }

      // 3) Explicit match posting if missing.
      if (cur.metrics.postedMatch <= 0.0001) {
        await financeService.postWithRule({
          ruleCode: 'P2P_MATCH',
          amount: cur.metrics.invoicedAmount,
          traceToken,
          triggerEventId: `manual:p2p:match:${poId}`,
          sourceId: poId,
          description: `[P2P] Financial close: match posting for po ${poId}`,
        });
      }

      cur = await findProj();

      // 4) Ensure payment exists (business event).
      if (cur.metrics.paidAmount <= 0.0001) {
        await financeService.releasePayment(poId, undefined as any, traceToken);
      }

      cur = await findProj();

      // 4b) Explicit payment posting if missing (sometimes blocked by gating).
      if (cur.metrics.paidAmount > 0.0001 && cur.metrics.postedPayment <= 0.0001) {
        await financeService.postWithRule({
          ruleCode: 'P2P_PAYMENT',
          amount: cur.metrics.paidAmount,
          traceToken,
          triggerEventId: `manual:p2p:payment:${poId}`,
          sourceId: poId,
          description: `[P2P] Financial close: payment posting for po ${poId}`,
        });
      }

      cur = await findProj();
      if (!cur.isClosed) {
        return { ok: false, issues: cur.issues || [], error: `P2P financial close not reached. Issues: ${(cur.issues || []).join(', ')}` };
      }
      return { ok: true, issues: cur.issues || [], error: null };
    } catch (e: any) {
      const msg = String(e?.message || e || 'P2P close failed.');
      try {
        const p = await buildP2PProjection(poId);
        return { ok: false, issues: p?.issues || [], error: msg };
      } catch {
        return { ok: false, issues: [], error: msg };
      }
    }
  }

  /**
   * Orchestrated "B-scope" close for a run: close O2C + P2P and open tickets for failures.
   */
  async closeIntegrated(params: { soId: string; poId: string; traceToken: string }): Promise<FinanceCloseOutcome> {
    const createdTicketIds: string[] = [];
    const traceToken = String(params.traceToken || '').trim();

    const o2c = await this.closeO2C({ orderId: params.soId });
    if (!o2c.ok) {
      await ensureTicket({
        triggerEventId: `manual:run:close:o2c:${params.soId}`,
        traceToken: traceToken || `TRC-SALES-${params.soId}`,
        description: `[RUN] O2C close failed for order=${params.soId}. error=${o2c.error || ''}`,
        createdTicketIds,
      });
    }

    const p2p = await this.closeP2P({ poId: params.poId, traceTokenOverride: traceToken || `TRC-PO-${params.poId}` });
    if (!p2p.ok) {
      await ensureTicket({
        triggerEventId: `manual:run:close:p2p:${params.poId}`,
        traceToken: traceToken || `TRC-PO-${params.poId}`,
        description: `[RUN] P2P close failed for po=${params.poId}. error=${p2p.error || ''}`,
        createdTicketIds,
      });
    }

    // Voucher solidification: freeze an immutable voucher pack for audit.
    try {
      const scope = o2c.ok && p2p.ok ? 'FINAL_CLOSE' : 'ATTEMPT_CLOSE';
      await financeService.solidifyVoucherPack({
        traceToken: traceToken || `TRC-INTEGRATED-${params.soId}-${params.poId}`,
        sourceIds: [params.soId, params.poId],
        scope,
        actor: 'SYSTEM',
      });
    } catch {
      // best-effort only; close outcome should still return
    }

    // Keep tickets list fresh for UI consumers that reload from repo.
    try {
      const agg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
      await financeRepo.save(agg);
    } catch {
      // ignore
    }

    return { o2c, p2p, createdTicketIds };
  }
}

export const financeCloseService = new FinanceCloseService();


