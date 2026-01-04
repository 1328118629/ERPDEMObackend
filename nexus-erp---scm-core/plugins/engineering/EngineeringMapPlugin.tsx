import React, { useMemo, useState } from 'react';
import type { PluginDefinition } from '../../types';
import { Card, Badge, Button, SearchInput } from '../../ui/components/SharedUI';
import { registry } from '../../core/Registry';
import { inventoryService } from '../../application/InventoryService';
import { productionService } from '../../application/ProductionService';
import { financeCausalService } from '../../application/FinanceCausalService';
import { buildO2CProjection } from '../../application/projections/o2cProjection';
import { buildWipProjection } from '../../application/projections/wipProjection';
import { buildP2PProjection } from '../../application/projections/p2pProjection';
import { buildMesProjection } from '../../application/projections/mesProjection';
import { buildClosureItems } from '../closure/closureModel';
import { getFinancialThresholds, isThresholdPolicyPresent } from '../../application/governance/ThresholdPolicy';

type Domain = 'EXECUTION' | 'WMS' | 'MES' | 'FINANCE' | 'GOV' | 'INTEGRATION';
type NodeStatus = 'DONE' | 'PARTIAL' | 'MISSING';

type GraphNode = {
    id: string;
    label: string;
    domain: Domain;
    status: NodeStatus;
    why: string;
    checks: Array<{ label: string; ok: boolean }>;
    files?: string[];
    navigateTo?: string;
};

type GraphEdge = {
    from: string;
    to: string;
    label: string;
};

type ViewMode = 'MAP' | 'PROGRESS' | 'DEV_LOG';

const UI_TEXT = {
    TITLE: 'Engineering Map',
    SUBTITLE: 'Real-time architecture + progress, derived from running code capabilities (no hand-wavy docs).',
    VIEW_MAP: 'System Map',
    VIEW_PROGRESS: 'Progress',
    VIEW_LOG: 'Dev Log',
    SEARCH: 'Search',
    FILTER: 'Filter',
    ALL: 'All',
    SAVE: 'Save',
    CLEAR: 'Clear',
    ADD_ENTRY: 'Add entry',
    COPY: 'Copy',
} as const;

const STORAGE_KEYS = {
    devLog: 'nexus:engineering:devLog:v1',
} as const;

function safeGet(key: string): string {
    try {
        return String(window?.localStorage?.getItem(key) || '');
    } catch {
        return '';
    }
}

function safeSet(key: string, value: string): void {
    try {
        window?.localStorage?.setItem(key, value);
    } catch {
        // ignore
    }
}

function isFn(v: unknown): boolean {
    return typeof v === 'function';
}

function toStatus(ok: boolean, partialOk?: boolean): NodeStatus {
    if (ok) return 'DONE';
    if (partialOk) return 'PARTIAL';
    return 'MISSING';
}

function statusColor(s: NodeStatus): string {
    if (s === 'DONE') return 'border-emerald-200 bg-emerald-50';
    if (s === 'PARTIAL') return 'border-amber-200 bg-amber-50';
    return 'border-rose-200 bg-rose-50';
}

function badgeStatus(s: NodeStatus): string {
    if (s === 'DONE') return 'OK';
    if (s === 'PARTIAL') return 'WARN';
    return 'TODO';
}

type DevLogEntry = {
    id: string;
    atIso: string;
    area: string;
    title: string;
    detail: string;
};

function parseDevLog(raw: string): DevLogEntry[] {
    const t = String(raw || '').trim();
    if (!t) return [];
    try {
        const x = JSON.parse(t);
        if (!Array.isArray(x)) return [];
        return x
            .map((e: any) => ({
                id: String(e.id || ''),
                atIso: String(e.atIso || ''),
                area: String(e.area || ''),
                title: String(e.title || ''),
                detail: String(e.detail || ''),
            }))
            .filter((e) => e.id && e.atIso && e.title);
    } catch {
        return [];
    }
}

