
import { SalesOrderAggregate, SalesOrderMaster, OrderExtension, SalesLineItem, OrderStatus, Platform } from '../domains/sales/domain';
import { salesRepo } from '../infrastructure/SalesRepo';
import { causalEngine } from '../core/CausalEngine';
import { skuRegistryService } from './SkuRegistryService';
import { inventoryService } from './InventoryService';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { customerService } from './CustomerService';
import { financeService } from './FinanceService';
import { getSalesOrder, isSalesBackendEnabled, listSalesOrders, upsertSalesOrder } from './services/SalesApi';
import { getInventoryCogsByOrder } from './services/InventoryApi';

export interface OrderCockpitRow {
    id: string;
    platform: string;
    platformId: string;
    customer: { name: string; tier: string };
    productSummary: string;
    itemCount: number;
    financials: { totalAmount: number };
    fulfillment: { status: string; carrier: string };
    controls: {
        atpStatus: string;
        atpCoveragePct: number;
        productionProgress: number;
        shortageDetails: any[];
    };
    surpriseScore: number;
    aiReasoning: string;
    createdTime: string;
}

export class SalesService {
  private repo = salesRepo;
  private useBackend(): boolean {
    const enabled = isSalesBackendEnabled();
    if (!enabled) {
      throw new Error('Sales backend is required. Set VITE_BACKEND_URL.');
    }
    return true;
  }

  async getOrderAggregate(orderId: string): Promise<SalesOrderAggregate | null> {
      const id = String(orderId || '').trim();
      if (!id) return null;
      if (this.useBackend()) {
          const order = await getSalesOrder(id);
          return this.fromBackend(order);
      }
      return await this.repo.findById(id);
  }

  /** 🛒 1. 提交销售意图 */
  async submitOrder(orderData: { customerId: string; amount: number; skuId?: string; qty?: number; items?: { skuId: string; qty: number; unitPrice?: number }[]; traceTokenOverride?: string }): Promise<string> {
    const soId = `SO-2024-${Math.floor(Math.random()*9000 + 1000)}`;
    const traceToken = typeof orderData?.traceTokenOverride === 'string' && orderData.traceTokenOverride.trim()
      ? orderData.traceTokenOverride.trim()
      : `TRC-SALES-${soId}`;

    const rawItems = (Array.isArray(orderData.items) && orderData.items.length > 0)
      ? orderData.items
      : [{ skuId: String(orderData.skuId), qty: Number(orderData.qty || 1) }];

    const totalQty = rawItems.reduce((s, it) => s + Math.max(1, Math.floor(Number(it.qty || 1))), 0);
    const defaultUnitPrice = orderData.amount / Math.max(1, totalQty);

    const customerId = String(orderData.customerId || '').trim();
    const customer = await customerService.getCustomer(customerId);
    if (!customer) throw new Error('Customer not found.');

    if (this.useBackend()) {
      const items = rawItems.map((it, idx) => {
        const qty = Math.max(1, Math.floor(Number(it.qty || 1)));
        const unitPrice = Number(it.unitPrice) > 0 ? Number(it.unitPrice) : defaultUnitPrice;
        return {
          lineId: `L-${soId}-${String(idx + 1).padStart(2, '0')}`,
          skuId: String(it.skuId || '').trim(),
          skuName: `SKU-${idx + 1}`,
          qty,
          unitPrice,
          amount: qty * unitPrice,
        };
      });

      const res = await upsertSalesOrder({
        orderId: soId,
        customerId,
        customerName: customer.master.name,
        platform: 'OFFLINE',
        platformOrderId: soId,
        storeName: 'Direct Store',
        status: 'SUBMITTED',
        totalAmount: orderData.amount,
        currency: 'CNY',
        traceToken,
        items,
      });

      for (const it of rawItems) {
        // eslint-disable-next-line no-await-in-loop
        await skuRegistryService.ensureSku(it.skuId);
      }
      return res.orderId;
    }

    const master = new SalesOrderMaster(
      soId,
      `EXT-${Date.now().toString().slice(-4)}`,
      'OFFLINE',
      'Direct Store',
      customerId,
      customer.master.name,
      'PENDING_AUDIT',
      orderData.amount,
      'CNY',
      new Date(),
      null,
    );

    const lineItems = rawItems.map((it, idx) => {
      const qty = Math.max(1, Math.floor(Number(it.qty || 1)));
      const unitPrice = Number(it.unitPrice) > 0 ? Number(it.unitPrice) : defaultUnitPrice;
      return new SalesLineItem(`L-${soId}-${String(idx + 1).padStart(2, '0')}`, soId, it.skuId, `SKU-${idx + 1}`, 'Sales item', qty, unitPrice);
    });

    const agg = new SalesOrderAggregate(master, lineItems, new OrderExtension(soId, '{}'), []);
    await this.repo.save(agg);

    // Assetization anchor: ensure skuId exists in SKURegistry.
    for (const it of rawItems) {
      // eslint-disable-next-line no-await-in-loop
      await skuRegistryService.ensureSku(it.skuId);
    }

    await causalEngine.publishState({
        id: `ST-SO-SUBMIT-${Date.now()}`, eventType: 'OrderSubmitted', domainId: 'SALES',
        traceToken, subjectId: soId,
        idempotencyKey: `sales:order:submit:${soId}`,
        decisionOutput: { items: rawItems.map(i => ({ skuId: i.skuId, qty: Math.max(1, Math.floor(Number(i.qty || 1))), uom: 'Pcs' })), customerTier: 'VIP', totalAmount: orderData.amount, currency: 'CNY', legacyTraceToken: `TRC-SALES-${soId}` },
        confidence: 1.0, occurredOn: new Date(), status: 'COMMITTED'
    });
    return soId;
  }

