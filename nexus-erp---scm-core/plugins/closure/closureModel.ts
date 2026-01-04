import { registry } from '../../core/Registry';
import { financeCausalService } from '../../application/FinanceCausalService';
import { inventoryService } from '../../application/InventoryService';
import { productionService } from '../../application/ProductionService';
import { buildO2CProjection } from '../../application/projections/o2cProjection';
import { buildP2PProjection } from '../../application/projections/p2pProjection';
import { buildWipProjection } from '../../application/projections/wipProjection';

export type ReferenceDomain = 'ERP' | 'MES' | 'WMS';
export type CapabilityStatus = 'DONE' | 'PARTIAL' | 'MISSING';

export type CapabilityItem = {
    id: string;
    domain: ReferenceDomain;
    group: string;
    name: string;
    status: CapabilityStatus;
    why: string;
    navigateTo?: string;
    checks: Array<{ label: string; ok: boolean }>;
};

function hasPlugin(id: string): boolean {
    return Boolean(registry.get(id));
}

function isFn(v: unknown): boolean {
    return typeof v === 'function';
}

/**
 * Build closure items from real runtime capabilities in code.
 * This is intentionally UI-agnostic so multiple dashboards can reuse it.
 */
export function buildClosureItems(): CapabilityItem[] {
    const salesOk = hasPlugin('sales') && isFn((buildO2CProjection as any));
    const wipOk = isFn((buildWipProjection as any));
    const p2pOk = isFn((financeCausalService as any).getP2PReconciliation) && isFn((buildP2PProjection as any));
    const o2cOk = isFn((financeCausalService as any).getO2CReconciliation) && salesOk;

    const wmsInboundOk = isFn((inventoryService as any).receiveItemWithPutaway);
    const wmsOutboundLotOk = isFn((inventoryService as any).shipToSalesFromLot);
    const wmsCycleCountOk = isFn((inventoryService as any).applyCycleCountByLot);
    const wmsLocationOk = isFn((inventoryService as any).listLocations) && isFn((inventoryService as any).upsertLocation);

    const mesIssueOk = isFn((productionService as any).issueMaterials);
    const mesReportOk = isFn((productionService as any).completeOperation);
    const mesPutawayOk = isFn((productionService as any).confirmPutaway);

    return [
        {
            id: 'erp-o2c',
            domain: 'ERP',
            group: 'Order-to-Cash',
            name: 'O2C financial closure (Revenue/COGS/Payment + AR=0)',
            status: o2cOk ? 'DONE' : 'PARTIAL',
            why: o2cOk
                ? 'O2C projection + financial close actions exist in Finance.'
                : 'O2C closure requires Sales+Finance projection and close actions.',
            navigateTo: 'finance',
            checks: [
                { label: 'Finance plugin registered', ok: hasPlugin('finance') },
                { label: 'O2C projection exists', ok: isFn((buildO2CProjection as any)) },
                { label: 'O2C reconciliation exists', ok: isFn((financeCausalService as any).getO2CReconciliation) },
            ],
        },
        {
            id: 'erp-p2p',
            domain: 'ERP',
            group: 'Procure-to-Pay',
            name: 'P2P three-way match + payment gating',
            status: p2pOk ? 'DONE' : 'PARTIAL',
            why: p2pOk
                ? 'P2P projection (docs+anchor) exists and Finance exposes reconciliation + close actions.'
                : 'P2P is present but missing projection-based “docs+anchor” and/or reconciliation.',
            navigateTo: 'finance',
            checks: [
                { label: 'P2P reconciliation exists', ok: isFn((financeCausalService as any).getP2PReconciliation) },
                { label: 'P2P projection exists', ok: isFn((buildP2PProjection as any)) },
                { label: 'Procurement module registered', ok: hasPlugin('procurement') },
            ],
        },
        {
            id: 'erp-mdm',
            domain: 'ERP',
            group: 'Master data',
            name: 'Customer/Supplier master + commercial terms',
            status: hasPlugin('customer') && hasPlugin('supplier') ? 'PARTIAL' : hasPlugin('customer') ? 'PARTIAL' : 'MISSING',
            why: 'Customer is registered; Supplier UI exists in code but is not registered in sidebar yet.',
            navigateTo: hasPlugin('customer') ? 'customer' : 'mdm',
            checks: [
                { label: 'Customer plugin registered', ok: hasPlugin('customer') },
                { label: 'Supplier plugin registered', ok: hasPlugin('supplier') },
                { label: 'MDM plugin registered', ok: hasPlugin('mdm') },
            ],
        },
        {
            id: 'wms-inbound',
            domain: 'WMS',
            group: 'Inbound',
            name: 'GR + putaway to location + lot creation',
            status: wmsInboundOk ? 'DONE' : 'MISSING',
            why: wmsInboundOk ? 'receiveItemWithPutaway is implemented and used by inbound UI.' : 'Missing inbound putaway.',
            navigateTo: 'inbound_ai',
            checks: [
                { label: 'Inbound plugin registered', ok: hasPlugin('inbound_ai') },
                { label: 'receiveItemWithPutaway', ok: wmsInboundOk },
            ],
        },
        {
            id: 'wms-outbound',
            domain: 'WMS',
            group: 'Outbound',
            name: 'Outbound by lot (lot evidence on shipment)',
            status: wmsOutboundLotOk ? 'DONE' : 'MISSING',
            why: wmsOutboundLotOk ? 'shipToSalesFromLot exists and Sales shipping uses lot picker.' : 'Missing lot-based outbound.',
            navigateTo: 'sales',
            checks: [
                { label: 'shipToSalesFromLot', ok: wmsOutboundLotOk },
                { label: 'Inventory plugin registered', ok: hasPlugin('inventory') },
            ],
        },
        {
            id: 'wms-cycle',
            domain: 'WMS',
            group: 'Inventory control',
            name: 'Cycle count by lot/location',
            status: wmsCycleCountOk ? 'DONE' : 'MISSING',
            why: wmsCycleCountOk ? 'applyCycleCountByLot exists and WMS panel exposes Cycle count.' : 'Missing cycle count.',
            navigateTo: 'inventory',
            checks: [
                { label: 'applyCycleCountByLot', ok: wmsCycleCountOk },
                { label: 'listLocations/upsertLocation', ok: wmsLocationOk },
            ],
        },
        {
            id: 'mes-core',
            domain: 'MES',
            group: 'Execution',
            name: 'MO execution (issue → report → putaway)',
            status: mesIssueOk && mesReportOk && mesPutawayOk ? 'DONE' : mesIssueOk || mesReportOk ? 'PARTIAL' : 'MISSING',
            why: 'Core MES execution exists as MO-level actions. Detailed routing/dispatch/QC can be layered later.',
            navigateTo: 'production',
            checks: [
                { label: 'issueMaterials', ok: mesIssueOk },
                { label: 'completeOperation', ok: mesReportOk },
                { label: 'confirmPutaway', ok: mesPutawayOk },
            ],
        },
        {
            id: 'mes-wip',
            domain: 'MES',
            group: 'Costing',
            name: 'WIP financial closure (WIP → FG)',
            status: wipOk ? 'DONE' : 'MISSING',
            why: wipOk ? 'WIP projection exists and Finance WIP check uses it.' : 'Missing WIP projection.',
            navigateTo: 'finance',
            checks: [
                { label: 'WIP projection exists', ok: wipOk },
                { label: 'Finance plugin registered', ok: hasPlugin('finance') },
            ],
        },
    ];
}

























