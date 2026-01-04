import { z } from 'zod';
import {
  CostCenterAggregate,
  CostCenterBusiness,
  CostCenterExtension,
  CostCenterMaster,
  CostCenterState,
  StandardCostAggregate,
  StandardCostBusiness,
  StandardCostExtension,
  StandardCostMaster,
  StandardCostState,
} from '../domains/finance/domain';
import { financeRepo } from '../infrastructure/FinanceRepo';
import { productionRepo } from '../infrastructure/ProductionRepo';

const createCostCenterSchema = z.object({
  id: z.string().trim().min(3).optional(),
  name: z.string().trim().min(1),
  owner: z.string().trim().min(1).default('ADMIN'),
  description: z.string().trim().default(''),
});

const upsertStandardCostSchema = z.object({
  skuId: z.string().trim().min(1),
  currency: z.string().trim().min(1).default('CNY'),
  uom: z.string().trim().min(1).default('Pcs'),
  materialUnitCost: z.coerce.number().min(0).default(0),
  laborUnitCost: z.coerce.number().min(0).default(0),
  overheadUnitCost: z.coerce.number().min(0).default(0),
  effectiveFrom: z.coerce.date().default(() => new Date()),
  traceToken: z.string().trim().min(1).default('TRC-FIN-COSTING'),
  reasoning: z.string().trim().default(''),
});

export class CostingService {
  private readonly fiscalPeriodId = 'FY2024-LIVE';

  async listCostCenters(): Promise<CostCenterAggregate[]> {
    const agg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);
    return [...(agg.costCenters || [])].sort((a, b) => a.master.name.localeCompare(b.master.name));
  }

  async createCostCenter(input: unknown): Promise<CostCenterAggregate> {
    const params = createCostCenterSchema.parse(input);
    const now = new Date();
    const id = params.id ?? `CC-${Date.now()}`;

    const agg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);
    const existing = (agg.costCenters || []).find((x) => x.id === id);
    if (existing) return existing;

    const cc = new CostCenterAggregate(
      new CostCenterMaster(id, params.name, 'ACTIVE', now, now),
      new CostCenterBusiness(id, params.owner, [], params.description),
      new CostCenterExtension(id, []),
      new CostCenterState(id, 0, 0, now),
    );
    agg.upsertCostCenter(cc);
    await financeRepo.save(agg);
    return cc;
  }

  async archiveCostCenter(costCenterId: string): Promise<void> {
    const id = String(costCenterId || '').trim();
    if (!id) return;
    const now = new Date();
    const agg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);
    const cc = (agg.costCenters || []).find((x) => x.id === id);
    if (!cc) return;
    cc.master.status = 'ARCHIVED';
    cc.master.updatedAt = now;
    agg.upsertCostCenter(cc);
    await financeRepo.save(agg);
  }

  async listStandardCosts(): Promise<StandardCostAggregate[]> {
    const agg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);
    return [...(agg.standardCosts || [])].sort((a, b) => b.master.updatedAt.getTime() - a.master.updatedAt.getTime());
  }

  async upsertStandardCost(input: unknown): Promise<StandardCostAggregate> {
    const params = upsertStandardCostSchema.parse(input);
    const now = new Date();
    const agg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);

    const existingActive = (agg.standardCosts || []).find(
      (x) => x.master.skuId === params.skuId && x.master.status === 'ACTIVE',
    );

    const id = existingActive?.id ?? `STD-${params.skuId}-${Date.now()}`;
    const master = existingActive?.master
      ? existingActive.master
      : new StandardCostMaster(id, params.skuId, '1.0.0', 'ACTIVE', params.effectiveFrom, now, now);
    master.skuId = params.skuId;
    master.status = 'ACTIVE';
    master.effectiveFrom = params.effectiveFrom;
    master.updatedAt = now;

    const biz = existingActive?.biz
      ? existingActive.biz
      : new StandardCostBusiness(id, params.currency, params.uom, 0, 0, 0, []);
    biz.currency = params.currency;
    biz.uom = params.uom;
    biz.materialUnitCost = params.materialUnitCost;
    biz.laborUnitCost = params.laborUnitCost;
    biz.overheadUnitCost = params.overheadUnitCost;

    const ext = new StandardCostExtension(id, params.traceToken, params.reasoning, now);
    const state = new StandardCostState(id, now);

    const sc = new StandardCostAggregate(master, biz, ext, state);
    agg.upsertStandardCost(sc);
    await financeRepo.save(agg);
    return sc;
  }

  /**
   * Resolve a cost center id for a given production MO.
   * This is intentionally simple and deterministic in the in-memory phase.
   */
  async resolveCostCenterForMo(moId: string): Promise<string> {
    const id = String(moId || '').trim();
    if (!id) return 'CC-UNASSIGNED';
    const mo = await productionRepo.findById(id);
    if (!mo) return 'CC-UNASSIGNED';

    const factory = String(mo.master.factory || '').trim();
    if (!factory) return 'CC-UNASSIGNED';

    const normalized = factory.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const ccId = `CC-FAC-${normalized || 'UNKNOWN'}`;

    const finAgg = await financeRepo.getFiscalPeriod(this.fiscalPeriodId);
    const exists = (finAgg.costCenters || []).some((x) => x.id === ccId);
    if (!exists) {
      const now = new Date();
      const cc = new CostCenterAggregate(
        new CostCenterMaster(ccId, factory, 'ACTIVE', now, now),
        new CostCenterBusiness(ccId, 'SYSTEM', ['AUTO'], 'Auto-created from Production.factory.'),
        new CostCenterExtension(ccId, []),
        new CostCenterState(ccId, 0, 0, now),
      );
      finAgg.upsertCostCenter(cc);
      await financeRepo.save(finAgg);
    }

    return ccId;
  }
}

export const costingService = new CostingService();




