  private async computeWmsCogsForSo(soId: string): Promise<{ total: number; bySku: Record<string, number> }> {
    if (this.useBackend()) {
      try {
        const res = await getInventoryCogsByOrder(soId);
        return { total: Number(res.totalCogs || 0), bySku: res.bySku || {} };
      } catch {
        return { total: 0, bySku: {} };
      }
    }
    const inv = await inventoryRepo.findAll();
    const bySku: Record<string, number> = {};

    for (const sku of inv) {
      const sum = sku.movements
        .filter(m => m.type === 'OUTBOUND_SO' && m.referenceId === soId)
        .reduce((s, m) => s + Math.abs(Number(m.totalValueChange) || 0), 0);

      if (sum > 0) bySku[sku.id] = sum;
    }

    const total = Object.values(bySku).reduce((a, b) => a + b, 0);
    return { total, bySku };
  }

  /** 🚚 2. 确认发货 (O2C 关键节点) */
  async fulfillOrder(orderId: string, traceTokenOverride?: string): Promise<void> {
      const traceToken = typeof traceTokenOverride === 'string' && traceTokenOverride.trim()
        ? traceTokenOverride.trim()
        : `TRC-SALES-${orderId}`;

      if (this.useBackend()) {
          const order = await getSalesOrder(orderId);
          const customer = order.customerId ? await customerService.getCustomer(order.customerId) : null;
          if (customer) {
              const gate = customer.canPlaceOrder(Number(order.totalAmount) || 0);
              if (!gate.ok) {
                  const reason = gate.reason || 'Blocked by customer credit policy.';
                  const triggerEventId = `SALES-FULFILL-BLOCK-${orderId}`;
                  await causalEngine.publishState({
                      id: `SO-SHIP-BLOCK-${Date.now()}`,
                      eventType: 'SalesFulfillmentBlocked@v1',
                      domainId: 'SALES',
                      traceToken,
                      subjectId: orderId,
                      decisionOutput: { orderId, customerId: order.customerId, amount: order.totalAmount, reason },
                      confidence: 1.0,
                      occurredOn: new Date(),
                      status: 'COMMITTED',
                  });

                  await financeService.ensureGovernanceTicketForTrigger({
                      triggerEventId,
                      traceToken,
                      actor: 'SYSTEM',
                      category: 'RISK_ALERT',
                      severity: 'HIGH',
                      description: `[SALES] Shipment blocked: ${orderId}. ${reason}`,
                      kind: 'MANUAL_REVIEW_ESCALATION',
                  });

                  throw new Error(`Shipment blocked. ${reason}`);
              }

              await customerService.recordOrderExposure({
                  customerId: order.customerId,
                  amount: Number(order.totalAmount) || 0,
                  traceToken,
                  orderId,
              });
          }

          const items = Array.isArray(order.items) ? order.items : [];
          for (const line of items) {
              // eslint-disable-next-line no-await-in-loop
              await inventoryService.shipToSales(String(line.skuId), Math.max(1, Math.floor(Number(line.qty || 0))), orderId, traceToken);
          }

          const wmsCogs = await this.computeWmsCogsForSo(orderId);
          await upsertSalesOrder({
              orderId,
              customerId: order.customerId,
              status: 'SHIPPED',
              totalAmount: Number(order.totalAmount) || 0,
              currency: order.currency || 'CNY',
              traceToken: order.traceToken || traceToken,
              items: items.map((line) => ({
                  lineId: line.lineId,
                  skuId: line.skuId,
                  skuName: line.skuName,
                  qty: Number(line.qty || 0),
                  unitPrice: Number(line.unitPrice || 0),
                  amount: Number(line.amount || 0),
              })),
          });

          await causalEngine.publishState({
              id: `SO-FUL-${Date.now()}`, eventType: 'ShipmentDelivered@v1', domainId: 'SALES',
              traceToken, subjectId: orderId,
              idempotencyKey: `sales:order:ship:${orderId}`,
              decisionOutput: { 
                  orderId, 
                  totalAmount: Number(order.totalAmount) || 0, 
                  currency: order.currency || 'CNY',
                  legacyTraceToken: `TRC-SALES-${orderId}`,
                  cogsFromWms: wmsCogs.total,
                  lineCogsFromWms: wmsCogs.bySku,
                  items: items.map(i => ({ lineId: i.lineId, skuId: i.skuId, qty: i.qty, uom: 'Pcs' }))
              },
              confidence: 1.0, occurredOn: new Date(), status: 'COMMITTED'
          });
          return;
      }

      const agg = await this.getOrderAggregate(orderId);
      if (!agg) return;

      // ERP-style credit gate belongs to delivery/invoicing, not order entry.
      // We block shipment if it would exceed credit policy.
      const customer = await customerService.getCustomer(agg.master.customerId);
      if (customer) {
          const gate = customer.canPlaceOrder(Number(agg.master.totalAmount) || 0);
          if (!gate.ok) {
              const reason = gate.reason || 'Blocked by customer credit policy.';
              const triggerEventId = `SALES-FULFILL-BLOCK-${orderId}`;

              await causalEngine.publishState({
                  id: `SO-SHIP-BLOCK-${Date.now()}`,
                  eventType: 'SalesFulfillmentBlocked@v1',
                  domainId: 'SALES',
                  traceToken,
                  subjectId: orderId,
                  decisionOutput: { orderId, customerId: agg.master.customerId, amount: agg.master.totalAmount, reason },
                  confidence: 1.0,
                  occurredOn: new Date(),
                  status: 'COMMITTED',
              });

              await financeService.ensureGovernanceTicketForTrigger({
                  triggerEventId,
                  traceToken,
                  actor: 'SYSTEM',
                  category: 'RISK_ALERT',
                  severity: 'HIGH',
                  description: `[SALES] Shipment blocked: ${orderId}. ${reason}`,
                  kind: 'MANUAL_REVIEW_ESCALATION',
              });

              throw new Error(`Shipment blocked. ${reason}`);
          }

          // Open AR exposure at shipment (typical O2C).
          await customerService.recordOrderExposure({
              customerId: agg.master.customerId,
              amount: agg.master.totalAmount,
              traceToken,
              orderId,
          });
      }

      // WMS outbound: execute shipment from Inventory, then publish ShipmentDelivered.
      // This is the real "出库" execution point (triggered by Sales confirmation).
      for (const line of agg.items) {
          // eslint-disable-next-line no-await-in-loop
          await inventoryService.shipToSales(line.skuId, Math.max(1, Math.floor(line.quantity)), orderId, traceToken);
      }

      const wmsCogs = await this.computeWmsCogsForSo(orderId);

      agg.master.status = 'SHIPPED';
      await this.repo.save(agg);

      // 📢 发布发货事实，触发财务“收入确权”
      await causalEngine.publishState({
          id: `SO-FUL-${Date.now()}`, eventType: 'ShipmentDelivered@v1', domainId: 'SALES',
          traceToken, subjectId: orderId,
          idempotencyKey: `sales:order:ship:${orderId}`,
          decisionOutput: { 
              orderId, 
              totalAmount: agg.master.totalAmount, 
              currency: 'CNY',
              legacyTraceToken: `TRC-SALES-${orderId}`,
              // Real COGS aligned with WMS outbound movements (multi-SKU).
              cogsFromWms: wmsCogs.total,
              lineCogsFromWms: wmsCogs.bySku,
              items: agg.items.map(i => ({ lineId: i.id, skuId: i.skuId, qty: i.quantity, uom: 'Pcs' }))
          },
          confidence: 1.0, occurredOn: new Date(), status: 'COMMITTED'
      });
  }

