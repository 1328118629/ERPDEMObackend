import { registry } from '../core/Registry';
import { salesService } from '../application/SalesService';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { financeRepo } from '../infrastructure/FinanceRepo';

type SmokeResult = {
  orderId: string;
  wmsOutboundCost: number;
  postedCogs: number;
  blockedByGate: boolean;
  openTickets: number;
};

function sumOutboundCostForOrder(movements: any[], orderId: string): number {
  return movements
    .filter((m) => m.type === 'OUTBOUND_SO' && m.referenceId === orderId)
    .reduce((s, m) => s + Math.abs(Number(m.totalValueChange) || 0), 0);
}

async function getPostedCogsForOrder(orderId: string): Promise<number> {
  const agg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
  const rule = agg.rules.find((r) => r.master.code === 'O2C_FULFILL');
  if (!rule) return 0;

  const snapshotSourceById = new Map<string, string>();
  agg.snapshots.forEach((s) => snapshotSourceById.set(s.id, s.sourceId));

  // DR only to avoid double counting.
  return agg.ledger
    .filter((e) => e.direction === 'DR')
    .filter((e) => e.ruleVersionId === rule.master.id)
    .filter((e) => snapshotSourceById.get(e.contextSnapshotId) === orderId)
    .filter((e) => e.account === 'COST_OF_GOODS_SOLD')
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);
}

async function run(): Promise<SmokeResult> {
  // Side-effect import ensures finance auto-posting capability is registered.
  void registry;

  const orderId = await salesService.submitOrder({
    customerId: 'CUST-007',
    amount: 2000,
    items: [
      { skuId: 'SKU-TEE-001', qty: 10, unitPrice: 50 },
      { skuId: 'SKU-JACKET-001', qty: 2, unitPrice: 750 },
    ],
  });

  await salesService.fulfillOrder(orderId);

  const invAggs = await inventoryRepo.findAll();
  const allMovements = invAggs.flatMap((a) => a.movements);
  const wmsOutboundCost = sumOutboundCostForOrder(allMovements, orderId);
  const postedCogs = await getPostedCogsForOrder(orderId);

  const fin = await financeRepo.getFiscalPeriod('FY2024-LIVE');
  const blockedByGate = postedCogs === 0;
  const openTickets = fin.tickets.filter((t) => t.status === 'OPEN').length;

  return { orderId, wmsOutboundCost, postedCogs, blockedByGate, openTickets };
}

run()
  .then((r) => {
    const ok = Math.abs(r.wmsOutboundCost - r.postedCogs) < 1e-6 && r.wmsOutboundCost > 0;
    console.log(JSON.stringify(r, null, 2));
    if (!ok) {
      console.error(
        `O2C smoke test failed: expected postedCogs == wmsOutboundCost. got postedCogs=${r.postedCogs}, wmsOutboundCost=${r.wmsOutboundCost}`,
      );
      process.exit(1);
    }
    process.exit(0);
  })
  .catch((err) => {
    console.error('O2C smoke test crashed:', err);
    process.exit(1);
  });






