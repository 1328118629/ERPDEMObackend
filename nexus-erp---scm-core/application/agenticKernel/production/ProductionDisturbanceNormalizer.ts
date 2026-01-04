import { DisturbanceEvent, EvidenceRef } from '../types';
import { ProductionAggregate } from '../../../domains/production/domain';
import { InventoryAggregate } from '../../../domains/inventory/domain';

function nowIso(): string {
  return new Date().toISOString();
}

function mintId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

type NormalizerInput = {
  mos: ProductionAggregate[];
  inventory: InventoryAggregate[];
  horizonDays: number;
};

/**
 * Normalizes heterogeneous facts (BOM, inventory availability, sample completion) into stable DisturbanceEvents.
 * Downstream decision logic should ONLY consume DisturbanceEvents, not raw StateLog pulses.
 */
export class ProductionDisturbanceNormalizer {
  normalize(input: NormalizerInput): DisturbanceEvent[] {
    const mos = Array.isArray(input.mos) ? input.mos : [];
    const horizonDays = Math.max(1, Math.floor(Number(input.horizonDays || 7)));
    const invBySkuId = new Map((input.inventory || []).map((i) => [i.id, i]));

    // Sample readiness derived from existence/status of SAMPLE MO for the same order (styleNo stores orderId).
    const sampleByOrderId = new Map<string, ProductionAggregate[]>();
    for (const mo of mos) {
      const orderId = String(mo.master.styleNo || '').trim();
      if (!orderId) continue;
      if (mo.master.orderType !== 'SAMPLE') continue;
      sampleByOrderId.set(orderId, [...(sampleByOrderId.get(orderId) || []), mo]);
    }

    const timeWindow = {
      fromIso: nowIso(),
      toIso: new Date(Date.now() + horizonDays * 86400000).toISOString(),
    };

    const out: DisturbanceEvent[] = [];
    for (const mo of mos) {
      if (String(mo.master.status || '').toUpperCase() === 'COMPLETED') continue;

      const orderId = String(mo.master.styleNo || '').trim();
      const scopeKey = `MO:${mo.id}`;
      const evidenceRefs: EvidenceRef[] = [
        { factId: mo.id, domainId: 'PRODUCTION' },
        ...(orderId ? [{ factId: orderId, domainId: 'SALES' as const }] : []),
      ];

      // No BOM => treat as disturbance (material-controlled scheduling cannot proceed deterministically).
      if (!Array.isArray(mo.bom) || mo.bom.length === 0) {
        out.push({
          id: mintId('DST-NOBOM'),
          type: 'NoBom',
          scopeKey,
          severity: 1,
          evidenceRefs,
          timeWindow,
          impactRadiusHint: 'MO',
          summary: `No BOM for MO ${mo.id}`,
        });
      } else {
        // Material shortages: compare requiredQty vs inventory totalAvailable
        let missingCount = 0;
        let totalLines = 0;
        for (const line of mo.bom) {
          totalLines++;
          const inv = invBySkuId.get(line.skuId);
          const available = Number(inv?.totalAvailable) || 0;
          const required = Number(line.requiredQty) || 0;
          if (required <= 0) continue;
          if (available < required) missingCount++;
        }
        if (missingCount > 0) {
          const severity = clamp01(totalLines > 0 ? missingCount / totalLines : 1);
          out.push({
            id: mintId('DST-MAT'),
            type: 'MaterialShortage',
            scopeKey,
            severity,
            evidenceRefs,
            timeWindow,
            impactRadiusHint: 'MO',
            summary: `Missing materials (${missingCount}/${totalLines}) for MO ${mo.id}`,
          });
        }
      }

      // Sample readiness: if there are SAMPLE MOs for the order, at least one must be COMPLETED.
      if (orderId) {
        const samples = sampleByOrderId.get(orderId) || [];
        const sampleReady = samples.length > 0 && samples.some((s) => String(s.master.status || '').toUpperCase() === 'COMPLETED');
        if (!sampleReady) {
          const sev = samples.length === 0 ? 1 : 0.8;
          out.push({
            id: mintId('DST-SAMPLE'),
            type: 'SampleNotReady',
            scopeKey,
            severity: sev,
            evidenceRefs: [...evidenceRefs, ...samples.map((s) => ({ factId: s.id, domainId: 'PRODUCTION' as const }))],
            timeWindow,
            impactRadiusHint: 'ORDER',
            summary: samples.length === 0 ? `No sample MO for order ${orderId}` : `Sample not completed for order ${orderId}`,
          });
        }
      }
    }

    return out;
  }
}

export const productionDisturbanceNormalizer = new ProductionDisturbanceNormalizer();


