  async fulfillOrderByLot(params: {
      orderId: string;
      allocations: Array<{ skuId: string; lotId: string; qty: number }>;
      traceTokenOverride?: string;
  }): Promise<void> {
      const orderId = String(params.orderId || '').trim();
      if (!orderId) throw new Error('orderId is required.');
      if (this.useBackend()) {
          const traceToken = typeof params.traceTokenOverride === 'string' && params.traceTokenOverride.trim()
            ? params.traceTokenOverride.trim()
            : `TRC-SALES-${orderId}`;

          const order = await getSalesOrder(orderId);
          const customer = order.customerId ? await customerService.getCustomer(order.customerId) : null;
          if (customer) {
              const gate = customer.canPlaceOrder(Number(order.totalAmount) || 0);
              if (!gate.ok) {
                  const reason = gate.reason || 'Blocked by customer credit policy.';
                  const triggerEventId = `SALES-FULFILL-BLOCK-${orderId}`;
                  await causalEngine.publishState({
                      id: `SO-SHIP-BLOCK-${Date.now()}`,
                      eventType: 'SalesFulfillmentBlocked@v1',
                      domainId: 'SALES',
                      traceToken,
                      subjectId: orderId,
                      decisionOutput: { orderId, customerId: order.customerId, amount: order.totalAmount, reason },
                      confidence: 1.0,
                      occurredOn: new Date(),
                      status: 'COMMITTED',
                  });
                  await financeService.ensureGovernanceTicketForTrigger({
                      triggerEventId,
                      traceToken,
                      actor: 'SYSTEM',
                      category: 'RISK_ALERT',
                      severity: 'HIGH',
                      description: `[SALES] Shipment blocked: ${orderId}. ${reason}`,
                      kind: 'MANUAL_REVIEW_ESCALATION',
                  });
                  throw new Error(`Shipment blocked. ${reason}`);
              }

              await customerService.recordOrderExposure({
                  customerId: order.customerId,
                  amount: Number(order.totalAmount) || 0,
                  traceToken,
                  orderId,
              });
          }

          const items = Array.isArray(order.items) ? order.items : [];
          const requiredBySku = new Map<string, number>();
          for (const line of items) {
              const skuId = String(line.skuId || '').trim();
              const qty = Math.max(1, Math.floor(Number(line.qty || 0)));
              requiredBySku.set(skuId, (requiredBySku.get(skuId) || 0) + qty);
          }

          const allocations = Array.isArray(params.allocations) ? params.allocations : [];
          if (allocations.length === 0) throw new Error('allocations is required.');

          const plannedBySku = new Map<string, number>();
          const normalized = allocations.map(a => ({
              skuId: String(a.skuId || '').trim(),
              lotId: String(a.lotId || '').trim(),
              qty: Math.max(1, Math.floor(Number(a.qty || 0))),
          }));
          for (const a of normalized) {
              if (!a.skuId) throw new Error('Allocation skuId is required.');
              if (!a.lotId) throw new Error('Allocation lotId is required.');
              if (!requiredBySku.has(a.skuId)) throw new Error(`SKU not in order: ${a.skuId}`);
              plannedBySku.set(a.skuId, (plannedBySku.get(a.skuId) || 0) + a.qty);
          }
          for (const [skuId, req] of requiredBySku.entries()) {
              const planned = plannedBySku.get(skuId) || 0;
              if (planned !== req) {
                  throw new Error(`Planned shipment qty mismatch. SKU=${skuId}, required=${req}, planned=${planned}.`);
              }
          }

          for (const a of normalized) {
              // eslint-disable-next-line no-await-in-loop
              await inventoryService.shipToSalesFromLot({ skuId: a.skuId, qty: a.qty, soId: orderId, lotId: a.lotId, traceTokenOverride: traceToken });
          }

          const wmsCogs = await this.computeWmsCogsForSo(orderId);
          await upsertSalesOrder({
              orderId,
              customerId: order.customerId,
              status: 'SHIPPED',
              totalAmount: Number(order.totalAmount) || 0,
              currency: order.currency || 'CNY',
              traceToken: order.traceToken || traceToken,
              items: items.map((line) => ({
                  lineId: line.lineId,
                  skuId: line.skuId,
                  skuName: line.skuName,
                  qty: Number(line.qty || 0),
                  unitPrice: Number(line.unitPrice || 0),
                  amount: Number(line.amount || 0),
              })),
          });

          await causalEngine.publishState({
              id: `SO-FUL-${Date.now()}`,
              eventType: 'ShipmentDelivered@v1',
              domainId: 'SALES',
              traceToken,
              subjectId: orderId,
              idempotencyKey: `sales:order:ship:${orderId}`,
              decisionOutput: {
                  orderId,
                  totalAmount: Number(order.totalAmount) || 0,
                  currency: order.currency || 'CNY',
                  legacyTraceToken: `TRC-SALES-${orderId}`,
                  cogsFromWms: wmsCogs.total,
                  lineCogsFromWms: wmsCogs.bySku,
                  items: items.map(i => ({ lineId: i.lineId, skuId: i.skuId, qty: i.qty, uom: 'Pcs' })),
                  lotAllocations: normalized,
              },
              confidence: 1.0,
              occurredOn: new Date(),
              status: 'COMMITTED',
          });
          return;
      }
      const agg = await this.getOrderAggregate(orderId);
      if (!agg) throw new Error('Order not found.');

      const traceToken = typeof params.traceTokenOverride === 'string' && params.traceTokenOverride.trim()
        ? params.traceTokenOverride.trim()
        : `TRC-SALES-${orderId}`;

      // Same credit gate as fulfillOrder (shipment is the gate boundary).
      const customer = await customerService.getCustomer(agg.master.customerId);
      if (customer) {
          const gate = customer.canPlaceOrder(Number(agg.master.totalAmount) || 0);
          if (!gate.ok) {
              const reason = gate.reason || 'Blocked by customer credit policy.';
              const triggerEventId = `SALES-FULFILL-BLOCK-${orderId}`;
              await causalEngine.publishState({
                  id: `SO-SHIP-BLOCK-${Date.now()}`,
                  eventType: 'SalesFulfillmentBlocked@v1',
                  domainId: 'SALES',
                  traceToken,
                  subjectId: orderId,
                  decisionOutput: { orderId, customerId: agg.master.customerId, amount: agg.master.totalAmount, reason },
                  confidence: 1.0,
                  occurredOn: new Date(),
                  status: 'COMMITTED',
              });
              await financeService.ensureGovernanceTicketForTrigger({
                  triggerEventId,
                  traceToken,
                  actor: 'SYSTEM',
                  category: 'RISK_ALERT',
                  severity: 'HIGH',
                  description: `[SALES] Shipment blocked: ${orderId}. ${reason}`,
                  kind: 'MANUAL_REVIEW_ESCALATION',
              });
              throw new Error(`Shipment blocked. ${reason}`);
          }

          await customerService.recordOrderExposure({
              customerId: agg.master.customerId,
              amount: agg.master.totalAmount,
              traceToken,
              orderId,
          });
      }

      const allocations = Array.isArray(params.allocations) ? params.allocations : [];
      if (allocations.length === 0) throw new Error('allocations is required.');

      const requiredBySku = new Map<string, number>();
      for (const line of agg.items) {
          const skuId = String(line.skuId || '').trim();
          const qty = Math.max(1, Math.floor(Number((line as any).quantity || 0)));
          requiredBySku.set(skuId, (requiredBySku.get(skuId) || 0) + qty);
      }

      const plannedBySku = new Map<string, number>();
      const normalized = allocations.map(a => ({
          skuId: String(a.skuId || '').trim(),
          lotId: String(a.lotId || '').trim(),
          qty: Math.max(1, Math.floor(Number(a.qty || 0))),
      }));
      for (const a of normalized) {
          if (!a.skuId) throw new Error('Allocation skuId is required.');
          if (!a.lotId) throw new Error('Allocation lotId is required.');
          if (!requiredBySku.has(a.skuId)) throw new Error(`SKU not in order: ${a.skuId}`);
          plannedBySku.set(a.skuId, (plannedBySku.get(a.skuId) || 0) + a.qty);
      }
      for (const [skuId, req] of requiredBySku.entries()) {
          const planned = plannedBySku.get(skuId) || 0;
          if (planned !== req) {
              throw new Error(`Planned shipment qty mismatch. SKU=${skuId}, required=${req}, planned=${planned}.`);
          }
      }

      // Lot-based WMS outbound execution.
      for (const a of normalized) {
          // eslint-disable-next-line no-await-in-loop
          await inventoryService.shipToSalesFromLot({ skuId: a.skuId, qty: a.qty, soId: orderId, lotId: a.lotId, traceTokenOverride: traceToken });
      }

      const wmsCogs = await this.computeWmsCogsForSo(orderId);
      agg.master.status = 'SHIPPED';
      await this.repo.save(agg);

      await causalEngine.publishState({
          id: `SO-FUL-${Date.now()}`,
          eventType: 'ShipmentDelivered@v1',
          domainId: 'SALES',
          traceToken,
          subjectId: orderId,
          idempotencyKey: `sales:order:ship:${orderId}`,
          decisionOutput: {
              orderId,
              totalAmount: agg.master.totalAmount,
              currency: 'CNY',
              legacyTraceToken: `TRC-SALES-${orderId}`,
              cogsFromWms: wmsCogs.total,
              lineCogsFromWms: wmsCogs.bySku,
              items: agg.items.map(i => ({ lineId: i.id, skuId: i.skuId, qty: i.quantity, uom: 'Pcs' })),
              lotAllocations: normalized,
          },
          confidence: 1.0,
          occurredOn: new Date(),
          status: 'COMMITTED',
      });
  }