export const EngineeringMapView: React.FC<{ onNavigate?: (moduleId: string) => void }> = ({ onNavigate }) => {
    const [mode, setMode] = useState<ViewMode>('MAP');
    const [query, setQuery] = useState('');
    const [domainFilter, setDomainFilter] = useState<Domain | 'ALL'>('ALL');

    const [logDraftArea, setLogDraftArea] = useState('ARCH');
    const [logDraftTitle, setLogDraftTitle] = useState('');
    const [logDraftDetail, setLogDraftDetail] = useState('');

    const pluginById = useMemo(() => {
        const list = registry.getAll();
        const m = new Map<string, string>();
        for (const p of list) m.set(p.id, p.name);
        return m;
    }, []);

    const nodes: GraphNode[] = useMemo(() => {
        const has = (id: string) => pluginById.has(id);

        const wmsOk = isFn((inventoryService as any).shipToSalesFromLot) && isFn((inventoryService as any).applyCycleCountByLot);
        const mesOk = isFn((buildMesProjection as any)) && isFn((productionService as any).listWorkCenters);
        const o2cOk = isFn((buildO2CProjection as any)) && isFn((financeCausalService as any).getO2CReconciliation);
        const p2pOk = isFn((buildP2PProjection as any)) && isFn((financeCausalService as any).getP2PReconciliation);
        const wipOk = isFn((buildWipProjection as any));

        return [
            {
                id: 'sales',
                label: pluginById.get('sales') || 'Sales',
                domain: 'EXECUTION',
                status: toStatus(has('sales')),
                why: 'Order execution entrypoint (O2C facts).',
                navigateTo: 'sales',
                checks: [{ label: 'sales plugin', ok: has('sales') }],
            },
            {
                id: 'procurement',
                label: pluginById.get('procurement') || 'Procurement',
                domain: 'EXECUTION',
                status: toStatus(has('procurement')),
                why: 'P2P entrypoint (PO approval, invoice, payment events).',
                navigateTo: 'procurement',
                checks: [{ label: 'procurement plugin', ok: has('procurement') }],
            },
            {
                id: 'production',
                label: pluginById.get('production') || 'Production (MES)',
                domain: 'MES',
                status: mesOk ? 'DONE' : has('production') ? 'PARTIAL' : 'MISSING',
                why: mesOk ? 'MES projection + work centers exist.' : 'MES exists but missing projection/work centers.',
                navigateTo: 'production',
                files: [
                    'application/projections/mesProjection.ts',
                    'plugins/production/ProductionPlugin.tsx',
                    'application/ProductionService.ts',
                ],
                checks: [
                    { label: 'production plugin', ok: has('production') },
                    { label: 'MES projection', ok: isFn((buildMesProjection as any)) },
                    { label: 'WorkCenters API', ok: isFn((productionService as any).listWorkCenters) },
                ],
            },
            {
                id: 'inventory',
                label: pluginById.get('inventory') || 'Inventory (WMS)',
                domain: 'WMS',
                status: wmsOk ? 'DONE' : has('inventory') ? 'PARTIAL' : 'MISSING',
                why: wmsOk ? 'Lot outbound + cycle count exist.' : 'WMS exists but missing hardening actions.',
                navigateTo: 'inventory',
                checks: [
                    { label: 'inventory plugin', ok: has('inventory') },
                    { label: 'shipToSalesFromLot', ok: isFn((inventoryService as any).shipToSalesFromLot) },
                    { label: 'applyCycleCountByLot', ok: isFn((inventoryService as any).applyCycleCountByLot) },
                ],
            },
            {
                id: 'finance',
                label: pluginById.get('finance') || 'Finance',
                domain: 'FINANCE',
                status: toStatus(has('finance'), o2cOk || p2pOk || wipOk),
                why: 'Financial reconciliation & gated posting.',
                navigateTo: 'finance',
                checks: [
                    { label: 'finance plugin', ok: has('finance') },
                    { label: 'O2C closure', ok: o2cOk },
                    { label: 'P2P closure', ok: p2pOk },
                    { label: 'WIP closure', ok: wipOk },
                ],
            },
            {
                id: 'integration_hub',
                label: pluginById.get('integration_hub') || 'Integration Hub',
                domain: 'INTEGRATION',
                status: toStatus(has('integration_hub')),
                why: 'Causal trace viewer (audit/replay).',
                navigateTo: 'integration_hub',
                checks: [{ label: 'integration_hub plugin', ok: has('integration_hub') }],
            },
            {
                id: 'gating_lab',
                label: pluginById.get('gating_lab') || 'Gating Lab',
                domain: 'GOV',
                status: toStatus(has('gating_lab')),
                why: 'Gate policy lab & governance controls.',
                navigateTo: 'gating_lab',
                checks: [{ label: 'gating_lab plugin', ok: has('gating_lab') }],
            },
            {
                id: 'closure_map',
                label: pluginById.get('closure_map') || 'Closure Map',
                domain: 'GOV',
                status: toStatus(has('closure_map')),
                why: 'Closure status derived from real capabilities.',
                navigateTo: 'closure_map',
                checks: [{ label: 'closure_map plugin', ok: has('closure_map') }],
            },
            {
                id: 'constitution',
                label: pluginById.get('constitution') || 'Constitution',
                domain: 'GOV',
                status: toStatus(has('constitution')),
                why: 'Frozen governance rules & thresholds.',
                navigateTo: 'constitution',
                checks: [{ label: 'constitution plugin', ok: has('constitution') }],
            },
        ];
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const edges: GraphEdge[] = useMemo(() => {
        return [
            { from: 'sales', to: 'finance', label: 'O2C' },
            { from: 'sales', to: 'production', label: 'MO demand' },
            { from: 'procurement', to: 'finance', label: 'P2P' },
            { from: 'inventory', to: 'finance', label: 'valuation/COGS' },
            { from: 'production', to: 'inventory', label: 'putaway' },
            { from: 'production', to: 'finance', label: 'WIP' },
            { from: 'finance', to: 'gating_lab', label: 'gating' },
            { from: 'finance', to: 'integration_hub', label: 'trace' },
            { from: 'production', to: 'integration_hub', label: 'trace' },
            { from: 'inventory', to: 'integration_hub', label: 'trace' },
            { from: 'constitution', to: 'gating_lab', label: 'rules' },
            { from: 'constitution', to: 'closure_map', label: 'closure doctrine' },
        ];
    }, []);

    const filteredNodes = useMemo(() => {
        const q = query.trim().toLowerCase();
        return nodes
            .filter((n) => (domainFilter === 'ALL' ? true : n.domain === domainFilter))
            .filter((n) => {
                if (!q) return true;
                const hay = `${n.id} ${n.label} ${n.domain} ${n.status} ${n.why} ${(n.files || []).join(' ')}`.toLowerCase();
                return hay.includes(q);
            });
    }, [nodes, query, domainFilter]);

    const closureItems = useMemo(() => buildClosureItems(), []);
    const closureSummary = useMemo(() => {
        const domains = ['ERP', 'MES', 'WMS'] as const;
        const byDomain = domains.map((d) => {
            const items = closureItems.filter((x) => x.domain === d);
            const total = items.length;
            const done = items.filter((x) => x.status === 'DONE').length;
            const partial = items.filter((x) => x.status === 'PARTIAL').length;
            const missing = items.filter((x) => x.status === 'MISSING').length;
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            return { domain: d, total, done, partial, missing, pct, items };
        });
        return byDomain;
    }, [closureItems]);

    const policyPresent = useMemo(() => isThresholdPolicyPresent(), []);
    const financialThresholds = useMemo(() => getFinancialThresholds(), []);

    const devLog = useMemo(() => parseDevLog(safeGet(STORAGE_KEYS.devLog)), []);
    const [logEntries, setLogEntries] = useState<DevLogEntry[]>(devLog);

    const addLogEntry = async () => {
        const title = logDraftTitle.trim();
        const detail = logDraftDetail.trim();
        const area = logDraftArea.trim() || 'ARCH';
        if (!title || !detail) return;
        const next: DevLogEntry = {
            id: `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            atIso: new Date().toISOString(),
            area,
            title,
            detail,
        };
        const merged = [next, ...logEntries];
        setLogEntries(merged);
        safeSet(STORAGE_KEYS.devLog, JSON.stringify(merged));
        setLogDraftTitle('');
        setLogDraftDetail('');
    };

    const clearLog = () => {
        setLogEntries([]);
        safeSet(STORAGE_KEYS.devLog, JSON.stringify([]));
    };

    const layout = useMemo(() => {
        // Deterministic layout (no placeholder / no physics): columns by domain.
        const domainX: Record<Domain, number> = {
            EXECUTION: 120,
            WMS: 360,
            MES: 360,
            FINANCE: 600,
            GOV: 840,
            INTEGRATION: 840,
        };
        const domainY: Record<Domain, number> = {
            EXECUTION: 140,
            WMS: 220,
            MES: 420,
            FINANCE: 320,
            GOV: 180,
            INTEGRATION: 420,
        };
        const lane: Record<string, { x: number; y: number }> = {};
        const counters: Record<Domain, number> = {
            EXECUTION: 0,
            WMS: 0,
            MES: 0,
            FINANCE: 0,
            GOV: 0,
            INTEGRATION: 0,
        };
        for (const n of nodes) {
            const idx = counters[n.domain];
            counters[n.domain] += 1;
            lane[n.id] = { x: domainX[n.domain], y: domainY[n.domain] + idx * 130 };
        }
        return lane;
    }, [nodes]);

    return (
        <div className="space-y-8">
            <header className="flex items-end justify-between gap-4">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase italic leading-none">{UI_TEXT.TITLE}</h1>
                    <p className="text-slate-400 mt-4 font-bold uppercase text-[10px] tracking-[0.35em] border-l-4 border-indigo-600 pl-6 italic">
                        {UI_TEXT.SUBTITLE}
                    </p>
                </div>
                <div className="flex gap-2 p-1.5 bg-slate-100 rounded-2xl shadow-inner w-fit">
                    <button onClick={() => setMode('MAP')} className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${mode === 'MAP' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'}`}>{UI_TEXT.VIEW_MAP}</button>
                    <button onClick={() => setMode('PROGRESS')} className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${mode === 'PROGRESS' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'}`}>{UI_TEXT.VIEW_PROGRESS}</button>
                    <button onClick={() => setMode('DEV_LOG')} className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${mode === 'DEV_LOG' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'}`}>{UI_TEXT.VIEW_LOG}</button>
                </div>
            </header>

            <div className="grid grid-cols-12 gap-6">
                <div className="col-span-12 md:col-span-4">
                    <Card className="p-8 rounded-[2.5rem] bg-white border border-slate-100 shadow-xl">
                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.SEARCH}</div>
                        <SearchInput value={query} onChange={(e) => setQuery(String((e.target as any).value || ''))} className="mt-3" />

                        <div className="mt-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.FILTER}</div>
                        <select
                            value={domainFilter}
                            onChange={(e) => setDomainFilter((e.target.value as any) || 'ALL')}
                            className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                        >
                            <option value="ALL">{UI_TEXT.ALL}</option>
                            {(['EXECUTION', 'WMS', 'MES', 'FINANCE', 'GOV', 'INTEGRATION'] as Domain[]).map((d) => (
                                <option key={d} value={d}>
                                    {d}
                                </option>
                            ))}
                        </select>

                        <div className="mt-6 p-4 rounded-2xl bg-slate-50 border border-slate-100">
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Legend</div>
                            <div className="mt-3 space-y-2">
                                <div className="flex items-center justify-between"><span className="text-[10px] font-mono text-slate-600">DONE</span><Badge status="OK" size="sm" /></div>
                                <div className="flex items-center justify-between"><span className="text-[10px] font-mono text-slate-600">PARTIAL</span><Badge status="WARN" size="sm" /></div>
                                <div className="flex items-center justify-between"><span className="text-[10px] font-mono text-slate-600">MISSING</span><Badge status="TODO" size="sm" /></div>
                            </div>
                        </div>
                    </Card>
                </div>

                <div className="col-span-12 md:col-span-8">
                    {mode === 'MAP' && (
                        <Card className="p-8 rounded-[2.5rem] bg-white border border-slate-100 shadow-xl overflow-auto">
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">System graph</div>
                            <div className="mt-4">
                                <svg width={980} height={720} className="bg-slate-50 rounded-[2rem] border border-slate-100">
                                    {edges.map((e, idx) => {
                                        const a = layout[e.from];
                                        const b = layout[e.to];
                                        if (!a || !b) return null;
                                        const x1 = a.x;
                                        const y1 = a.y;
                                        const x2 = b.x;
                                        const y2 = b.y;
                                        const mx = (x1 + x2) / 2;
                                        const my = (y1 + y2) / 2;
                                        return (
                                            <g key={idx}>
                                                <path d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`} stroke="#94a3b8" strokeWidth={2} fill="none" />
                                                <text x={mx} y={my - 6} fontSize={10} fontFamily="ui-monospace, SFMono-Regular" fill="#64748b" textAnchor="middle">
                                                    {e.label}
                                                </text>
                                            </g>
                                        );
                                    })}
                                    {nodes.map((n) => {
                                        const p = layout[n.id];
                                        if (!p) return null;
                                        const w = 170;
                                        const h = 64;
                                        const x = p.x - w / 2;
                                        const y = p.y - h / 2;
                                        const stroke = n.status === 'DONE' ? '#a7f3d0' : n.status === 'PARTIAL' ? '#fde68a' : '#fecaca';
                                        const fill = n.status === 'DONE' ? '#ecfdf5' : n.status === 'PARTIAL' ? '#fffbeb' : '#fff1f2';
                                        return (
                                            <g key={n.id} onClick={() => n.navigateTo && onNavigate?.(n.navigateTo)} style={{ cursor: n.navigateTo ? 'pointer' : 'default' }}>
                                                <rect x={x} y={y} width={w} height={h} rx={18} fill={fill} stroke={stroke} strokeWidth={2} />
                                                <text x={p.x} y={p.y - 6} fontSize={12} fontWeight={900} fontFamily="ui-sans-serif" fill="#0f172a" textAnchor="middle">
                                                    {n.label}
                                                </text>
                                                <text x={p.x} y={p.y + 14} fontSize={10} fontFamily="ui-monospace, SFMono-Regular" fill="#475569" textAnchor="middle">
                                                    {n.domain} • {n.status}
                                                </text>
                                            </g>
                                        );
                                    })}
                                </svg>
                            </div>
                            <div className="mt-4 text-[10px] font-mono text-slate-500">
                                Click a node to navigate (if the plugin exists).
                            </div>
                        </Card>
                    )}

                    {mode === 'PROGRESS' && (
                        <div className="space-y-6">
                            <Card className="p-8 rounded-[2.5rem] bg-white border border-slate-100 shadow-xl">
                                <div className="flex items-start justify-between gap-4">
                                    <div>
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Closure Overview</div>
                                        <div className="mt-2 text-[11px] font-mono text-slate-500">
                                            Pulled from the same capability checks as Closure Map (real code signals).
                                        </div>
                                    </div>
                                    <Button
                                        variant="outline"
                                        className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                        onClick={() => onNavigate?.('closure_map')}
                                    >
                                        Open Closure Map
                                    </Button>
                                </div>

                                <div className="mt-6 grid grid-cols-12 gap-4">
                                    {closureSummary.map((d) => (
                                        <div key={d.domain} className="col-span-12 md:col-span-4 p-5 rounded-[2rem] bg-slate-50 border border-slate-100">
                                            <div className="flex items-start justify-between gap-4">
                                                <div>
                                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{d.domain}</div>
                                                    <div className="mt-1 text-3xl font-black text-slate-900 italic">{d.pct}%</div>
                                                    <div className="mt-1 text-[10px] font-mono text-slate-500">
                                                        done={d.done} • partial={d.partial} • missing={d.missing}
                                                    </div>
                                                </div>
                                                <Badge status={d.done === d.total ? 'OK' : d.missing > 0 ? 'WARN' : 'PARTIAL'} size="sm" />
                                            </div>

                                            <div className="mt-4 space-y-2 max-h-56 overflow-y-auto custom-scrollbar">
                                                {d.items.map((it) => (
                                                    <button
                                                        key={it.id}
                                                        type="button"
                                                        onClick={() => it.navigateTo && onNavigate?.(it.navigateTo)}
                                                        className="w-full p-3 rounded-2xl bg-white border border-slate-100 text-left hover:bg-slate-50 transition-all"
                                                    >
                                                        <div className="flex items-start justify-between gap-3">
                                                            <div className="min-w-0">
                                                                <div className="text-[10px] font-black text-slate-800 truncate">{it.group}</div>
                                                                <div className="mt-1 text-[10px] font-mono text-slate-500 break-words">{it.name}</div>
                                                            </div>
                                                            <Badge status={it.status} size="sm" />
                                                        </div>
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </Card>

                            <Card className="p-8 rounded-[2.5rem] bg-white border border-slate-100 shadow-xl">
                                <div className="flex items-start justify-between gap-4">
                                    <div>
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Constitution Threshold Policy</div>
                                        <div className="mt-2 text-[11px] font-mono text-slate-500">
                                            Finance auto-posting enforces max amount / arbitration threshold (if configured in Constitution).
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Badge status={policyPresent ? 'PRESENT' : 'MISSING'} size="sm" />
                                        <Button
                                            variant="outline"
                                            className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                            onClick={() => onNavigate?.('constitution')}
                                        >
                                            Open Constitution
                                        </Button>
                                    </div>
                                </div>

                                <div className="mt-6 grid grid-cols-12 gap-4">
                                    <div className="col-span-12 md:col-span-6 p-5 rounded-[2rem] bg-slate-50 border border-slate-100">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">maxAutoPostAmount</div>
                                        <div className="mt-2 text-2xl font-black text-slate-900">
                                            {Number.isFinite(financialThresholds.maxAutoPostAmount) ? `¥${Number(financialThresholds.maxAutoPostAmount).toLocaleString()}` : '—'}
                                        </div>
                                        <div className="mt-1 text-[10px] font-mono text-slate-500">If exceeded: amount is clamped (when modulation is enabled).</div>
                                    </div>
                                    <div className="col-span-12 md:col-span-6 p-5 rounded-[2rem] bg-slate-50 border border-slate-100">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">requireArbitrationOver</div>
                                        <div className="mt-2 text-2xl font-black text-slate-900">
                                            {Number.isFinite(financialThresholds.requireArbitrationOver) ? `¥${Number(financialThresholds.requireArbitrationOver).toLocaleString()}` : '—'}
                                        </div>
                                        <div className="mt-1 text-[10px] font-mono text-slate-500">If exceeded: auto-post is blocked and a governance ticket is created.</div>
                                    </div>
                                </div>
                            </Card>

                            {filteredNodes.map((n) => (
                                <Card key={n.id} className={`p-8 rounded-[2.5rem] border shadow-xl ${statusColor(n.status)}`}>
                                    <div className="flex items-start justify-between gap-4">
                                        <div className="min-w-0">
                                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{n.domain}</div>
                                            <div className="mt-2 text-2xl font-black text-slate-900 truncate">{n.label}</div>
                                            <div className="mt-2 text-[11px] font-mono text-slate-600">{n.why}</div>
                                        </div>
                                        <div className="flex flex-col items-end gap-2 shrink-0">
                                            <Badge status={badgeStatus(n.status)} size="sm" />
                                            {n.navigateTo && (
                                                <Button
                                                    variant="outline"
                                                    className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                                    onClick={() => onNavigate?.(n.navigateTo!)}
                                                >
                                                    Open
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                    <div className="mt-6 grid grid-cols-12 gap-3">
                                        {n.checks.map((c) => (
                                            <div key={c.label} className="col-span-12 md:col-span-6 p-4 rounded-2xl bg-white border border-slate-100 flex items-center justify-between gap-3">
                                                <div className="text-[10px] font-mono text-slate-700">{c.label}</div>
                                                <Badge status={c.ok ? 'OK' : 'MISSING'} size="sm" />
                                            </div>
                                        ))}
                                    </div>
                                    {n.files && n.files.length > 0 && (
                                        <div className="mt-5 p-4 rounded-2xl bg-white border border-slate-100">
                                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Anchors</div>
                                            <div className="mt-3 space-y-2">
                                                {n.files.map((f) => (
                                                    <div key={f} className="flex items-center justify-between gap-3">
                                                        <div className="text-[11px] font-mono text-slate-600 truncate">{f}</div>
                                                        <Button
                                                            variant="outline"
                                                            className="h-9 px-3 rounded-xl font-black text-[9px] uppercase bg-white"
                                                            onClick={async () => {
                                                                try {
                                                                    if (navigator?.clipboard?.writeText) await navigator.clipboard.writeText(f);
                                                                } catch {
                                                                    // ignore
                                                                }
                                                            }}
                                                        >
                                                            {UI_TEXT.COPY}
                                                        </Button>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </Card>
                            ))}
                        </div>
                    )}

                    {mode === 'DEV_LOG' && (
                        <div className="space-y-6">
                            <Card className="p-8 rounded-[2.5rem] bg-white border border-slate-100 shadow-xl">
                                <div className="flex items-start justify-between gap-4">
                                    <div>
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Dev log</div>
                                        <div className="mt-2 text-[11px] font-mono text-slate-500">
                                            Stored locally at <span className="text-slate-900">{STORAGE_KEYS.devLog}</span>.
                                        </div>
                                    </div>
                                    <div className="flex gap-2">
                                        <Button variant="outline" className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white" onClick={clearLog}>
                                            {UI_TEXT.CLEAR}
                                        </Button>
                                    </div>
                                </div>

                                <div className="mt-6 grid grid-cols-12 gap-3">
                                    <div className="col-span-12 md:col-span-3">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Area</div>
                                        <input
                                            value={logDraftArea}
                                            onChange={(e) => setLogDraftArea(String((e.target as any).value || ''))}
                                            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                                        />
                                    </div>
                                    <div className="col-span-12 md:col-span-9">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Title</div>
                                        <input
                                            value={logDraftTitle}
                                            onChange={(e) => setLogDraftTitle(String((e.target as any).value || ''))}
                                            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                                        />
                                    </div>
                                    <div className="col-span-12">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Detail</div>
                                        <textarea
                                            value={logDraftDetail}
                                            onChange={(e) => setLogDraftDetail(String((e.target as any).value || ''))}
                                            className="w-full min-h-[120px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                                        />
                                    </div>
                                    <div className="col-span-12 flex justify-end">
                                        <Button className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-slate-900 text-white" onClick={addLogEntry}>
                                            {UI_TEXT.ADD_ENTRY}
                                        </Button>
                                    </div>
                                </div>
                            </Card>

                            <div className="space-y-4">
                                {logEntries.map((e) => (
                                    <Card key={e.id} className="p-8 rounded-[2.5rem] bg-white border border-slate-100 shadow-xl">
                                        <div className="flex items-start justify-between gap-4">
                                            <div className="min-w-0">
                                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                                    {e.area} • {e.atIso.slice(0, 19)}
                                                </div>
                                                <div className="mt-2 text-xl font-black text-slate-900">{e.title}</div>
                                                <pre className="mt-3 text-[11px] font-mono text-slate-600 whitespace-pre-wrap break-words">{e.detail}</pre>
                                            </div>
                                        </div>
                                    </Card>
                                ))}
                                {logEntries.length === 0 && (
                                    <Card className="p-10 rounded-[2.5rem] bg-white border border-slate-100 shadow-xl">
                                        <div className="text-[11px] font-mono text-slate-500">No entries yet.</div>
                                    </Card>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export const engineeringMapPlugin: PluginDefinition = {
    id: 'engineering_map',
    name: 'Engineering Map',
    version: '1.0.0',
    icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A2 2 0 013 15.382V6.618a2 2 0 011.553-1.894L9 2m0 18l6-3m-6 3V2m6 15l5.447-2.724A2 2 0 0021 12.382V3.618a2 2 0 00-1.553-1.894L15 0m0 17V0m0 17L9 20" />
        </svg>
    ),
    component: EngineeringMapView,
};


