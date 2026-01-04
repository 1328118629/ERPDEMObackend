import { causalEngine } from '../core/CausalEngine';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { productionRepo } from '../infrastructure/ProductionRepo';
import { skuRegistryRepo } from '../infrastructure/SkuRegistryRepo';
import { SkuAssetAggregate, SkuCategory } from '../domains/sku/domain';
import { StateLog } from '../types';

function safeNumber(input: unknown, fallback: number = 0): number {
  const n = typeof input === 'number' ? input : Number(input);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeCategory(input: unknown): SkuCategory {
  const v = String(input || '').toUpperCase();
  if (v === 'MATERIAL' || v === 'ACCESSORY' || v === 'PRODUCT') return v as SkuCategory;
  return 'UNKNOWN';
}

/**
 * SKURegistry bounded context service.
 * Goal: turn skuId into a durable "assetization anchor" across domains.
 */
export class SkuRegistryService {
  async ensureSku(skuId: string): Promise<SkuAssetAggregate> {
    const existing = await skuRegistryRepo.findById(skuId);
    if (existing) return existing;

    const inv = await inventoryRepo.findById(skuId);
    const displayName = inv?.master?.name || skuId;
    const category = normalizeCategory(inv?.master?.category);
    const uom = inv?.master?.uom || 'Pcs';

    const created = skuRegistryRepo.createDefault({ skuId, displayName, category, uom });
    await skuRegistryRepo.save(created);
    return created;
  }

  async listAssets(): Promise<SkuAssetAggregate[]> {
    // Ensure all inventory SKUs are present as assets (seed-on-read).
    const inv = await inventoryRepo.findAll();
    for (const i of inv) {
      // eslint-disable-next-line no-await-in-loop
      await this.ensureSku(i.id);
    }
    return await skuRegistryRepo.findAll();
  }

  async refreshSku(skuId: string): Promise<SkuAssetAggregate> {
    const asset = await this.ensureSku(skuId);
    const now = new Date();

    const inv = await inventoryRepo.findById(skuId);
    const onHand = inv?.totalOnHand ?? 0;
    const available = inv?.totalAvailable ?? 0;

    const mos = await productionRepo.findAll();
    const relatedMos = mos.filter(m => m.master.skuId === skuId && m.master.status !== 'COMPLETED');
    const openMoCount = relatedMos.length;
    const openMoQty = relatedMos.reduce((sum, m) => sum + Math.max(0, m.master.plannedQty - m.master.completedQty), 0);

    // Recent sales qty: derived from causal history (OrderSubmitted).
    const history = causalEngine.getFullHistory();
    const recentOrderQty = history
      .filter(h => h.eventType === 'OrderSubmitted')
      .flatMap(h => h.decisionOutput?.items || [])
      .filter((it: any) => it?.skuId === skuId)
      .reduce((sum: number, it: any) => sum + safeNumber(it?.qty, 0), 0);

    // Last gating decision attached to this SKU (best-effort).
    const lastGate = [...history]
      .reverse()
      .find(h => h.eventType === 'GatingDecisionLogged@v1' && (h.decisionOutput?.skuId === skuId || h.decisionOutput?.subjectId === skuId));

    const lastSurpriseValue = safeNumber(lastGate?.decisionOutput?.surpriseValue, asset.business.gating.lastSurpriseValue ?? 0);
    const lastGateScore = safeNumber(lastGate?.decisionOutput?.gateScore, asset.business.gating.lastGateScore ?? 0);
    const lastAdjustedAmount = safeNumber(lastGate?.decisionOutput?.adjustedAmount, asset.business.gating.lastAdjustedAmount ?? 0);

    asset.master.displayName = inv?.master?.name || asset.master.displayName;
    asset.master.category = normalizeCategory(inv?.master?.category) || asset.master.category;
    asset.master.updatedAt = now;

    asset.business.uom = inv?.master?.uom || asset.business.uom;
    asset.business.contexts = {
      inventory: { onHand, available },
      production: { openMoCount, openQty: openMoQty },
      sales: { recentOrderQty },
    };
    asset.business.gating = { lastSurpriseValue, lastGateScore, lastAdjustedAmount };
    asset.business.updatedAt = now;

    // State vector: keep layout stable (see repo).
    asset.state.vector = [
      onHand,
      available,
      openMoCount,
      openMoQty,
      recentOrderQty,
      lastSurpriseValue,
      lastGateScore,
      lastAdjustedAmount,
    ];
    asset.state.updatedAt = now;

    await skuRegistryRepo.save(asset);
    return asset;
  }

  async touchFromEvent(log: StateLog): Promise<void> {
    const rolesBySkuId = new Map<string, 'SUBJECT' | 'COMPONENT'>();
    const itemQtyBySkuId = new Map<string, number>();
    const bomQtyBySkuId = new Map<string, number>();

    const directSkuId = log.decisionOutput?.skuId ? String(log.decisionOutput.skuId) : '';
    if (directSkuId) rolesBySkuId.set(directSkuId, 'SUBJECT');

    const items = Array.isArray(log.decisionOutput?.items) ? log.decisionOutput.items : [];
    for (const it of items) {
      const skuId = it?.skuId ? String(it.skuId) : '';
      if (!skuId) continue;
      if (!rolesBySkuId.has(skuId)) rolesBySkuId.set(skuId, 'COMPONENT');
      if (Number.isFinite(Number(it?.qty))) itemQtyBySkuId.set(skuId, safeNumber(it?.qty, 0));
    }

    const bom = Array.isArray((log.decisionOutput as any)?.bom) ? (log.decisionOutput as any).bom : [];
    for (const b of bom) {
      const skuId = b?.skuId ? String(b.skuId) : '';
      if (!skuId) continue;
      if (!rolesBySkuId.has(skuId)) rolesBySkuId.set(skuId, 'COMPONENT');
      if (Number.isFinite(Number(b?.requiredQty))) bomQtyBySkuId.set(skuId, safeNumber(b?.requiredQty, 0));
    }

    const baseEvidence: Record<string, unknown> = {
      domainId: log.domainId,
      subjectId: log.subjectId,
      idempotencyKey: (log as any).idempotencyKey,
      status: log.status,
    };

    const d = log.decisionOutput || {};
    const whitelisted = [
      'referenceId',
      'reason',
      'qtyChange',
      'totalAmount',
      'cogsFromWms',
      'currentValue',
      'ruleCode',
      'sourceId',
      // anomaly features (trainable + sortable)
      'surpriseValue',
      'gateScore',
      'adjustedAmount',
      'passed',
    ] as const;
    for (const k of whitelisted) {
      if ((d as any)[k] !== undefined) baseEvidence[k] = (d as any)[k];
    }
    if ((d as any).lineCogsFromWms && typeof (d as any).lineCogsFromWms === 'object') {
      baseEvidence.lineCogsFromWmsKeys = Object.keys((d as any).lineCogsFromWms).slice(0, 10);
    }
    if (directSkuId) baseEvidence.parentSkuId = directSkuId;
    if (bom.length > 0) baseEvidence.bomSize = bom.length;

    for (const [skuId, role] of rolesBySkuId.entries()) {
      // eslint-disable-next-line no-await-in-loop
      const asset = await this.refreshSku(skuId);
      const now = new Date();

      const surprise = safeNumber(log.decisionOutput?.surpriseValue, undefined as any);
      if (Number.isFinite(surprise)) {
        asset.extension.surpriseStats.count += 1;
        asset.extension.surpriseStats.last = surprise;
        asset.extension.surpriseStats.max = Math.max(asset.extension.surpriseStats.max ?? surprise, surprise);
      }

      // Snapshot (deduped): "take a photo" of this SKU at each step.
      const triggerEventId = String(log.id);
      const already = asset.extension.eventSnapshots.some(s => s.triggerEventId === triggerEventId && s.role === role && s.skuId === skuId);
      if (!already) {
        const evidence: Record<string, unknown> = { ...baseEvidence };
        if (role === 'COMPONENT' && itemQtyBySkuId.has(skuId)) evidence.itemQty = itemQtyBySkuId.get(skuId);
        if (role === 'COMPONENT' && bomQtyBySkuId.has(skuId)) evidence.bomRequiredQty = bomQtyBySkuId.get(skuId);

        asset.extension.eventSnapshots.unshift({
          at: now,
          eventType: log.eventType,
          triggerEventId,
          traceToken: log.traceToken,
          skuId,
          role,
          contextVector: [...asset.state.vector],
          evidence,
        });

        if (asset.extension.eventSnapshots.length > 200) asset.extension.eventSnapshots.length = 200;
      }

      asset.extension.updatedAt = now;
      // eslint-disable-next-line no-await-in-loop
      await skuRegistryRepo.save(asset);
    }
  }

  /**
   * Snapshot a SKU at each business step (trainable + replayable).
   * The snapshot is stored in SKU Extension as an append-only timeline.
   */
  async snapshotFromEvent(params: {
    skuId: string;
    role: 'PRODUCT' | 'COMPONENT' | 'SUBJECT';
    log: StateLog;
    evidence?: Record<string, unknown>;
  }): Promise<void> {
    const skuId = String(params.skuId || '').trim();
    if (!skuId) return;

    const asset = await this.refreshSku(skuId);
    const now = new Date();

    const triggerEventId = String(params.log.id);
    const already = asset.extension.eventSnapshots.some(s => s.triggerEventId === triggerEventId && s.role === params.role && s.skuId === skuId);
    if (already) return;

    asset.extension.eventSnapshots.unshift({
      at: now,
      eventType: params.log.eventType,
      triggerEventId,
      traceToken: params.log.traceToken,
      skuId,
      role: params.role,
      contextVector: [...asset.state.vector],
      evidence: params.evidence || {},
    });

    // Keep only last N snapshots per SKU to avoid unbounded growth in-memory
    if (asset.extension.eventSnapshots.length > 200) asset.extension.eventSnapshots.length = 200;
    asset.extension.updatedAt = now;
    await skuRegistryRepo.save(asset);
  }

  /**
   * Governance label writer: attach a structured audit label to SKU Extension table.
   * This is the "one table per SKU" you want (SKU extension timeline).
   */
  async addGovernanceLabel(params: {
    skuId: string;
    actor: string;
    triggerEventId: string;
    ticketId: string;
    decisionAction: string;
    reasonCode: string;
    note: string;
    evidenceLinks: string[];
  }): Promise<void> {
    const skuId = String(params.skuId || '').trim();
    if (!skuId) return;
    const asset = await this.ensureSku(skuId);
    const now = new Date();

    const evidence = params.evidenceLinks.filter(Boolean).slice(0, 10).join(' | ');
    asset.extension.notes.unshift({
      at: now,
      actor: String(params.actor || 'ADMIN'),
      note: `[GOV] ticket=${params.ticketId} trigger=${params.triggerEventId} action=${params.decisionAction} reason=${params.reasonCode} :: ${params.note}${evidence ? ` :: evidence=${evidence}` : ''}`,
    });
    asset.extension.updatedAt = now;

    // keep only last N notes to avoid unbounded growth in-memory
    if (asset.extension.notes.length > 50) asset.extension.notes.length = 50;
    await skuRegistryRepo.save(asset);
  }
}

export const skuRegistryService = new SkuRegistryService();