  /** 💰 3. 确认收款 (O2C 最终闭环) */
  async receiveOrderPayment(orderId: string, amount: number, traceTokenOverride?: string): Promise<void> {
      const traceToken = typeof traceTokenOverride === 'string' && traceTokenOverride.trim()
        ? traceTokenOverride.trim()
        : `TRC-SALES-${orderId}`;

      let customerId = '';
      if (this.useBackend()) {
          const order = await getSalesOrder(orderId);
          customerId = String(order.customerId || '');
          await upsertSalesOrder({
              orderId,
              customerId: order.customerId,
              status: 'COMPLETED',
              totalAmount: Number(order.totalAmount) || 0,
              currency: order.currency || 'CNY',
              traceToken: order.traceToken || traceToken,
              items: (order.items || []).map(line => ({
                  lineId: line.lineId,
                  skuId: line.skuId,
                  skuName: line.skuName,
                  qty: Number(line.qty || 0),
                  unitPrice: Number(line.unitPrice || 0),
                  amount: Number(line.amount || 0),
              })),
          });
      } else {
          const agg = await this.getOrderAggregate(orderId);
          if (!agg) return;
          customerId = String(agg.master.customerId || '');
          agg.master.paymentTime = new Date();
          agg.master.status = 'COMPLETED'; 
          await this.repo.save(agg);
      }

      // 📢 发布收款事实，触发财务“核销应收”
      await causalEngine.publishState({
          id: `SO-PAY-${Date.now()}`, eventType: 'OrderPaymentReceived@v1', domainId: 'SALES',
          traceToken, subjectId: orderId,
          decisionOutput: { orderId, receivedAmount: amount, currency: 'CNY', finalStatus: 'COMPLETED', legacyTraceToken: `TRC-SALES-${orderId}` },
          confidence: 1.0, occurredOn: new Date(), status: 'COMMITTED'
      });

      if (customerId) {
          await customerService.recordPayment({ customerId, amount, traceToken, orderId });
      }
      
      console.log(`[O2C] 订单 ${orderId} 货款已收，信号已广播。`);
  }

