
import {
    ProcurementAggregate,
    ProcurementMaster,
    ProcurementLineItem,
    MaterialRequirement,
    InvoiceType,
    Incoterms,
    PaymentTermCode,
    PriceBasis,
} from '../domains/procurement/domain';
import { procurementRepo } from '../infrastructure/ProcurementRepo';
import { supplierService } from './SupplierService';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { causalEngine } from '../core/CausalEngine';
import { NexusMinter } from './NexusMinter';
import { iamService } from './IamService';
import { financeService } from './FinanceService';
import {
  clearProcurementRequirementLink,
  getProcurementOrder,
  isProcurementBackendEnabled,
  linkProcurementRequirement,
  listProcurementOrders,
  listProcurementRequirements,
  updateProcurementCommitment,
  updateProcurementOrderStatus,
  updateProcurementRequirement,
  upsertProcurementOrder,
  upsertProcurementRequirement,
} from './services/ProcurementApi';

export class ProcurementService {
  private repo = procurementRepo;
  private useBackend(): boolean {
    const enabled = isProcurementBackendEnabled();
    if (!enabled) {
      throw new Error('Procurement backend is required. Set VITE_BACKEND_URL.');
    }
    return true;
  }

  /**
   * Submit a procurement requirement (request) for buyers to process.
   * This is the correct cross-department handoff from Sales/Planning into Procurement.
   */
  async submitRequirement(data: {
    sourceOrderId: string;
    skuId: string;
    requiredQty: number;
    requiredDateIso: string;
    urgency?: 'HIGH' | 'NORMAL';
    suggestedSupplierId?: string | null;
    suggestedSupplierName?: string | null;
    traceTokenOverride?: string;
    note?: string;
  }): Promise<string> {
    const sourceOrderId = String(data.sourceOrderId || '').trim();
    const skuId = String(data.skuId || '').trim();
    if (!sourceOrderId) throw new Error('sourceOrderId is required.');
    if (!skuId) throw new Error('skuId is required.');

    const requiredQty = Math.max(1, Math.floor(Number(data.requiredQty) || 0));
    const requiredDate = new Date(data.requiredDateIso);
    if (!Number.isFinite(requiredDate.getTime())) throw new Error('requiredDateIso is invalid.');

    const invItem = await inventoryRepo.findById(skuId);
    const skuName = invItem?.master.name || skuId;

    const traceToken = typeof data?.traceTokenOverride === 'string' && data.traceTokenOverride.trim()
      ? String(data.traceTokenOverride).trim()
      : `TRC-SALES-${sourceOrderId}`;

    // Idempotency: same order+sku+date+supplier -> reuse existing requirement id.
    const existingList = this.useBackend()
      ? (await listProcurementRequirements()).map(r => this.fromRequirementPayload(r))
      : await this.repo.findPendingRequirements();
    const existing = existingList.find(r =>
      String(r.sourceOrderId || '').trim() === sourceOrderId &&
      String(r.skuId || '').trim() === skuId &&
      new Date(r.requiredDate).toISOString().slice(0, 10) === requiredDate.toISOString().slice(0, 10) &&
      String(r.suggestedSupplierId || '') === String(data.suggestedSupplierId || '')
    );
    if (existing) return existing.id;

    const reqId = NexusMinter.mintRequirementId('PROC', 'REQ');
    const req = new MaterialRequirement(
      reqId,
      sourceOrderId,
      traceToken,
      skuId,
      skuName,
      requiredQty,
      requiredDate,
      'SALES_ORDER',
      null,
      data.urgency === 'HIGH' ? 'HIGH' : 'NORMAL',
      data.suggestedSupplierId || null,
      data.suggestedSupplierName || null,
      String(data.note || '').trim(),
    );
    if (this.useBackend()) {
      await upsertProcurementRequirement(this.toRequirementPayload(req));
    } else {
      // HMR safety: older in-memory repo instances might not have the new method yet.
      const repoAny = this.repo as any;
      if (typeof repoAny.addPendingRequirement === 'function') {
        await repoAny.addPendingRequirement(req);
      } else {
        const list = Array.isArray(repoAny.pendingRequirements) ? repoAny.pendingRequirements : [];
        const idx = list.findIndex((r: any) => r?.id === req.id);
        if (idx >= 0) list[idx] = req;
        else list.unshift(req);
        repoAny.pendingRequirements = list;
      }
    }

    await causalEngine.publishState({
      id: `ST-PROC-REQ-${Date.now()}`,
      eventType: 'PurchaseRequestSubmitted@v1',
      domainId: 'PROCUREMENT',
      traceToken,
      subjectId: reqId,
      idempotencyKey: `procurement:req:submit:${sourceOrderId}:${skuId}:${requiredDate.toISOString().slice(0, 10)}:${String(data.suggestedSupplierId || '')}`,
      decisionOutput: {
        requirementId: reqId,
        sourceOrderId,
        skuId,
        skuName,
        requiredQty,
        requiredDate: requiredDate.toISOString(),
        urgency: req.urgency,
        suggestedSupplierId: req.suggestedSupplierId,
        suggestedSupplierName: req.suggestedSupplierName,
        note: req.note,
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });

    return reqId;
  }

  async listPendingRequirements(): Promise<MaterialRequirement[]> {
    if (this.useBackend()) {
      const rows = await listProcurementRequirements();
      return rows.map((r) => this.fromRequirementPayload(r));
    }
    return await this.repo.findPendingRequirements();
  }

  async updateRequirement(params: {
    requirementId: string;
    requiredQty: number;
    requiredDateIso: string;
    urgency: 'HIGH' | 'NORMAL';
    suggestedSupplierId?: string | null;
    suggestedSupplierName?: string | null;
    note?: string;
    actor?: string;
  }): Promise<void> {
    const requirementId = String(params.requirementId || '').trim();
    if (!requirementId) throw new Error('requirementId is required.');

    const list = this.useBackend()
      ? (await listProcurementRequirements()).map(r => this.fromRequirementPayload(r))
      : await this.repo.findPendingRequirements();
    const req = list.find((r) => r.id === requirementId);
    if (!req) throw new Error(`Requirement not found: ${requirementId}`);

    const qty = Math.max(1, Math.floor(Number(params.requiredQty) || 0));
    const dt = new Date(params.requiredDateIso);
    if (!Number.isFinite(dt.getTime())) throw new Error('requiredDateIso is invalid.');

    const supplierId = params.suggestedSupplierId ? String(params.suggestedSupplierId).trim() : '';
    const supplierName = params.suggestedSupplierName ? String(params.suggestedSupplierName).trim() : '';

    req.requiredQty = qty;
    req.requiredDate = dt;
    req.urgency = params.urgency === 'HIGH' ? 'HIGH' : 'NORMAL';
    req.suggestedSupplierId = supplierId || null;
    req.suggestedSupplierName = supplierName || null;
    req.note = String(params.note || '').trim();

    if (this.useBackend()) {
      await updateProcurementRequirement(req.id, this.toRequirementPayload(req));
    } else {
      // Persist back (repo stores references, but keep explicit for future persistence impls).
      const repoAny = this.repo as any;
      if (typeof repoAny.addPendingRequirement === 'function') {
        await repoAny.addPendingRequirement(req);
      } else {
        const raw = Array.isArray(repoAny.pendingRequirements) ? repoAny.pendingRequirements : [];
        const idx = raw.findIndex((x: any) => x?.id === req.id);
        if (idx >= 0) raw[idx] = req;
        else raw.unshift(req);
        repoAny.pendingRequirements = raw;
      }
    }

    await causalEngine.publishState({
      id: `ST-PROC-REQ-UPD-${Date.now()}`,
      eventType: 'PurchaseRequestUpdated@v1',
      domainId: 'PROCUREMENT',
      traceToken: (req as any).traceToken || `TRC-SALES-${(req as any).sourceOrderId || 'UNKNOWN'}`,
      subjectId: requirementId,
      idempotencyKey: `procurement:req:update:${requirementId}:${qty}:${dt.toISOString().slice(0, 10)}:${supplierId}:${req.urgency}:${req.note}`,
      decisionOutput: {
        requirementId,
        sourceOrderId: (req as any).sourceOrderId || '',
        skuId: req.skuId,
        skuName: req.skuName,
        requiredQty: req.requiredQty,
        requiredDate: req.requiredDate.toISOString(),
        urgency: req.urgency,
        suggestedSupplierId: req.suggestedSupplierId,
        suggestedSupplierName: req.suggestedSupplierName,
        note: req.note,
        actor: String(params.actor || 'BUYER').trim(),
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async createPoFromRequirement(params: {
    requirementId: string;
    supplierId: string;
    qty: number;
    unitPrice: number;
    etaIso: string;
    currency?: string;
    taxRate?: number;
    invoiceType?: InvoiceType;
    incoterms?: Incoterms;
    paymentTermCode?: PaymentTermCode;
    priceBasis?: PriceBasis;
    receivingAddress?: string;
    receivingContactName?: string;
    receivingContactPhone?: string;
    buyerId?: string;
    buyerName?: string;
    remarks?: string;
  }): Promise<string> {
    const requirementId = String(params.requirementId || '').trim();
    const supplierId = String(params.supplierId || '').trim();
    if (!requirementId) throw new Error('requirementId is required.');
    if (!supplierId) throw new Error('supplierId is required.');

    const list = this.useBackend()
      ? (await listProcurementRequirements()).map(r => this.fromRequirementPayload(r))
      : await this.repo.findPendingRequirements();
    const req = list.find((r) => r.id === requirementId);
    if (!req) throw new Error(`Requirement not found: ${requirementId}`);

    const qty = Math.max(1, Math.floor(Number(params.qty) || 0));
    const unitPrice = Math.max(0, Number(params.unitPrice) || 0);
    const eta = new Date(params.etaIso);
    if (!Number.isFinite(eta.getTime())) throw new Error('etaIso is invalid.');

    const amount = Math.round(qty * unitPrice * 100) / 100;
    const traceToken = (req as any).traceToken || `TRC-SALES-${(req as any).sourceOrderId || 'UNKNOWN'}`;

    const poId = await this.createPO({
      supplierId,
      skuId: req.skuId,
      qty,
      unitPrice,
      amount,
      eta: eta.toISOString().slice(0, 10),
      traceTokenOverride: traceToken,
      requirements: [req],
      currency: params.currency,
      taxRate: params.taxRate,
      invoiceType: params.invoiceType,
      incoterms: params.incoterms,
      paymentTermCode: params.paymentTermCode,
      priceBasis: params.priceBasis,
      receivingAddress: params.receivingAddress,
      receivingContactName: params.receivingContactName,
      receivingContactPhone: params.receivingContactPhone,
      buyerId: params.buyerId,
      buyerName: params.buyerName,
      remarks: params.remarks,
    });

    await this.linkRequirementToPo(requirementId, poId);

    await causalEngine.publishState({
      id: `ST-PROC-REQ-LINK-${Date.now()}`,
      eventType: 'PurchaseRequestLinkedToPo@v1',
      domainId: 'PROCUREMENT',
      traceToken,
      subjectId: requirementId,
      idempotencyKey: `procurement:req:link:${requirementId}:${poId}`,
      decisionOutput: {
        requirementId,
        sourceOrderId: (req as any).sourceOrderId || '',
        poId,
        supplierId,
        skuId: req.skuId,
        qty,
        unitPrice,
        amount,
        eta: eta.toISOString(),
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });

    return poId;
  }

  async linkRequirementToPo(requirementId: string, poId: string): Promise<void> {
    if (this.useBackend()) {
      await linkProcurementRequirement(requirementId, poId);
      return;
    }
    const repoAny = this.repo as any;
    if (typeof repoAny.linkRequirementToPo === 'function') {
      await repoAny.linkRequirementToPo(requirementId, poId);
      return;
    }
    const list = Array.isArray(repoAny.pendingRequirements) ? repoAny.pendingRequirements : [];
    const r = list.find((x: any) => x?.id === requirementId);
    if (r) r.linkedPoId = poId;
  }

  async clearRequirementLink(requirementId: string): Promise<void> {
    if (this.useBackend()) {
      await clearProcurementRequirementLink(requirementId);
      return;
    }
    const repoAny = this.repo as any;
    if (typeof repoAny.clearRequirementLink === 'function') {
      await repoAny.clearRequirementLink(requirementId);
      return;
    }
    const list = Array.isArray(repoAny.pendingRequirements) ? repoAny.pendingRequirements : [];
    const r = list.find((x: any) => x?.id === requirementId);
    if (r) r.linkedPoId = null;
  }

  /** 🛒 IP-PROC-01: 创建采购订单 (待核准态) */
  async createPO(data: any): Promise<string> {
    const id = NexusMinter.mintRequirementId('PROC', 'PO');
    const supplier = await supplierService.getSupplierById(data.supplierId);
    const supplierName = supplier?.master.name || '未知供应商';
    const invItem = await inventoryRepo.findById(data.skuId);
    const skuName = invItem?.master.name || '自定义物料';

    const currency = String(data?.currency || 'CNY').trim() || 'CNY';
    const qty = Math.max(1, Math.floor(Number(data.qty) || 0));
    const unitPriceFromInput = Number(data?.unitPrice);
    const unitPrice = Number.isFinite(unitPriceFromInput) && unitPriceFromInput >= 0
      ? unitPriceFromInput
      : (Number(data.amount) / Math.max(1, qty));
    const computedAmount = Math.round(qty * unitPrice * 100) / 100;
    const totalAmount = Number.isFinite(Number(data.amount)) && Number(data.amount) > 0 ? Number(data.amount) : computedAmount;

    const taxRate = Math.max(0, Math.min(1, Number(data?.taxRate ?? 0.13)));
    const invoiceType = (String(data?.invoiceType || 'VAT_NORMAL').trim() as InvoiceType) || 'VAT_NORMAL';
    const incoterms = (String(data?.incoterms || 'DDP').trim() as Incoterms) || 'DDP';
    const paymentTermCode = (String(data?.paymentTermCode || 'PREPAID').trim() as PaymentTermCode) || 'PREPAID';
    const priceBasis = (String(data?.priceBasis || 'TAX_INCLUDED').trim() as PriceBasis) || 'TAX_INCLUDED';

    const receivingAddress = String(data?.receivingAddress || '').trim();
    const receivingContactName = String(data?.receivingContactName || '').trim();
    const receivingContactPhone = String(data?.receivingContactPhone || '').trim();
    const buyerId = String(data?.buyerId || '').trim();
    const buyerName = String(data?.buyerName || '').trim();
    const remarks = String(data?.remarks || '').trim();

    const master = new ProcurementMaster(
        id, data.supplierId, supplierName,
        totalAmount, currency, 'DRAFT', 'UNPAID',
        new Date(), new Date(data.eta),
        taxRate,
        invoiceType,
        incoterms,
        paymentTermCode,
        priceBasis,
        receivingAddress,
        receivingContactName,
        receivingContactPhone,
        buyerId,
        buyerName,
        remarks,
    );
    const lines = [
        new ProcurementLineItem(`L-${id}-01`, data.skuId, skuName, qty, 0, unitPrice)
    ];
    const requirements: MaterialRequirement[] = Array.isArray(data?.requirements) ? data.requirements : [];
    const agg = new ProcurementAggregate(master, lines, requirements, null);
    if (this.useBackend()) {
      await upsertProcurementOrder(this.toOrderPayload(agg));
    } else {
      await this.repo.save(agg);
    }

    const traceToken = typeof data?.traceTokenOverride === 'string' && data.traceTokenOverride.trim()
      ? String(data.traceTokenOverride).trim()
      : `TRC-PO-${id}`;

    await causalEngine.publishState({
        id: `ST-PO-INIT-${Date.now()}`,
        eventType: 'PurchaseRequestSubmitted@v1',
        domainId: 'PROCUREMENT',
        traceToken,
        subjectId: id,
        idempotencyKey: `procurement:po:create:${id}`,
        decisionOutput: {
          orderId: id,
          supplierId: data.supplierId,
          supplierName,
          totalAmount,
          currency,
          taxRate,
          invoiceType,
          incoterms,
          paymentTermCode,
          priceBasis,
          receivingAddress,
          receivingContactName,
          receivingContactPhone,
          buyerId,
          buyerName,
          remarks,
          items: lines.map(l => ({ skuId: l.skuId, qty: l.orderedQty, unitPrice: l.unitPrice })),
          legacyTraceToken: `TRC-PO-${id}`,
        },
        confidence: 1.0,
        occurredOn: new Date(),
        status: 'SUGGESTED'
    });
    return id;
  }

  /** ✅ IP-PROC-03: 核准采购订单 (带备注审计) */
  async submitOrder(id: string, note: string = '', traceTokenOverride?: string): Promise<void> {
      const agg = await this.loadOrder(id);
      if (!agg) return;
      const status = String(agg.master.status || '');
      if (status === 'SUBMITTED') return;
      if (status !== 'DRAFT' && status !== 'REJECTED') {
          throw new Error('PO must be draft or rejected before submit.');
      }

      const traceToken = typeof traceTokenOverride === 'string' && traceTokenOverride.trim()
        ? traceTokenOverride.trim()
        : `TRC-PO-${id}`;

      agg.master.status = 'SUBMITTED';
      if (this.useBackend()) {
          await updateProcurementOrderStatus(id, 'SUBMITTED', agg.master.paymentStatus);
      } else {
          await this.repo.save(agg);
      }

      await causalEngine.publishState({
          id: `ST-PO-SUB-${Date.now()}`,
          eventType: 'PurchaseOrderSubmitted@v1',
          domainId: 'PROCUREMENT',
          traceToken,
          subjectId: id,
          idempotencyKey: `procurement:po:submit:${id}`,
          decisionOutput: {
              orderId: id,
              supplierId: agg.master.supplierId,
              supplierName: agg.master.supplierName,
              amount: agg.master.totalAmount,
              currency: agg.master.currency,
              items: agg.lines.map(l => ({ skuId: l.skuId, qty: l.orderedQty, unitPrice: l.unitPrice })),
              note: String(note || '').trim(),
          },
          confidence: 1.0,
          occurredOn: new Date(),
          status: 'COMMITTED',
      });
  }

  async rejectOrder(id: string, reason: string, traceTokenOverride?: string): Promise<void> {
      const agg = await this.loadOrder(id);
      if (!agg) return;
      const status = String(agg.master.status || '');
      if (status !== 'SUBMITTED') throw new Error('PO must be submitted before rejection.');

      const traceToken = typeof traceTokenOverride === 'string' && traceTokenOverride.trim()
        ? traceTokenOverride.trim()
        : `TRC-PO-${id}`;

      agg.master.status = 'REJECTED';
      if (this.useBackend()) {
          await updateProcurementOrderStatus(id, 'REJECTED', agg.master.paymentStatus);
      } else {
          await this.repo.save(agg);
      }

      await causalEngine.publishState({
          id: `ST-PO-REJ-${Date.now()}`,
          eventType: 'PurchaseOrderRejected@v1',
          domainId: 'PROCUREMENT',
          traceToken,
          subjectId: id,
          idempotencyKey: `procurement:po:reject:${id}`,
          decisionOutput: {
              orderId: id,
              supplierId: agg.master.supplierId,
              supplierName: agg.master.supplierName,
              amount: agg.master.totalAmount,
              currency: agg.master.currency,
              reason: String(reason || '').trim(),
          },
          confidence: 1.0,
          occurredOn: new Date(),
          status: 'COMMITTED',
      });
  }

  async approveOrder(id: string, remark: string = '默认核准', traceTokenOverride?: string): Promise<void> {
      const agg = await this.loadOrder(id);
      if (!agg) return;
      const status = String(agg.master.status || '');
      if (status === 'APPROVED') return;
      if (status !== 'SUBMITTED') throw new Error('PO must be submitted before approval.');

      const traceToken = typeof traceTokenOverride === 'string' && traceTokenOverride.trim()
        ? traceTokenOverride.trim()
        : `TRC-PO-${id}`;

      await iamService.assertPermission({
          permission: 'PROCUREMENT_APPROVE',
          traceToken,
          subjectId: id,
          decisionOutput: { supplierId: agg.master.supplierId, amount: agg.master.totalAmount },
      });

      const supplier = await supplierService.getSupplierById(agg.master.supplierId);
      if (!supplier) throw new Error('Supplier not found for PO.');

      const expiresAt = supplier.status.qualificationExpiresAt ? new Date(supplier.status.qualificationExpiresAt) : null;
      const isExpired = expiresAt ? Number.isFinite(expiresAt.getTime()) && expiresAt.getTime() < Date.now() : false;
      const isBlocked =
          supplier.status.isRiskWarning ||
          supplier.status.qualificationStatus !== 'APPROVED' ||
          supplier.status.isQualified !== true ||
          isExpired;

      if (isBlocked) {
          const blockId = `PROC-BLOCK-${id}`;
          const reason = supplier.status.isRiskWarning
              ? `Supplier risk warning: ${supplier.status.riskType}`
              : isExpired
                  ? 'Supplier qualification expired'
                  : `Supplier qualification status: ${supplier.status.qualificationStatus}`;

          await causalEngine.publishState({
              id: `ST-PO-BLOCK-${Date.now()}`,
              eventType: 'PurchaseApprovalBlocked@v1',
              domainId: 'PROCUREMENT',
              traceToken,
              subjectId: id,
              idempotencyKey: `procurement:po:block:${id}`,
              decisionOutput: {
                  orderId: id,
                  supplierId: agg.master.supplierId,
                  supplierName: supplier.master.name,
                  reason,
              },
              confidence: 1.0,
              occurredOn: new Date(),
              status: 'COMMITTED',
          });

          await financeService.ensureGovernanceTicketForTrigger({
              triggerEventId: blockId,
              traceToken,
              actor: 'SYSTEM',
              category: 'RISK_ALERT',
              severity: 'HIGH',
              description: `[PROCUREMENT] PO approval blocked: ${id}. ${reason}.`,
              kind: 'MANUAL_REVIEW_ESCALATION',
          });

          throw new Error(`PO approval blocked. ${reason}`);
      }

      agg.master.status = 'APPROVED';
      if (this.useBackend()) {
          await updateProcurementOrderStatus(id, 'APPROVED', agg.master.paymentStatus);
      } else {
          await this.repo.save(agg);
      }

      await causalEngine.publishState({
          id: `ST-PO-FACT-${Date.now()}`,
          eventType: 'OrderApproved@v1',
          domainId: 'PROCUREMENT',
          traceToken,
          subjectId: id,
          idempotencyKey: `procurement:po:approve:${id}`,
          decisionOutput: {
              orderId: id,
              supplierId: agg.master.supplierId,
              amount: agg.master.totalAmount,
              currency: 'CNY',
              items: agg.lines.map(l => ({ skuId: l.skuId, qty: l.orderedQty })),
              eta: agg.master.expectedDeliveryDate,
              auditRemark: remark, // 👈 存入备注进行溯源
              legacyTraceToken: `TRC-PO-${id}`,
          },
          confidence: 1.0,
          occurredOn: new Date(),
          status: 'COMMITTED'
      });
  }

  /** 📝 IP-PROC-04: 供应承诺变更 */
  async updateSupplierCommitment(orderId: string, changes: { newEta: string; reason: string }): Promise<void> {
      const order = await this.loadOrder(orderId);
      if (!order) return;

      const newDate = new Date(changes.newEta);
      order.master.expectedDeliveryDate = newDate;
      if (this.useBackend()) {
          await updateProcurementCommitment(orderId, newDate.toISOString());
      } else {
          await this.repo.save(order);
      }

      await causalEngine.publishState({
          id: `ST-PO-CMT-${Date.now()}`,
          eventType: 'SupplierCommitmentUpdated@v1',
          domainId: 'PROCUREMENT',
          traceToken: `TRC-PO-${orderId}`,
          subjectId: orderId,
          decisionOutput: { 
              orderId, 
              prevEta: order.master.expectedDeliveryDate, 
              newEta: newDate, 
              reason: changes.reason // 👈 记录变更备注
          },
          confidence: 1.0,
          occurredOn: new Date(),
          status: 'COMMITTED'
      });
  }

  private async loadOrder(id: string): Promise<ProcurementAggregate | null> {
      if (this.useBackend()) {
          try {
              const row = await getProcurementOrder(id);
              return this.fromOrderPayload(row);
          } catch {
              return null;
          }
      }
      return await this.repo.findById(id);
  }

  private fromOrderPayload(payload: any): ProcurementAggregate {
      const master = payload?.master || {};
      const orderDate = this.parseDate(master.orderDateIso);
      const expectedDate = this.parseDate(master.expectedDeliveryDateIso) || orderDate;
      const aggMaster = new ProcurementMaster(
          String(master.id || payload?.id || '').trim(),
          String(master.supplierId || '').trim(),
          String(master.supplierName || '').trim(),
          this.safeNumber(master.totalAmount),
          String(master.currency || 'CNY').trim(),
          (String(master.status || 'DRAFT').trim() as any),
          (String(master.paymentStatus || 'UNPAID').trim() as any),
          orderDate,
          expectedDate,
          Number.isFinite(Number(master.taxRate)) ? Number(master.taxRate) : 0.13,
          (String(master.invoiceType || 'VAT_NORMAL').trim() as any),
          (String(master.incoterms || 'DDP').trim() as any),
          (String(master.paymentTermCode || 'PREPAID').trim() as any),
          (String(master.priceBasis || 'TAX_INCLUDED').trim() as any),
          String(master.receivingAddress || '').trim(),
          String(master.receivingContactName || '').trim(),
          String(master.receivingContactPhone || '').trim(),
          String(master.buyerId || '').trim(),
          String(master.buyerName || '').trim(),
          String(master.remarks || '').trim()
      );

      const lines = Array.isArray(payload?.lines) ? payload.lines.map((line: any) => (
          new ProcurementLineItem(
              String(line.id || '').trim(),
              String(line.skuId || '').trim(),
              String(line.productName || line.skuId || '').trim(),
              this.safeNumber(line.orderedQty),
              this.safeNumber(line.receivedQty),
              this.safeNumber(line.unitPrice),
          )
      )) : [];

      const requirements = Array.isArray(payload?.requirements)
        ? payload.requirements.map((r: any) => this.fromRequirementPayload(r))
        : [];

      return new ProcurementAggregate(aggMaster, lines, requirements, null);
  }

  private toOrderPayload(agg: ProcurementAggregate): { master: any; lines: any[] } {
      return {
          master: {
              id: agg.master.id,
              supplierId: agg.master.supplierId,
              supplierName: agg.master.supplierName,
              totalAmount: agg.master.totalAmount,
              currency: agg.master.currency,
              status: agg.master.status,
              paymentStatus: agg.master.paymentStatus,
              orderDateIso: agg.master.orderDate.toISOString(),
              expectedDeliveryDateIso: agg.master.expectedDeliveryDate.toISOString(),
              taxRate: agg.master.taxRate,
              invoiceType: agg.master.invoiceType,
              incoterms: agg.master.incoterms,
              paymentTermCode: agg.master.paymentTermCode,
              priceBasis: agg.master.priceBasis,
              receivingAddress: agg.master.receivingAddress,
              receivingContactName: agg.master.receivingContactName,
              receivingContactPhone: agg.master.receivingContactPhone,
              buyerId: agg.master.buyerId,
              buyerName: agg.master.buyerName,
              remarks: agg.master.remarks,
          },
          lines: agg.lines.map(l => ({
              id: l.id,
              skuId: l.skuId,
              productName: l.productName,
              orderedQty: l.orderedQty,
              receivedQty: l.receivedQty,
              unitPrice: l.unitPrice,
          })),
      };
  }

  private fromRequirementPayload(payload: any): MaterialRequirement {
      const requiredDate = this.parseDate(payload?.requiredDateIso);
      return new MaterialRequirement(
          String(payload?.id || '').trim(),
          String(payload?.sourceOrderId || '').trim(),
          String(payload?.traceToken || '').trim(),
          String(payload?.skuId || '').trim(),
          String(payload?.skuName || payload?.skuId || '').trim(),
          this.safeNumber(payload?.requiredQty),
          requiredDate,
          String(payload?.source || 'MANUAL').trim(),
          payload?.linkedPoId ? String(payload.linkedPoId).trim() : null,
          String(payload?.urgency || 'NORMAL').trim() as any,
          payload?.suggestedSupplierId ? String(payload.suggestedSupplierId).trim() : null,
          payload?.suggestedSupplierName ? String(payload.suggestedSupplierName).trim() : null,
          String(payload?.note || '').trim(),
      );
  }

  private toRequirementPayload(req: MaterialRequirement): any {
      return {
          id: req.id,
          sourceOrderId: req.sourceOrderId,
          traceToken: req.traceToken,
          skuId: req.skuId,
          skuName: req.skuName,
          requiredQty: req.requiredQty,
          requiredDateIso: req.requiredDate.toISOString().slice(0, 10),
          source: req.source,
          linkedPoId: req.linkedPoId,
          urgency: req.urgency,
          suggestedSupplierId: req.suggestedSupplierId,
          suggestedSupplierName: req.suggestedSupplierName,
          note: req.note,
      };
  }

  private parseDate(value: any): Date {
      if (!value) return new Date();
      const date = value instanceof Date ? value : new Date(value);
      if (Number.isFinite(date.getTime())) return date;
      return new Date();
  }

  private safeNumber(value: any): number {
      const num = Number(value);
      if (!Number.isFinite(num)) return 0;
      return num;
  }

  async getAllOrders() {
      if (this.useBackend()) {
          const rows = await listProcurementOrders();
          return rows.map(r => this.fromOrderPayload(r));
      }
      return await this.repo.findAll();
  }
}

export const procurementService = new ProcurementService();
