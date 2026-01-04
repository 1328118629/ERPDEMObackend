import { registry } from '../core/Registry';
import { productionRepo } from '../infrastructure/ProductionRepo';
import { productionService } from '../application/ProductionService';
import { financeRepo } from '../infrastructure/FinanceRepo';
import { inventoryRepo } from '../infrastructure/InventoryRepo';

type SmokeResult = {
  moId: string;
  materialIssued: number;
  laborApplied: number;
  overheadApplied: number;
  fgPutawayValue: number;
  wipDebits: number;
  wipCredits: number;
  passed: boolean;
};

function sumRuleDr(finAgg: any, ruleCode: string, sourceId: string): number {
  const rule = finAgg.rules.find((r: any) => r.master.code === ruleCode);
  if (!rule) return 0;
  const snapshotSourceById = new Map(finAgg.snapshots.map((s: any) => [s.id, s.sourceId]));
  return finAgg.ledger
    .filter((e: any) => e.direction === 'DR')
    .filter((e: any) => e.ruleVersionId === rule.master.id)
    .filter((e: any) => snapshotSourceById.get(e.contextSnapshotId) === sourceId)
    .reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
}

function sumRuleCr(finAgg: any, ruleCode: string, sourceId: string): number {
  const rule = finAgg.rules.find((r: any) => r.master.code === ruleCode);
  if (!rule) return 0;
  const snapshotSourceById = new Map(finAgg.snapshots.map((s: any) => [s.id, s.sourceId]));
  return finAgg.ledger
    .filter((e: any) => e.direction === 'CR')
    .filter((e: any) => e.ruleVersionId === rule.master.id)
    .filter((e: any) => snapshotSourceById.get(e.contextSnapshotId) === sourceId)
    .reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
}

async function run(): Promise<SmokeResult> {
  void registry;

  const all = await productionRepo.findAll();
  const inv = await inventoryRepo.findAll();
  const existingSkuIds = new Set(inv.map((i) => i.id));

  const mo =
    all.find((m) => m.id.startsWith('MO-') && existingSkuIds.has(m.master.skuId)) ||
    all.find((m) => existingSkuIds.has(m.master.skuId)) ||
    all[0];
  if (!mo) throw new Error('No MO found in ProductionRepo.');

  const moId = mo.id;

  await productionService.issueMaterials(moId);
  await productionService.completeOperation(moId, 'EMP-000', 'M1-SEW-01', 10);
  await productionService.confirmPutaway(moId);

  const finAgg = await financeRepo.getFiscalPeriod('FY2024-LIVE');

  const materialIssued = sumRuleDr(finAgg, 'WIP_MATERIAL_ISSUE', moId);
  const laborApplied = sumRuleDr(finAgg, 'WIP_LABOR_APPLY', moId);
  const overheadApplied = sumRuleDr(finAgg, 'WIP_OVERHEAD_APPLY', moId);
  const fgPutawayValue = sumRuleDr(finAgg, 'WIP_CLOSE_TO_FG', moId);

  // WIP account movement should net to (debits - credits) == remaining WIP.
  // For this smoke, we just assert the debit side is present and close-to-FG is posted.
  const wipDebits = materialIssued + laborApplied + overheadApplied;
  const wipCredits = sumRuleCr(finAgg, 'WIP_CLOSE_TO_FG', moId);

  const passed = wipDebits > 0 && fgPutawayValue > 0 && Math.abs(fgPutawayValue - wipCredits) < 1e-6;

  return { moId, materialIssued, laborApplied, overheadApplied, fgPutawayValue, wipDebits, wipCredits, passed };
}

run()
  .then((r) => {
    console.log(JSON.stringify(r, null, 2));
    if (!r.passed) process.exit(1);
    process.exit(0);
  })
  .catch((err) => {
    console.error('WIP smoke test crashed:', err);
    process.exit(1);
  });