  async getCockpitView(): Promise<OrderCockpitRow[]> {
      if (!this.useBackend()) {
          try {
              const orders = await listSalesOrders();
              if (orders.length > 0) {
              return orders.map(order => ({
                  id: order.orderId,
                  platform: order.platform || 'OFFLINE',
                  platformId: order.platformOrderId || order.orderId,
                  customer: { name: order.customerName || order.customerId || '-', tier: 'VIP' },
                  productSummary: 'Sales order',
                  itemCount: Array.isArray(order.items) ? order.items.length : 0,
                  financials: { totalAmount: Number(order.totalAmount) || 0 },
                  fulfillment: { status: order.status || '-', carrier: '-' },
                  controls: { atpStatus: 'FULL', atpCoveragePct: 100, productionProgress: 0, shortageDetails: [] },
                  surpriseScore: 0.05,
                      aiReasoning: 'Stable',
                      createdTime: String(order.updatedAt || order.createdAt || new Date().toISOString())
                  }));
              }
          } catch {
              // Ignore backend fetch failure and fall back to in-memory repo.
          }
      }
      if (this.useBackend()) {
          const orders = await listSalesOrders();
          return orders.map(order => ({
              id: order.orderId,
              platform: order.platform || 'OFFLINE',
              platformId: order.platformOrderId || order.orderId,
              customer: { name: order.customerName || order.customerId || '-', tier: 'VIP' },
              productSummary: 'Sales order',
              itemCount: Array.isArray(order.items) ? order.items.length : 0,
              financials: { totalAmount: Number(order.totalAmount) || 0 },
              fulfillment: { status: order.status || '-', carrier: '-' },
              controls: { atpStatus: 'FULL', atpCoveragePct: 100, productionProgress: 0, shortageDetails: [] },
              surpriseScore: 0.05,
              aiReasoning: 'Stable',
              createdTime: String(order.updatedAt || order.createdAt || new Date().toISOString())
          }));
      }
      const all = await this.repo.findAll();
      return all.map(agg => ({
          id: agg.id,
          platform: agg.master.platform,
          platformId: agg.master.platformOrderId,
          customer: { name: agg.master.customerName, tier: 'VIP' },
          productSummary: agg.items.map(i => i.productName).join(', ') || '物料订单',
          itemCount: agg.items.reduce((s, i) => s + i.quantity, 0),
          financials: { totalAmount: agg.master.totalAmount },
          fulfillment: { status: agg.master.status, carrier: '-' },
          controls: { atpStatus: 'FULL', atpCoveragePct: 100, productionProgress: 0, shortageDetails: [] },
          surpriseScore: 0.05,
          aiReasoning: 'Stable',
          createdTime: agg.master.createdAt.toISOString()
      }));
  }

  private fromBackend(order: any): SalesOrderAggregate {
      const platform = this.normalizePlatform(order.platform);
      const status = this.normalizeStatus(order.status);
      const createdAt = this.parseDate(order.createdAt);
      const paymentTime = order.paymentTime ? this.parseDate(order.paymentTime) : null;
      const customerId = String(order.customerId || '').trim();
      const customerName = String(order.customerName || order.customerId || '').trim();
      const master = new SalesOrderMaster(
          String(order.orderId || ''),
          String(order.platformOrderId || order.orderId || ''),
          platform,
          String(order.storeName || 'Direct Store'),
          customerId,
          customerName,
          status,
          Number(order.totalAmount || 0),
          String(order.currency || 'CNY'),
          createdAt,
          paymentTime,
      );

      const items = Array.isArray(order.items) ? order.items : [];
      const lineItems = items.map((it: any, idx: number) => {
          const lineId = String(it.lineId || `${master.id}-L${idx + 1}`);
          const skuId = String(it.skuId || '').trim();
          const skuName = String(it.skuName || skuId || 'Item').trim();
          const qty = Math.max(1, Math.floor(Number(it.qty || 1)));
          const unitPrice = Number(it.unitPrice || 0);
          return new SalesLineItem(lineId, master.id, skuId, skuName, skuName, qty, unitPrice);
      });

      const ext = order.extension || {};
      const extension = new OrderExtension(
          master.id,
          String(ext.rawPayload || '{}'),
          String(ext.buyerMessage || ''),
          String(ext.shippingAddress || ''),
          String(ext.customerPhone || ''),
          String(ext.demandSnapshot || ''),
          String(ext.logisticsCompany || ''),
          String(ext.trackingNumber || ''),
          String(ext.strategySnapshot || '{}'),
      );

      return new SalesOrderAggregate(master, lineItems, extension, []);
  }

  private parseDate(raw: string | null | undefined): Date {
      if (!raw) return new Date();
      const dt = new Date(raw);
      if (!Number.isFinite(dt.getTime())) return new Date();
      return dt;
  }

  private normalizeStatus(raw: string | null | undefined): OrderStatus {
      const v = String(raw || '').trim().toUpperCase();
      switch (v) {
          case 'PENDING_AUDIT':
          case 'PROTOTYPING':
          case 'MASS_PRODUCTION':
          case 'AUDITED':
          case 'WMS_PUSHED':
          case 'SHIPPED':
          case 'COMPLETED':
          case 'CANCELLED':
          case 'EXCEPTION':
              return v as OrderStatus;
          case 'SUBMITTED':
              return 'PENDING_AUDIT';
          case 'APPROVED':
              return 'AUDITED';
          default:
              return 'PENDING_AUDIT';
      }
  }

  private normalizePlatform(raw: string | null | undefined): Platform {
      const v = String(raw || '').trim().toUpperCase();
      switch (v) {
          case 'AMAZON':
          case 'SHOPIFY':
          case 'TIKTOK':
          case 'OFFLINE':
          case 'TMALL':
              return v as Platform;
          default:
              return 'OFFLINE';
      }
  }
}

export const salesService = new SalesService();
