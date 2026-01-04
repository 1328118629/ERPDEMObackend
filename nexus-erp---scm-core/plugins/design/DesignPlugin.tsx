
import React, { useEffect, useMemo, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button, AIInsightBadge, FormField, SearchInput, UniversalFormModal } from '../../ui/components/SharedUI';
import { designService } from '../../application/DesignService';
import { productionRepo } from '../../infrastructure/ProductionRepo';
import { salesService, OrderCockpitRow } from '../../application/SalesService';
import { ProcessMethod, ProductionAggregate, ProductionMaster, WorkStationMachine } from '../../domains/production/domain';
import { DesignAggregate, StandardOperation } from '../../domains/design/domain';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';
import { recipeService, ProductRecipe } from '../../application/RecipeService';
import { cadVaultService } from '../../application/CadVaultService';
import { useToast } from '../../ui/interaction/toast/ToastContext';
import { rankQuickSearch } from '../../ui/search/quickSearch';
import { clearFocusContext, getFocusContext } from '../../ui/interaction/FocusContext';

type OperationModuleId = 'CUT' | 'SEW' | 'ACC' | 'FIN' | 'OTHER';

function normalizeModuleId(v: unknown): OperationModuleId {
    const s = String(v || '').toUpperCase().trim();
    if (s === 'CUT' || s === 'SEW' || s === 'ACC' || s === 'FIN' || s === 'OTHER') return s;
    return 'OTHER';
}

// --- 📊 Operation progress tile ---
const ProcessNode: React.FC<{
    op: any;
    isEditing: boolean;
    stepNo: number;
    moduleId: OperationModuleId;
    meta?: { category?: string; standardSmv?: number; machineType?: string };
    onChange: (val: any) => void;
    onChangeModule?: (moduleId: OperationModuleId) => void;
    onRemove?: () => void;
}> = ({ op, isEditing, stepNo, moduleId, meta, onChange, onChangeModule, onRemove }) => {
    const target = Math.max(0, Number(op.targetQty || 0));
    const done = Math.max(0, Number(op.completedQty || 0));
    const pct = target > 0 ? Math.round((done / target) * 100) : 0;
    return (
        <div className="w-full p-4 bg-slate-50 rounded-[1.75rem] border border-slate-100 hover:bg-white hover:shadow-lg transition-all">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center text-xs font-black shadow-lg shadow-indigo-200 shrink-0">
                        {stepNo}
                    </div>
                    <div className="min-w-0 flex-1">
                        {isEditing ? (
                            <input
                                value={op.name}
                                onChange={(e) => onChange({ ...op, name: e.target.value })}
                                className="w-full max-w-[420px] h-10 bg-white border border-indigo-200 rounded-2xl px-4 text-[12px] font-black text-slate-900 outline-none focus:border-indigo-500"
                            />
                        ) : (
                            <div className="text-[12px] font-black text-slate-900 truncate">{op.name}</div>
                        )}
                        <div className="mt-1 text-[10px] font-mono text-slate-400 truncate">
                            {String(op.id || '')}
                            {meta?.standardSmv !== undefined ? ` • SMV ${Number(meta.standardSmv).toFixed(2)}` : ''}
                            {meta?.machineType ? ` • ${meta.machineType}` : ''}
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 justify-end">
                    <div className="flex items-center gap-2 text-[10px] font-mono text-slate-500">
                        <span className="font-black text-slate-400">DONE</span>
                        {isEditing ? (
                            <>
                                <input
                                    type="number"
                                    value={done}
                                    onChange={(e) => onChange({ ...op, completedQty: Math.max(0, Number(e.target.value || 0)) })}
                                    className="w-20 h-10 rounded-2xl border border-slate-200 bg-white px-3 text-[11px] font-black text-slate-900 outline-none focus:border-indigo-500"
                                />
                                <span className="text-slate-300">/</span>
                                <input
                                    type="number"
                                    value={target}
                                    onChange={(e) => onChange({ ...op, targetQty: Math.max(0, Number(e.target.value || 0)) })}
                                    className="w-20 h-10 rounded-2xl border border-slate-200 bg-white px-3 text-[11px] font-black text-slate-900 outline-none focus:border-indigo-500"
                                />
                            </>
                        ) : (
                            <span className="font-black">{done}/{target}</span>
                        )}
                    </div>

                    {isEditing && onRemove && (
                        <button
                            type="button"
                            className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase text-rose-600 bg-white border border-rose-200 hover:bg-rose-50 transition-colors"
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                onRemove();
                            }}
                        >
                            Remove
                        </button>
                    )}

                    <div className={`text-[12px] font-black tabular-nums ${pct === 100 ? 'text-emerald-600' : 'text-indigo-600'}`}>{pct}%</div>
                </div>
            </div>

            <div className="mt-3 relative h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                    className={`absolute inset-y-0 left-0 transition-all duration-700 ${pct === 100 ? 'bg-emerald-500' : 'bg-indigo-500'}`}
                    style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                />
            </div>
        </div>
    );
};

const UI_TEXT = {
    RECIPE_REGISTRY: 'BOM / Recipe Registry',
    CREATE_RECIPE: 'Create recipe',
    CREATE_VERSION: 'New version',
    SAVE_RECIPE: 'Save recipe',
    PRODUCT_SKU: 'Product SKU',
    COMPONENTS: 'Components',
    ADD_COMPONENT: 'Add component',
    QTY_PER_UNIT: 'Qty / Unit',
    EFFECTIVE_FROM: 'Effective from (YYYY-MM-DD)',
    EFFECTIVE_TO: 'Effective to (optional)',
    VERSIONS: 'Versions',
    ACTIVATE: 'Activate',
    ACTIVE: 'ACTIVE',
    EFFECTIVE_NOW: 'EFFECTIVE',
    EMPTY: 'No recipes yet.',

    // Domain search placeholders (keep per-context search consistent).
    SEARCH_OPS_PLACEHOLDER: 'Search by id / name / machine…',
    SEARCH_ORDERS_PLACEHOLDER: 'Search by order id / customer / platform…',
    SEARCH_IE_PLACEHOLDER: 'Search by id / name / category…',
} as const;

type BomComponentDraft = { componentSkuId: string; qtyPerUnit: number };

const BomRecipeModal: React.FC<{
    title: string;
    subtitle: string;
    productSkuOptions: { label: string; value: string }[];
    componentSkuOptions: { label: string; value: string }[];
    defaultProductSkuId?: string;
    defaultComponents?: BomComponentDraft[];
    defaultEffectiveFromIso: string;
    defaultBaseQty?: number;
    onClose: () => void;
    onSave: (payload: {
        productSkuId: string;
        components: BomComponentDraft[];
        baseQty: number;
        effectiveFromIso: string;
        effectiveToIso: string | null;
    }) => Promise<void>;
}> = ({
    title,
    subtitle,
    productSkuOptions,
    componentSkuOptions,
    defaultProductSkuId = '',
    defaultComponents = [],
    defaultEffectiveFromIso,
    defaultBaseQty = 1,
    onClose,
    onSave,
}) => {
    const [productSkuId, setProductSkuId] = useState<string>(defaultProductSkuId);
    const [effectiveFromIso, setEffectiveFromIso] = useState<string>(defaultEffectiveFromIso);
    const [effectiveToIso, setEffectiveToIso] = useState<string>('');
    const [baseQty, setBaseQty] = useState<number>(Number.isFinite(defaultBaseQty) ? Math.max(1, Number(defaultBaseQty)) : 1);
    const [components, setComponents] = useState<BomComponentDraft[]>(
        defaultComponents.length > 0 ? defaultComponents : [{ componentSkuId: '', qtyPerUnit: 1 }]
    );
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    const validate = (): string | null => {
        if (!productSkuId) return 'Product SKU is required.';
        if (!Number.isFinite(baseQty) || baseQty <= 0) return 'Base quantity must be a positive number.';
        const from = new Date(effectiveFromIso);
        if (!Number.isFinite(from.getTime())) return 'Effective from date is invalid.';
        if (effectiveToIso) {
            const to = new Date(effectiveToIso);
            if (!Number.isFinite(to.getTime())) return 'Effective to date is invalid.';
            if (to.getTime() < from.getTime()) return 'Effective to must be >= effective from.';
        }
        const normalized = components
            .map(c => ({ componentSkuId: String(c.componentSkuId || '').trim(), qtyPerUnit: Number(c.qtyPerUnit) }))
            .filter(c => c.componentSkuId && Number.isFinite(c.qtyPerUnit) && c.qtyPerUnit > 0);
        if (normalized.length === 0) return 'At least one component line is required.';
        return null;
    };

    const handleSubmit = async () => {
        setErr(null);
        const v = validate();
        if (v) {
            setErr(v);
            return;
        }
        setBusy(true);
        try {
            await onSave({
                productSkuId: String(productSkuId).trim(),
                components: components
                    .map(c => ({ componentSkuId: String(c.componentSkuId || '').trim(), qtyPerUnit: Number(c.qtyPerUnit) }))
                    .filter(c => c.componentSkuId && Number.isFinite(c.qtyPerUnit) && c.qtyPerUnit > 0),
                baseQty: Math.max(1, Number(baseQty)),
                effectiveFromIso: String(effectiveFromIso).trim(),
                effectiveToIso: effectiveToIso ? String(effectiveToIso).trim() : null,
            });
        } catch (e: any) {
            setErr(e?.message || 'Save failed.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[250] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4">
            <div className="bg-white rounded-[3.5rem] w-full max-w-2xl shadow-3xl overflow-hidden animate-in zoom-in-95 duration-300 border border-slate-100">
                <header className="px-10 py-10 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                    <div>
                        <h2 className="text-3xl font-black text-slate-900 tracking-tighter uppercase">{title}</h2>
                        <p className="text-[10px] font-black text-slate-400 mt-2 uppercase tracking-[0.2em] italic">{subtitle}</p>
                        {err && <div className="mt-3 text-xs font-mono text-rose-600 break-words">{err}</div>}
                    </div>
                    <button onClick={onClose} className="w-12 h-12 rounded-full hover:bg-slate-200 flex items-center justify-center text-slate-300 text-2xl transition-all">✕</button>
                </header>

                <div className="p-10 space-y-8 max-h-[60vh] overflow-y-auto custom-scrollbar">
                    <div>
                        <div className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-2">
                            {UI_TEXT.PRODUCT_SKU} <span className="text-rose-500">*</span>
                        </div>
                        <select
                            value={productSkuId}
                            onChange={(e) => setProductSkuId(e.target.value)}
                            className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all appearance-none cursor-pointer"
                        >
                            <option value="">Click to select…</option>
                            {productSkuOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                        </select>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                            <div className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-2">
                                {UI_TEXT.EFFECTIVE_FROM} <span className="text-rose-500">*</span>
                            </div>
                            <input
                                type="date"
                                value={effectiveFromIso}
                                onChange={(e) => setEffectiveFromIso(e.target.value)}
                                className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                            />
                        </div>
                        <div>
                            <div className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-2">
                                {UI_TEXT.EFFECTIVE_TO}
                            </div>
                            <input
                                type="date"
                                value={effectiveToIso}
                                onChange={(e) => setEffectiveToIso(e.target.value)}
                                className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                            />
                        </div>
                    </div>

                    <div>
                        <div className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-2">
                            Base Qty <span className="text-rose-500">*</span>
                        </div>
                        <input
                            type="number"
                            step="1"
                            min="1"
                            value={baseQty}
                            onChange={(e) => setBaseQty(Math.max(1, Math.floor(Number(e.target.value))))}
                            className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                        />
                        <div className="mt-2 text-[10px] font-mono text-slate-400">
                            Component quantities are defined per this base quantity.
                        </div>
                    </div>

                    <div>
                        <div className="flex items-end justify-between">
                            <div className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-2">
                                {UI_TEXT.COMPONENTS} <span className="text-rose-500">*</span>
                            </div>
                            <Button
                                variant="outline"
                                className="h-10 px-4 rounded-2xl font-black uppercase text-[10px]"
                                onClick={() => setComponents(prev => [...prev, { componentSkuId: '', qtyPerUnit: 1 }])}
                            >
                                + {UI_TEXT.ADD_COMPONENT}
                            </Button>
                        </div>

                        <div className="space-y-3">
                            {components.map((row, idx) => (
                                <div key={idx} className="grid grid-cols-12 gap-3 items-center">
                                    <div className="col-span-12 md:col-span-7">
                                        <select
                                            value={row.componentSkuId}
                                            onChange={(e) => {
                                                const next = [...components];
                                                next[idx] = { ...next[idx], componentSkuId: e.target.value };
                                                setComponents(next);
                                            }}
                                            className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all appearance-none cursor-pointer"
                                        >
                                            <option value="">Click to select…</option>
                                            {componentSkuOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                        </select>
                                    </div>
                                    <div className="col-span-10 md:col-span-4">
                                        <input
                                            type="number"
                                            step="0.001"
                                            min="0"
                                            value={Number.isFinite(row.qtyPerUnit) ? row.qtyPerUnit : 1}
                                            onChange={(e) => {
                                                const next = [...components];
                                                next[idx] = { ...next[idx], qtyPerUnit: Number(e.target.value) };
                                                setComponents(next);
                                            }}
                                            className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                                            placeholder={UI_TEXT.QTY_PER_UNIT}
                                        />
                                    </div>
                                    <div className="col-span-2 md:col-span-1 flex justify-end">
                                        <Button
                                            variant="ghost"
                                            className="h-10 w-10 rounded-2xl font-black text-xs"
                                            onClick={() => setComponents(prev => prev.filter((_, i) => i !== idx))}
                                            disabled={components.length <= 1}
                                            aria-label="Remove line"
                                        >
                                            ✕
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                <footer className="p-10 bg-slate-50 border-t border-slate-100 flex gap-4">
                    <button type="button" onClick={onClose} className="flex-1 h-16 rounded-2xl font-black uppercase text-xs tracking-widest bg-white border border-slate-200 text-slate-400 hover:bg-slate-50 transition-colors">
                        取消
                    </button>
                    <button
                        type="button"
                        onClick={handleSubmit}
                        disabled={busy}
                        className="flex-[2] h-16 bg-slate-900 text-white rounded-2xl font-black uppercase text-xs tracking-[0.3em] shadow-2xl hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-50"
                    >
                        {busy ? 'Saving…' : UI_TEXT.SAVE_RECIPE}
                    </button>
                </footer>
            </div>
        </div>
    );
};

const RecipeRegistryPanel: React.FC = () => {
    const [recipes, setRecipes] = useState<ProductRecipe[]>([]);
    const [inv, setInv] = useState<any[]>([]);
    const [showCreate, setShowCreate] = useState(false);
    const [showNewVersion, setShowNewVersion] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selectedProductSkuId, setSelectedProductSkuId] = useState<string | null>(null);
    const [versions, setVersions] = useState<ProductRecipe[]>([]);

    const refresh = async () => {
        const [r, i] = await Promise.all([recipeService.listRecipes(), inventoryRepo.findAll()]);
        setRecipes(r);
        setInv(i);
    };

    useEffect(() => { refresh(); }, []);

    const refreshVersions = async (productSkuId: string) => {
        const v = await recipeService.listRecipeVersions(productSkuId);
        setVersions(v);
    };

    useEffect(() => {
        if (!selectedProductSkuId) return;
        refreshVersions(selectedProductSkuId).catch(() => {});
    }, [selectedProductSkuId]);

    const productSkuOptions = inv
        .filter((x: any) => String(x?.master?.category || '').toUpperCase() === 'PRODUCT')
        .map((x: any) => ({ label: `${x.master.name} • ${x.id}`, value: x.id }));
    const componentSkuOptions = inv
        .filter((x: any) => ['MATERIAL', 'ACCESSORY'].includes(String(x?.master?.category || '').toUpperCase()))
        .map((x: any) => ({ label: `${x.master.name} • ${x.id}`, value: x.id }));
    const todayIso = new Date().toISOString().slice(0, 10);
    const selectedActive = useMemo(() => {
        if (!selectedProductSkuId) return null;
        return versions.find(v => v.isActive) || versions[0] || null;
    }, [selectedProductSkuId, versions]);

    const defaultComponentDraftsForNewVersion: BomComponentDraft[] =
        selectedActive?.components?.map(c => ({ componentSkuId: c.componentSkuId, qtyPerUnit: c.qtyPerUnit })) || [];

    const isEffectiveNow = (r: ProductRecipe): boolean => {
        const now = new Date();
        const from = new Date(r.effectiveFromIso);
        const to = r.effectiveToIso ? new Date(r.effectiveToIso) : null;
        if (!Number.isFinite(from.getTime())) return false;
        if (to && !Number.isFinite(to.getTime())) return false;
        const nowMs = now.getTime();
        return from.getTime() <= nowMs && (!to || nowMs <= to.getTime());
    };

    return (
        <div className="px-4 pb-24 space-y-6">
            {showCreate && (
                <BomRecipeModal
                    title={UI_TEXT.RECIPE_REGISTRY}
                    subtitle="Define an explicit BOM so Production stops guessing components."
                    productSkuOptions={productSkuOptions}
                    componentSkuOptions={componentSkuOptions}
                    defaultEffectiveFromIso={todayIso}
                    defaultBaseQty={1}
                    onClose={() => { setShowCreate(false); setError(null); }}
                    onSave={async (payload) => {
                        setError(null);
                        await recipeService.upsertRecipe({
                            productSkuId: payload.productSkuId,
                            components: payload.components,
                            baseQty: payload.baseQty,
                            effectiveFromIso: payload.effectiveFromIso,
                            effectiveToIso: payload.effectiveToIso,
                            actor: 'ADMIN',
                            activate: true,
                        });
                        setShowCreate(false);
                        await refresh();
                    }}
                />
            )}

            {showNewVersion && (
                <BomRecipeModal
                    title={UI_TEXT.CREATE_VERSION}
                    subtitle="BOM versions are immutable snapshots. Creating a new version keeps auditability."
                    productSkuOptions={productSkuOptions}
                    componentSkuOptions={componentSkuOptions}
                    defaultProductSkuId={selectedProductSkuId || ''}
                    defaultComponents={defaultComponentDraftsForNewVersion}
                    defaultEffectiveFromIso={todayIso}
                    defaultBaseQty={(selectedActive as any)?.baseQty || 1}
                    onClose={() => { setShowNewVersion(false); setError(null); }}
                    onSave={async (payload) => {
                        setError(null);
                        await recipeService.upsertRecipe({
                            productSkuId: payload.productSkuId,
                            components: payload.components,
                            baseQty: payload.baseQty,
                            effectiveFromIso: payload.effectiveFromIso,
                            effectiveToIso: payload.effectiveToIso,
                            actor: 'ADMIN',
                            activate: true,
                        });
                        setShowNewVersion(false);
                        setSelectedProductSkuId(payload.productSkuId);
                        await refresh();
                        await refreshVersions(payload.productSkuId);
                    }}
                />
            )}

            <div className="flex items-end justify-between">
                <div>
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.RECIPE_REGISTRY}</div>
                    <div className="mt-2 text-sm font-bold text-slate-700">
                        Production issues materials from this registry before using any heuristic fallback.
                    </div>
                    {error && <div className="mt-2 text-xs font-mono text-rose-600 break-words">{error}</div>}
                </div>
                <div className="flex items-center gap-2">
                    {selectedProductSkuId && (
                        <Button variant="outline" className="h-12 px-6 rounded-2xl font-black uppercase text-[10px]" onClick={() => setShowNewVersion(true)}>
                            + {UI_TEXT.CREATE_VERSION}
                        </Button>
                    )}
                    <Button className="h-12 px-6 rounded-2xl font-black uppercase text-[10px]" onClick={() => setShowCreate(true)}>
                    + {UI_TEXT.CREATE_RECIPE}
                    </Button>
                </div>
            </div>

            <Card className="p-0 overflow-hidden border-none shadow-2xl rounded-[3rem] bg-white">
                <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-10 py-6 text-[9px] font-black uppercase tracking-widest italic">
                    <div className="col-span-4">Product</div>
                    <div className="col-span-6">Active Version</div>
                    <div className="col-span-2 text-right">Updated</div>
                </div>
                <div className="divide-y divide-slate-100">
                    {recipes.length === 0 ? (
                        <div className="px-10 py-10 text-sm font-bold text-slate-400">{UI_TEXT.EMPTY}</div>
                    ) : recipes.map(r => (
                        <button
                            key={r.productSkuId}
                            type="button"
                            onClick={() => setSelectedProductSkuId(r.productSkuId)}
                            className={`w-full text-left grid grid-cols-12 px-10 py-6 items-center hover:bg-slate-50 transition-colors ${
                                selectedProductSkuId === r.productSkuId ? 'bg-slate-50' : ''
                            }`}
                        >
                            <div className="col-span-4">
                                <div className="text-sm font-black text-slate-900">{r.productSkuId}</div>
                                <div className="text-[10px] font-mono text-slate-400">by {r.updatedBy}</div>
                            </div>
                            <div className="col-span-6 text-[10px] font-mono text-slate-700">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-[10px] font-black text-slate-900">v{r.versionNo}</span>
                                    {r.isActive && <Badge status={UI_TEXT.ACTIVE} size="sm" />}
                                    {isEffectiveNow(r) && <Badge status={UI_TEXT.EFFECTIVE_NOW} size="sm" />}
                                    <span className="text-[10px] font-mono text-slate-500">
                                        {r.effectiveFromIso}{r.effectiveToIso ? ` → ${r.effectiveToIso}` : ''}
                                    </span>
                                </div>
                                <div className="mt-1 text-[10px] font-mono text-slate-700">
                                    {r.components.map(c => `${c.componentSkuId}×${c.qtyPerUnit}`).join('  |  ')}
                                </div>
                            </div>
                            <div className="col-span-2 text-right text-[10px] font-mono text-slate-400">
                                {r.updatedAt}
                            </div>
                        </button>
                    ))}
                </div>
            </Card>

            {selectedProductSkuId && (
                <Card className="p-8 rounded-[3rem] border border-slate-200">
                    <div className="flex items-end justify-between">
                        <div>
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.VERSIONS}</div>
                            <div className="mt-2 text-sm font-black text-slate-900">{selectedProductSkuId}</div>
                        </div>
                        <Button variant="ghost" className="h-10 px-4 rounded-2xl font-black uppercase text-[10px]" onClick={() => setSelectedProductSkuId(null)}>
                            Close
                        </Button>
                    </div>

                    <div className="mt-6 divide-y divide-slate-100">
                        {versions.length === 0 ? (
                            <div className="py-8 text-sm font-bold text-slate-400">{UI_TEXT.EMPTY}</div>
                        ) : versions.map(v => (
                            <div key={v.id} className="py-5 flex items-center justify-between gap-4">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-xs font-black text-slate-900">v{v.versionNo}</span>
                                        {v.isActive && <Badge status={UI_TEXT.ACTIVE} size="sm" />}
                                        {isEffectiveNow(v) && <Badge status={UI_TEXT.EFFECTIVE_NOW} size="sm" />}
                                        <span className="text-[10px] font-mono text-slate-500">
                                            {v.effectiveFromIso}{v.effectiveToIso ? ` → ${v.effectiveToIso}` : ''}
                                        </span>
                                        <span className="text-[10px] font-mono text-slate-400">· {v.updatedAt}</span>
                                        <span className="text-[10px] font-mono text-slate-400">· {v.updatedBy}</span>
                                    </div>
                                    <div className="mt-2 text-[10px] font-mono text-slate-700 break-words">
                                        {v.components.map(c => `${c.componentSkuId}×${c.qtyPerUnit}`).join('  |  ')}
                                    </div>
                                </div>
                                <div className="shrink-0 flex items-center gap-2">
                                    {!v.isActive && (
                                        <Button
                                            variant="outline"
                                            className="h-10 px-4 rounded-2xl font-black uppercase text-[10px]"
                                            onClick={async () => {
                                                setError(null);
                                                try {
                                                    await recipeService.activateRecipeVersion({ productSkuId: selectedProductSkuId, versionId: v.id, actor: 'ADMIN' });
                                                    await refresh();
                                                    await refreshVersions(selectedProductSkuId);
                                                } catch (e: any) {
                                                    setError(e?.message || 'Unknown error');
                                                }
                                            }}
                                        >
                                            {UI_TEXT.ACTIVATE}
                                        </Button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </Card>
            )}
        </div>
    );
};

// --- 👗 统一款式详情中心 (Unified Detail Hub) ---
const UnifiedStyleDetail: React.FC<{ item: any; type: 'DESIGN' | 'PRODUCTION'; onBack: () => void }> = ({ item, type, onBack }) => {
    const toast = useToast();
    const [isEditing, setIsEditing] = useState(false);
    const [localItem, setLocalItem] = useState(JSON.parse(JSON.stringify(item)));
    const [soPool, setSoPool] = useState<OrderCockpitRow[]>([]);
    const [showSoBindModal, setShowSoBindModal] = useState(false);
    const [soBindQuery, setSoBindQuery] = useState('');
    const [ieOps, setIeOps] = useState<StandardOperation[]>([]);
    const [showDesignAddOp, setShowDesignAddOp] = useState(false);
    const [designAddMode, setDesignAddMode] = useState<'IE' | 'MANUAL'>('IE');
    const [designAddQuery, setDesignAddQuery] = useState('');
    const [designAddSelected, setDesignAddSelected] = useState<string[]>([]);
    const [designAddManualBatch, setDesignAddManualBatch] = useState('');
    const [showProdAddOp, setShowProdAddOp] = useState(false);
    const [prodAddMode, setProdAddMode] = useState<'IE' | 'MANUAL'>('IE');
    const [prodAddQuery, setProdAddQuery] = useState('');
    const [prodAddSelected, setProdAddSelected] = useState<string[]>([]);
    const [prodAddManualBatch, setProdAddManualBatch] = useState('');
    const [prodAddDraft, setProdAddDraft] = useState<{ opId: string; name: string; moduleId: OperationModuleId; targetQty: number }>({
        opId: '',
        name: '',
        moduleId: 'SEW',
        targetQty: 100,
    });
    const [prodOpsQuery, setProdOpsQuery] = useState('');
    const [cadFiles, setCadFiles] = useState<Array<{ id: string; fileName: string; mimeType: string; size: number; uploadedAtIso: string }>>([]);
    const [cadBusy, setCadBusy] = useState(false);
    const [cadPreview, setCadPreview] = useState<{ id: string; url: string; mimeType: string; fileName: string } | null>(null);
    const [saveBusy, setSaveBusy] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [saveOk, setSaveOk] = useState<string | null>(null);

    useEffect(() => {
        salesService.getCockpitView().then(setSoPool);
    }, []);

    useEffect(() => {
        Promise.all([designService.getIEAtoms(), designService.getIEProcedures()])
            .then(([atoms, procs]) => setIeOps([...(atoms || []), ...(procs || [])]))
            .catch(() => setIeOps([]));
    }, []);

    const isProd = type === 'PRODUCTION';
    const master = localItem.master;
    const thumbnail = isProd ? master.thumbnail : 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&q=80&w=400';

    // 绑定订单动作
    const bindOrder = (so: OrderCockpitRow) => {
        setLocalItem({
            ...localItem,
            master: {
                ...localItem.master,
                customerName: so.customer.name,
                contractNo: so.platformId,
                salesOrderId: so.id,
                dueDate: new Date(so.createdTime.includes('ago') ? Date.now() + 864000000 : so.createdTime) // 简单模拟转换
            }
        });
        setShowSoBindModal(false);
    };

    const designOperations = useMemo(() => {
        const ops = localItem?.techPack?.operations;
        return Array.isArray(ops) ? ops : [];
    }, [localItem?.techPack?.operations]);

    const updateDesignOperations = (nextOps: Array<{ opId: string; opName: string; targetSmv: number; order: number }>) => {
        setLocalItem({
            ...localItem,
            techPack: {
                ...(localItem.techPack || {}),
                operations: nextOps,
            },
        });
    };

    const mintManualOpId = (): string => `MANUAL-OP-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const mintManualProdOpId = (): string => `OP-MANUAL-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const ieById = useMemo(() => {
        const map = new Map<string, StandardOperation>();
        for (const o of ieOps || []) map.set(String(o.id || '').trim(), o);
        return map;
    }, [ieOps]);

    function inferModuleFromIeCategory(category: unknown): OperationModuleId {
        const c = String(category || '').trim();
        // Categories are stored in the IE library; we map them to stable modules.
        if (c === '裁剪' || c === '准备') return 'CUT';
        if (c === '缝纫') return 'SEW';
        if (c === '装饰') return 'ACC';
        if (c === '后道') return 'FIN';
        return 'OTHER';
    }

    function normalizeProductionOperations(input: any[]): any[] {
        const src = Array.isArray(input) ? input : [];
        const enriched = src.map((x) => {
            const id = String(x?.id || '').trim();
            const lib = id ? ieById.get(id) : undefined;
            const moduleId = normalizeModuleId((x as any)?.moduleId || (lib ? inferModuleFromIeCategory((lib as any).category) : 'OTHER'));
            return { ...(x || {}), id, moduleId };
        });
        enriched.sort((a, b) => {
            const ao = Number.isFinite(Number(a.orderIndex)) ? Number(a.orderIndex) : 9999;
            const bo = Number.isFinite(Number(b.orderIndex)) ? Number(b.orderIndex) : 9999;
            if (ao !== bo) return ao - bo;
            return String(a.name || '').localeCompare(String(b.name || ''));
        });

        return enriched.map((op, idx) => ({ ...op, orderIndex: idx + 1 }));
    }

    const prodOpsNormalized = useMemo(() => {
        return normalizeProductionOperations(Array.isArray(master.operations) ? master.operations : []);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [master.operations, ieById.size]);

    const setProdOperations = (nextOps: any[]) => {
        const normalized = normalizeProductionOperations(nextOps);
        setLocalItem({ ...localItem, master: { ...master, operations: normalized } });
    };

    const openProdAddModal = (mode: 'IE' | 'MANUAL') => {
        const defaultTargetQty = Math.max(0, Math.floor(Number(master.plannedQty || 0))) || 100;
        setProdAddMode(mode);
        setProdAddQuery('');
        setProdAddSelected([]);
        setProdAddManualBatch('');
        setProdAddDraft((prev) => ({
            opId: '',
            name: '',
            moduleId: prev.moduleId || 'SEW',
            targetQty: defaultTargetQty,
        }));
        setShowProdAddOp(true);
    };

    const cadStyleId = String((localItem?.id || localItem?.master?.id || '')).trim();

    const refreshCad = async () => {
        if (!cadStyleId) return;
        try {
            const list = await cadVaultService.listFiles(cadStyleId);
            setCadFiles(list);
        } catch (e: any) {
            toast.push({ title: 'CAD library unavailable', message: e?.message || String(e), tone: 'warning' });
        }
    };

    useEffect(() => {
        void refreshCad();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cadStyleId]);

    useEffect(() => {
        return () => {
            if (cadPreview?.url) URL.revokeObjectURL(cadPreview.url);
        };
    }, [cadPreview?.url]);

    const uploadCadFiles = async (files: FileList | File[]) => {
        const styleId = cadStyleId;
        if (!styleId) return;
        const list = Array.isArray(files) ? files : Array.from(files || []);
        const real = list.filter((f) => f && f.size > 0);
        if (real.length === 0) return;

        setCadBusy(true);
        try {
            for (const f of real) {
                // eslint-disable-next-line no-await-in-loop
                await cadVaultService.addFile({ styleId, file: f });
            }
            await refreshCad();
            toast.push({ title: 'CAD uploaded', message: `${real.length} file(s) added.`, tone: 'success' });
        } catch (e: any) {
            toast.push({ title: 'CAD upload failed', message: e?.message || String(e), tone: 'error' });
        } finally {
            setCadBusy(false);
        }
    };

    const openCadPreview = async (fileId: string) => {
        try {
            const res = await cadVaultService.getFile(fileId);
            if (!res) return;
            if (cadPreview?.url) URL.revokeObjectURL(cadPreview.url);
            const url = URL.createObjectURL(res.blob);
            setCadPreview({ id: res.meta.id, url, mimeType: res.meta.mimeType, fileName: res.meta.fileName });
        } catch (e: any) {
            toast.push({ title: 'Preview failed', message: e?.message || String(e), tone: 'error' });
        }
    };

    const downloadCadFile = async (fileId: string) => {
        try {
            const res = await cadVaultService.getFile(fileId);
            if (!res) return;
            const url = URL.createObjectURL(res.blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = res.meta.fileName || 'cad-file';
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            toast.push({ title: 'Download started', message: res.meta.fileName, tone: 'info' });
        } catch (e: any) {
            toast.push({ title: 'Download failed', message: e?.message || String(e), tone: 'error' });
        }
    };

    const deleteCadFile = async (fileId: string) => {
        setCadBusy(true);
        try {
            await cadVaultService.deleteFile(fileId);
            await refreshCad();
            toast.push({ title: 'CAD deleted', message: 'File removed.', tone: 'info' });
        } catch (e: any) {
            toast.push({ title: 'Delete failed', message: e?.message || String(e), tone: 'error' });
        } finally {
            setCadBusy(false);
        }
    };

    const handleSave = async () => {
        setSaveBusy(true);
        setSaveError(null);
        setSaveOk(null);
        try {
            if (isProd) {
                const m = localItem.master || {};
                const dueDate = new Date(m.dueDate || new Date());
                const orderDate = new Date(m.orderDate || new Date());
                const scheduleStart = m.scheduleStart ? new Date(m.scheduleStart) : undefined;
                const scheduleEnd = m.scheduleEnd ? new Date(m.scheduleEnd) : undefined;

                const master = new ProductionMaster(
                    String(m.id || localItem.id),
                    String(m.productName || 'Unnamed'),
                    (String(m.orderType || 'MASS') as any),
                    String(m.skuId || 'UNKNOWN'),
                    Number(m.plannedQty || 0),
                    Number(m.completedQty || 0),
                    (String(m.status || 'CREATED') as any),
                    (String(m.priority || 'NORMAL') as any),
                    Number.isFinite(dueDate.getTime()) ? dueDate : new Date(),
                    String(m.styleNo || ''),
                    String(m.customerName || ''),
                    String(m.contractNo || ''),
                    String(m.factory || ''),
                    String(m.location || ''),
                    Number.isFinite(orderDate.getTime()) ? orderDate : new Date(),
                    String(m.legacyRef || ''),
                    Number(m.smv || 0),
                    m.thumbnail,
                    Array.isArray(m.operations) ? m.operations : [],
                    Number.isFinite(scheduleStart?.getTime?.() || NaN) ? scheduleStart : undefined,
                    Number.isFinite(scheduleEnd?.getTime?.() || NaN) ? scheduleEnd : undefined,
                    Array.isArray(m.matrix) ? m.matrix : [],
                    Number(m.plannedDailyCapacity || 0)
                );

                const financeIn = localItem.finance || {};
                const lastAssetUpdate = new Date(financeIn.lastAssetUpdate || new Date());
                const finance = {
                    accumulatedLaborCost: Number(financeIn.accumulatedLaborCost || 0),
                    accumulatedMaterialCost: Number(financeIn.accumulatedMaterialCost || 0),
                    overheadAllocated: Number(financeIn.overheadAllocated || 0),
                    lastAssetUpdate: Number.isFinite(lastAssetUpdate.getTime()) ? lastAssetUpdate : new Date(),
                };

                const methodIn = localItem.method || {};
                const method = new ProcessMethod(
                    String(methodIn.id || 'DEFAULT'),
                    String(methodIn.name || 'Standard'),
                    (String(methodIn.complexity || 'NORMAL') as any)
                );

                const agg = new ProductionAggregate(
                    master,
                    finance,
                    localItem.assignedWorkerId ?? null,
                    localItem.assignedMachineId ?? null,
                    localItem.assignedLineId ?? null,
                    Array.isArray(localItem.bom) ? localItem.bom : [],
                    method,
                    Number(localItem.putawayQty || 0),
                    localItem.outsourcing ?? null
                );
                await productionRepo.save(agg);
            } else {
                await designService.saveFromUi(localItem);
                const fresh = await designService.getByIdForUi(String(localItem?.id || localItem?.master?.id || '').trim());
                if (fresh) {
                    // Keep the detail view in sync with canonical stored data.
                    setLocalItem(JSON.parse(JSON.stringify(fresh)));
                }
            }
            setIsEditing(false);
            setSaveOk('Saved.');
        } catch (e: any) {
            setSaveError(e?.message || 'Save failed.');
        } finally {
            setSaveBusy(false);
        }
    };

    return (
        <div className="animate-in fade-in zoom-in-95 duration-500 space-y-10 pb-32">
            <header className="flex justify-between items-center">
                <div className="flex items-center gap-6">
                    <button onClick={onBack} className="w-14 h-14 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-slate-400 hover:text-slate-900 hover:border-slate-900 transition-all shadow-sm">←</button>
                    <div>
                        <nav className="flex items-center gap-3 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-1">
                            <span>全周期资产</span>
                            <span>/</span>
                            <span>{isProd ? '生产单溯源' : '研发样衣'}</span>
                        </nav>
                        <h1 className="text-3xl font-black text-slate-900 tracking-tighter uppercase leading-none italic">
                            {isEditing ? (
                                <input 
                                    value={isProd ? master.productName : master.name} 
                                    onChange={(e) => setLocalItem({...localItem, master: {...master, [isProd ? 'productName':'name']: e.target.value}})}
                                    className="bg-transparent border-b-2 border-indigo-500 outline-none w-auto"
                                />
                            ) : (isProd ? master.productName : master.name)}
                        </h1>
                        {saveError && <div className="mt-2 text-xs font-mono text-rose-600 break-words">{saveError}</div>}
                        {saveOk && <div className="mt-2 text-xs font-mono text-emerald-600 break-words">{saveOk}</div>}
                    </div>
                </div>
                <div className="flex gap-3">
                    {isEditing ? (
                        <>
                            <Button variant="outline" className="bg-white rounded-2xl h-14 px-8 font-black uppercase text-xs" onClick={() => { setLocalItem(JSON.parse(JSON.stringify(item))); setIsEditing(false); }}>舍弃变更</Button>
                            <Button disabled={saveBusy} className="bg-indigo-600 text-white rounded-2xl h-14 px-10 font-black uppercase text-xs shadow-2xl" onClick={handleSave}>
                                {saveBusy ? 'Saving…' : '💾 固化状态行'}
                            </Button>
                        </>
                    ) : (
                        <>
                            <Button variant="outline" className="bg-white rounded-2xl h-14 px-8 font-black uppercase text-xs" onClick={() => setIsEditing(true)}>🖊️ 进入编辑模式</Button>
                            <Button className="bg-slate-900 text-white rounded-2xl h-14 px-10 font-black uppercase text-xs shadow-2xl">同步实时看板</Button>
                        </>
                    )}
                </div>
            </header>

            <div className="grid grid-cols-12 gap-10">
                <div className="col-span-12 lg:col-span-8 space-y-10">
                    <Card className="p-10 rounded-[3.5rem] bg-white border-none shadow-2xl overflow-hidden relative">
                        <div className="grid grid-cols-12 gap-12">
                            {/* 形象与主要动作 */}
                            <div className="col-span-12 md:col-span-4">
                                <div className="aspect-[3/4] rounded-[2.5rem] overflow-hidden shadow-2xl border-4 border-slate-50 relative group">
                                    <img src={thumbnail} className="w-full h-full object-cover" />
                                    {isEditing && (
                                        <div className="absolute inset-0 bg-indigo-900/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                                            <span className="text-white font-black text-[10px] uppercase tracking-widest">更换主图</span>
                                        </div>
                                    )}
                                </div>
                                <div className="mt-8 space-y-3">
                                    <div className="relative">
                                        <Button 
                                            variant={master.salesOrderId ? 'secondary' : 'outline'}
                                            onClick={() => {
                                                setSoBindQuery('');
                                                setShowSoBindModal(true);
                                            }}
                                            className={`w-full h-12 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                                                master.salesOrderId ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700' : 'bg-white border-2 border-slate-200 text-slate-900 hover:border-slate-900'
                                            }`}
                                        >
                                            {master.salesOrderId ? `🔗 已绑定订单 ${master.salesOrderId}` : '➕ 绑定销售订单'}
                                        </Button>
                                    </div>
                                </div>
                            </div>
                            
                            {/* 动态主档字段 */}
                            <div className="col-span-12 md:col-span-8 space-y-10">
                                <div className="grid grid-cols-2 gap-y-10 gap-x-12">
                                    {[
                                        { label: '款式编号', key: isProd ? 'styleNo' : 'id', val: isProd ? master.styleNo : localItem.id },
                                        { label: '季度标识', key: 'season', val: master.season || 'SS26' },
                                        { label: '跟单部门', key: 'merchandiser', val: master.merchandiser || '成衣一组' },
                                        { label: '客户名称', key: 'customerName', val: master.customerName || '未指定', color: 'text-indigo-600' },
                                        { label: '物料状态', key: 'mtlStatus', val: '100% 齐套', color: 'text-emerald-600', readonly: true },
                                        { label: '预计交期', key: 'dueDate', val: master.dueDate ? new Date(master.dueDate).toLocaleDateString() : 'TBD', type: 'date' },
                                    ].map((f, i) => (
                                        <div key={i}>
                                            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{f.label}</label>
                                            {isEditing && !f.readonly ? (
                                                <input 
                                                    type={f.type === 'date' ? 'date' : 'text'}
                                                    value={f.key === 'id' ? localItem.id : (master[f.key] || '')}
                                                    onChange={(e) => {
                                                        const newVal = e.target.value;
                                                        if (f.key === 'id') setLocalItem({...localItem, id: newVal});
                                                        else setLocalItem({...localItem, master: {...master, [f.key]: newVal}});
                                                    }}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-sm font-black outline-none focus:border-indigo-500"
                                                />
                                            ) : (
                                                <div className={`text-base font-black uppercase ${f.color || 'text-slate-900'}`}>{f.val}</div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                                
                                <div className="p-6 bg-slate-50 rounded-3xl border border-slate-100">
                                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">研发手记与备注 (Context)</label>
                                    {isEditing ? (
                                        <textarea 
                                            value={master.remarks || ''}
                                            onChange={(e) => setLocalItem({...localItem, master: {...master, remarks: e.target.value}})}
                                            className="w-full h-24 bg-white border border-slate-200 rounded-2xl p-4 text-xs font-medium outline-none focus:border-indigo-500"
                                        />
                                    ) : (
                                        <p className="text-xs text-slate-500 font-medium italic">“{master.remarks || '无备注记录，本款由 Titans 自动分析工艺复杂度。'}”</p>
                                    )}
                                </div>
                            </div>
                        </div>
                    </Card>

                    {/* 下单数量矩阵 (已解除硬编码) */}
                    <section>
                        <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.4em] mb-6 px-6">规格矩阵与预排产 (Size Matrix)</h3>
                        <Card className="p-0 overflow-hidden rounded-[3rem] border-none shadow-xl bg-white">
                            <table className="w-full text-left">
                                <thead className="bg-slate-50 border-b border-slate-100 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                    <tr>
                                        <th className="px-10 py-5">款式配色</th>
                                        <th className="px-10 py-5 text-center">S</th>
                                        <th className="px-10 py-5 text-center">M</th>
                                        <th className="px-10 py-5 text-center">L</th>
                                        <th className="px-10 py-5 text-right">合计项</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-50 text-xs font-black text-slate-900">
                                    {(master.matrix && master.matrix.length > 0 ? master.matrix : [{ color: '默认配色', size: 'S', plannedQty: 230 }]).map((row: any, idx: number) => (
                                        <tr key={idx} className="hover:bg-slate-50/50">
                                            <td className="px-10 py-6 text-indigo-600 italic">
                                                {isEditing ? (
                                                    <input value={row.color} onChange={(e) => {
                                                        const nm = [...(master.matrix || [])];
                                                        nm[idx] = { ...row, color: e.target.value };
                                                        setLocalItem({...localItem, master: {...master, matrix: nm}});
                                                    }} className="bg-transparent border-b border-indigo-200 outline-none w-32"/>
                                                ) : row.color}
                                            </td>
                                            <td className="px-10 py-6 text-center">
                                                {isEditing ? <input type="number" value={row.plannedQty} className="w-12 text-center bg-transparent border-b border-slate-200 outline-none"/> : row.plannedQty}
                                            </td>
                                            <td className="px-10 py-6 text-center">---</td>
                                            <td className="px-10 py-6 text-center">---</td>
                                            <td className="px-10 py-6 text-right text-indigo-600">{row.plannedQty}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </Card>
                    </section>

                    {/* 工序实绩监控 */}
                    <section>
                        <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.4em] mb-6 px-6">全流程数字化工序实绩 (Logistics Feed)</h3>
                        {isProd ? (
                            <div className="space-y-4">
                                {isEditing && (
                                    <div className="flex flex-wrap gap-2 px-6">
                                        <Button
                                            variant="outline"
                                            className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                            onClick={() => {
                                                openProdAddModal('IE');
                                            }}
                                        >
                                            Add operation
                                        </Button>
                                    </div>
                                )}

                                <Card className="p-6 rounded-[2.5rem] bg-white border border-slate-100 shadow-sm">
                                    <div className="grid grid-cols-12 gap-4 items-end">
                                        <div className="col-span-12 md:col-span-7">
                                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Search operations</div>
                                            <SearchInput
                                                value={prodOpsQuery}
                                                onChange={(e) => setProdOpsQuery(String((e.target as any).value || ''))}
                                                className="mt-2"
                                                placeholder={UI_TEXT.SEARCH_OPS_PLACEHOLDER}
                                            />
                                        </div>
                                        <div className="col-span-12 md:col-span-5 flex items-center justify-end gap-2">
                                            <div className="text-[10px] font-mono text-slate-500">{prodOpsNormalized.length} ops</div>
                                            {prodOpsQuery.trim() && (
                                                <Button
                                                    variant="ghost"
                                                    className="h-10 px-3 rounded-2xl text-[10px] font-black uppercase"
                                                    onClick={() => setProdOpsQuery('')}
                                                >
                                                    Clear
                                                </Button>
                                            )}
                                        </div>
                                    </div>

                                    {(Array.isArray(master.operations) ? master.operations.length : 0) === 0 ? (
                                        <div className="mt-4 text-[11px] font-mono text-slate-400">No production operations yet.</div>
                                    ) : (
                                        <div className="mt-6 space-y-4">
                                            {rankQuickSearch(
                                                prodOpsNormalized,
                                                prodOpsQuery,
                                                (op) => {
                                                    const meta = op.id ? ieById.get(String(op.id || '').trim()) : undefined;
                                                    const extra = `${(meta as any)?.machineType || ''} ${(meta as any)?.category || ''}`;
                                                    return `${op.id} ${op.name} ${extra}`;
                                                },
                                                { limit: 300 }
                                            ).map(({ item: op }) => {
                                                const meta = op.id ? ieById.get(String(op.id || '').trim()) : undefined;
                                                return (
                                                    <ProcessNode
                                                        key={String(op.id || '') + String(op.orderIndex || '')}
                                                        op={op}
                                                        stepNo={Number(op.orderIndex || 0) || 0}
                                                        moduleId={normalizeModuleId(op.moduleId)}
                                                        meta={
                                                            meta
                                                                ? {
                                                                      category: (meta as any).category,
                                                                      standardSmv: (meta as any).standardSmv,
                                                                      machineType: (meta as any).machineType,
                                                                  }
                                                                : undefined
                                                        }
                                                        isEditing={isEditing}
                                                        onChange={(newOp) => {
                                                            const cur = prodOpsNormalized;
                                                            const idx = cur.findIndex(
                                                                (x: any) =>
                                                                    String(x?.id || '') === String(op?.id || '') &&
                                                                    Number(x?.orderIndex || 0) === Number(op?.orderIndex || 0)
                                                            );
                                                            const next = idx >= 0 ? cur.map((x: any, j: number) => (j === idx ? { ...newOp, id: op.id } : x)) : cur;
                                                            setProdOperations(next);
                                                        }}
                                                        onRemove={
                                                            isEditing
                                                                ? () => {
                                                                      const cur = prodOpsNormalized;
                                                                      const next = cur.filter(
                                                                          (x: any) =>
                                                                              !(
                                                                                  String(x?.id || '') === String(op?.id || '') &&
                                                                                  Number(x?.orderIndex || 0) === Number(op?.orderIndex || 0)
                                                                              )
                                                                      );
                                                                      setProdOperations(next);
                                                                  }
                                                                : undefined
                                                        }
                                                    />
                                                );
                                            })}
                                        </div>
                                    )}
                                </Card>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                {isEditing && (
                                    <div className="flex flex-wrap gap-2 px-6">
                                        <Button
                                            variant="outline"
                                            className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                            onClick={() => {
                                                setDesignAddMode('IE');
                                                setDesignAddQuery('');
                                                setDesignAddSelected([]);
                                                setDesignAddManualBatch('');
                                                setShowDesignAddOp(true);
                                            }}
                                        >
                                            Add operations
                                        </Button>
                                    </div>
                                )}

                                <Card className="p-6 rounded-[2.5rem] bg-white border border-slate-100 shadow-sm">
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Routing (TechPack.operations)</div>
                                    {designOperations.length === 0 ? (
                                        <div className="mt-3 text-[11px] font-mono text-slate-400">No operations yet.</div>
                                    ) : (
                                        <div className="mt-4 space-y-3">
                                            {designOperations
                                                .slice()
                                                .sort((a: any, b: any) => Number(a.order || 0) - Number(b.order || 0))
                                                .map((op: any, idx: number) => (
                                                    <div key={`${op.opId || idx}`} className="flex items-center gap-3">
                                                        <div className="w-10 h-10 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center text-[10px] font-black text-slate-700">
                                                            {Number(op.order || idx + 1)}
                                                        </div>
                                                        <div className="flex-1 min-w-0">
                                                            {isEditing ? (
                                                                <input
                                                                    value={String(op.opName || '')}
                                                                    onChange={(e) => {
                                                                        const next = [...designOperations];
                                                                        next[idx] = { ...next[idx], opName: String(e.target.value || '') };
                                                                        updateDesignOperations(next);
                                                                    }}
                                                                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-black text-slate-900 outline-none focus:border-indigo-500"
                                                                />
                                                            ) : (
                                                                <div className="text-[12px] font-black text-slate-900 truncate">{String(op.opName || '')}</div>
                                                            )}
                                                            <div className="mt-1 text-[10px] font-mono text-slate-500 truncate">
                                                                {String(op.opId || '')} • SMV {Number(op.targetSmv || 0).toFixed(2)}
                                                            </div>
                                                        </div>
                                                        {isEditing && (
                                                            <>
                                                                <input
                                                                    type="number"
                                                                    value={Number(op.targetSmv || 0)}
                                                                    onChange={(e) => {
                                                                        const next = [...designOperations];
                                                                        next[idx] = { ...next[idx], targetSmv: Number(e.target.value || 0) };
                                                                        updateDesignOperations(next);
                                                                    }}
                                                                    className="w-24 h-10 rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-black text-slate-900 outline-none focus:border-indigo-500"
                                                                />
                                                                <Button
                                                                    variant="ghost"
                                                                    className="h-10 px-3 rounded-2xl text-[10px] font-black uppercase"
                                                                    onClick={() => {
                                                                        const next = designOperations.filter((_: any, j: number) => j !== idx);
                                                                        updateDesignOperations(next);
                                                                    }}
                                                                >
                                                                    Remove
                                                                </Button>
                                                            </>
                                                        )}
                                                    </div>
                                                ))}
                                        </div>
                                    )}
                                </Card>
                            </div>
                        )}
                    </section>
                </div>

                {/* 侧边栏 */}
                <div className="col-span-12 lg:col-span-4 space-y-8">
                    <Card className="p-8 bg-white border-slate-100 rounded-[3rem] shadow-xl">
                        <div className="flex items-center justify-between gap-4 mb-6">
                            <div>
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">CAD Library</div>
                                <div className="mt-1 text-[11px] font-mono text-slate-500">Store pattern files per style.</div>
                            </div>
                            <label className={`h-10 px-4 rounded-2xl text-[10px] font-black uppercase inline-flex items-center justify-center border transition-colors ${
                                cadBusy ? 'bg-slate-100 border-slate-200 text-slate-400' : 'bg-white border-slate-200 text-slate-900 hover:border-slate-900 cursor-pointer'
                            }`}>
                                Upload
                                <input
                                    type="file"
                                    multiple
                                    onChange={(e) => {
                                        const files = e.target.files;
                                        if (files && files.length > 0) void uploadCadFiles(files);
                                        e.currentTarget.value = '';
                                    }}
                                    className="hidden"
                                    accept=".dxf,.dwg,.pdf,.png,.jpg,.jpeg,.svg,.zip"
                                    disabled={cadBusy}
                                />
                            </label>
                        </div>

                        <div
                            className={`p-5 rounded-2xl border-2 border-dashed ${
                                cadBusy ? 'border-slate-200 bg-slate-50' : 'border-slate-200 bg-white hover:border-slate-900'
                            } transition-colors`}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                                e.preventDefault();
                                const files = Array.from(e.dataTransfer.files || []);
                                if (files.length > 0) void uploadCadFiles(files);
                            }}
                        >
                            <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Drag & drop files here</div>
                            <div className="mt-2 text-[11px] font-mono text-slate-400">
                                Supported: DXF/DWG/PDF/PNG/JPG/SVG/ZIP
                            </div>
                        </div>

                        <div className="mt-6 space-y-3">
                            {cadFiles.length === 0 ? (
                                <div className="text-[11px] font-mono text-slate-400">No CAD files yet.</div>
                            ) : (
                                cadFiles.map((f) => (
                                    <div key={f.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                        <div className="flex items-start justify-between gap-4">
                                            <div className="min-w-0">
                                                <div className="text-[11px] font-black text-slate-900 truncate">{f.fileName}</div>
                                                <div className="mt-1 text-[10px] font-mono text-slate-500 truncate">
                                                    {f.mimeType || 'unknown'} • {(Number(f.size || 0) / 1024).toFixed(1)} KB • {String(f.uploadedAtIso || '').slice(0, 10)}
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <Button variant="outline" className="h-9 px-3 rounded-xl text-[9px] font-black uppercase bg-white" onClick={() => void openCadPreview(f.id)}>
                                                    Preview
                                                </Button>
                                                <Button variant="outline" className="h-9 px-3 rounded-xl text-[9px] font-black uppercase bg-white" onClick={() => void downloadCadFile(f.id)}>
                                                    Download
                                                </Button>
                                                <Button variant="ghost" className="h-9 px-3 rounded-xl text-[9px] font-black uppercase" disabled={cadBusy} onClick={() => void deleteCadFile(f.id)}>
                                                    Delete
                                                </Button>
                                            </div>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </Card>

                    <Card className="p-10 bg-slate-900 text-white rounded-[3.5rem] shadow-3xl relative overflow-hidden">
                        <div className="absolute right-0 top-0 p-8 opacity-10 text-7xl">💰</div>
                        <h4 className="text-[11px] font-black text-indigo-400 uppercase mb-10 tracking-[0.3em] italic">成本仿真 (Simulation)</h4>
                        <div className="space-y-10 relative z-10">
                            <div className="flex justify-between items-end border-b border-white/5 pb-6">
                                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">单件工价基准</span>
                                <span className="text-4xl font-black italic tracking-tighter text-indigo-400">¥{(master.plannedQty ? 2.5 : 5.5).toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between items-end border-b border-white/5 pb-6">
                                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">预计总物耗</span>
                                <span className="text-2xl font-black">¥{(master.plannedQty || 100) * 12.8}</span>
                            </div>
                            <AIInsightBadge text="Titans 预测：通过对 Business 表的语义对比，该款式的‘复杂领口’可能造成生产环节 15% 的瓶颈，建议增加 1 个‘平缝专机’冗余工位。" />
                        </div>
                    </Card>

                    <Card className="p-10 bg-white border-slate-100 rounded-[3rem] shadow-xl">
                        <div className="flex items-center gap-4 mb-8">
                            <div className="w-3 h-3 rounded-full bg-emerald-500"></div>
                            <h4 className="text-xs font-black text-slate-900 uppercase tracking-widest">架构映射声明 (DDD)</h4>
                        </div>
                        <p className="text-xs text-slate-500 leading-loose font-medium italic border-l-4 border-slate-100 pl-6">
                            “该界面的编辑动作将直接同步至 4-Table 结构的 Business 表。通过 CausalEngine 注册的因果轴，任何订单绑定都将自动更新销售履约域的 ATP 似然值。”
                        </p>
                    </Card>
                </div>
            </div>

            {showSoBindModal && (
                <div className="fixed inset-0 z-[260] bg-slate-950/50 backdrop-blur-sm">
                    <button
                        type="button"
                        className="absolute inset-0 w-full h-full cursor-default"
                        onClick={() => setShowSoBindModal(false)}
                        aria-label="Close"
                    />
                    <div className="fixed left-0 right-0 bottom-0 bg-white rounded-t-[2.5rem] border-t border-slate-100 shadow-3xl p-6 md:p-8">
                        <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Bind sales order</div>
                                <div className="mt-1 text-lg font-black text-slate-900 truncate">Select an order to bind</div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowSoBindModal(false)}
                                className="w-11 h-11 rounded-2xl bg-white border border-slate-200 text-slate-400 hover:text-slate-900 hover:border-slate-900 transition-colors font-black shrink-0"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="mt-5">
                            <SearchInput
                                value={soBindQuery}
                                onChange={(e) => setSoBindQuery(String((e.target as any).value || ''))}
                                placeholder={UI_TEXT.SEARCH_ORDERS_PLACEHOLDER}
                            />
                        </div>

                        <div className="mt-5 max-h-[50vh] overflow-y-auto custom-scrollbar space-y-2">
                            {rankQuickSearch(
                                soPool,
                                soBindQuery,
                                (so) => `${so.id} ${so.customer?.name || ''} ${so.platform || ''} ${so.platformId || ''} ${so.createdTime || ''}`,
                                { limit: 80 }
                            ).map(({ item: so }) => (
                                <button
                                    key={so.id}
                                    type="button"
                                    className="w-full text-left p-4 rounded-2xl border border-slate-100 hover:border-slate-300 hover:bg-slate-50 transition-colors"
                                    onClick={() => {
                                        bindOrder(so);
                                        toast.push({ title: 'Sales order bound', message: so.id, tone: 'success' });
                                    }}
                                >
                                    <div className="flex items-start justify-between gap-4">
                                        <div className="min-w-0">
                                            <div className="text-[12px] font-black text-slate-900 truncate">{so.id}</div>
                                            <div className="mt-1 text-[10px] font-mono text-slate-500 truncate">
                                                {so.customer?.name || ''} • {so.platform || ''} • {so.platformId || ''}
                                            </div>
                                        </div>
                                        <div className="text-[10px] font-mono text-slate-400 shrink-0">{String(so.createdTime || '').slice(0, 24)}</div>
                                    </div>
                                </button>
                            ))}
                            {soPool.length === 0 && (
                                <div className="p-4 rounded-2xl border border-dashed border-slate-200 text-[11px] font-mono text-slate-400">
                                    No sales orders found.
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {showDesignAddOp && (
                <div className="fixed inset-0 z-[260] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4">
                    <div className="bg-white rounded-[2.5rem] w-full max-w-3xl shadow-3xl overflow-hidden border border-slate-100">
                        <header className="px-8 py-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
                            <div>
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Add routing operations</div>
                                <div className="mt-1 text-sm font-black text-slate-900">Bulk add from IE library or paste a list.</div>
                            </div>
                            <button
                                onClick={() => setShowDesignAddOp(false)}
                                className="w-12 h-12 rounded-2xl bg-white border border-slate-200 text-slate-400 hover:text-slate-900 hover:border-slate-900 transition-colors font-black"
                            >
                                ✕
                            </button>
                        </header>

                        <div className="p-8 space-y-6">
                            <div className="flex gap-2 p-1.5 bg-slate-100 rounded-2xl shadow-inner w-fit">
                                <button
                                    type="button"
                                    className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${
                                        designAddMode === 'IE' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                    onClick={() => setDesignAddMode('IE')}
                                >
                                    IE library
                                </button>
                                <button
                                    type="button"
                                    className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${
                                        designAddMode === 'MANUAL' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                    onClick={() => setDesignAddMode('MANUAL')}
                                >
                                    Manual batch
                                </button>
                            </div>

                            {designAddMode === 'IE' ? (
                                <div className="space-y-4">
                                    <div>
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Search IE operations</div>
                                        <SearchInput
                                            value={designAddQuery}
                                            onChange={(e) => setDesignAddQuery(String((e.target as any).value || ''))}
                                            className="mt-2"
                                            placeholder={UI_TEXT.SEARCH_IE_PLACEHOLDER}
                                        />
                                    </div>

                                    <div className="flex items-center justify-between">
                                        <div className="text-[10px] font-mono text-slate-500">{designAddSelected.length} selected</div>
                                        <div className="flex items-center gap-2">
                                            <Button
                                                variant="ghost"
                                                className="h-10 px-3 rounded-2xl text-[10px] font-black uppercase"
                                                onClick={() => setDesignAddSelected([])}
                                                disabled={designAddSelected.length === 0}
                                            >
                                                Clear
                                            </Button>
                                        </div>
                                    </div>

                                    <div className="max-h-[45vh] overflow-y-auto custom-scrollbar space-y-2">
                                        {rankQuickSearch(
                                            ieOps,
                                            designAddQuery,
                                            (o) => `${o.id} ${o.name} ${(o as any).category || ''} ${(o as any).machineType || ''} ${o.standardSmv}`,
                                            { limit: 120 }
                                        ).map(({ item: o }) => {
                                            const checked = designAddSelected.includes(String(o.id || '').trim());
                                            return (
                                                <button
                                                    key={o.id}
                                                    type="button"
                                                    className={`w-full text-left p-4 rounded-2xl border transition-colors ${
                                                        checked ? 'border-indigo-300 bg-indigo-50' : 'border-slate-100 hover:border-slate-300 hover:bg-slate-50'
                                                    }`}
                                                    onClick={() => {
                                                        const id = String(o.id || '').trim();
                                                        setDesignAddSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
                                                    }}
                                                >
                                                    <div className="flex items-start justify-between gap-4">
                                                        <div className="min-w-0">
                                                            <div className="text-[12px] font-black text-slate-900 truncate">
                                                                {o.id} • {o.name}
                                                            </div>
                                                            <div className="mt-1 text-[10px] font-mono text-slate-500 truncate">
                                                                {(o as any).category || ''} • SMV {Number(o.standardSmv || 0).toFixed(2)}
                                                            </div>
                                                        </div>
                                                        <div className="shrink-0 w-5 h-5 rounded-md border flex items-center justify-center">
                                                            {checked ? <div className="w-3 h-3 bg-indigo-600 rounded-sm" /> : null}
                                                        </div>
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                        Paste operation names (one per line)
                                    </div>
                                    <textarea
                                        value={designAddManualBatch}
                                        onChange={(e) => setDesignAddManualBatch(String(e.target.value || ''))}
                                        className="w-full min-h-[220px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                                    />
                                    <div className="text-[10px] font-mono text-slate-400">Empty lines are ignored.</div>
                                </div>
                            )}

                            <div className="flex justify-end gap-2">
                                <Button
                                    variant="outline"
                                    className="h-11 px-5 rounded-2xl text-[10px] font-black uppercase bg-white"
                                    onClick={() => setShowDesignAddOp(false)}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    className="h-11 px-6 rounded-2xl text-[10px] font-black uppercase"
                                    onClick={() => {
                                        const currentMaxOrder = designOperations.reduce((m: number, x: any) => Math.max(m, Number(x.order || 0)), 0);
                                        if (designAddMode === 'IE') {
                                            if (designAddSelected.length === 0) {
                                                toast.push({ title: 'Select at least one operation', tone: 'warning' });
                                                return;
                                            }
                                            const next = [...designOperations];
                                            let seq = currentMaxOrder + 1;
                                            for (const opId of designAddSelected) {
                                                const lib = ieById.get(String(opId || '').trim());
                                                if (!lib) continue;
                                                next.push({ opId: lib.id, opName: lib.name, targetSmv: lib.standardSmv, order: seq });
                                                seq++;
                                            }
                                            updateDesignOperations(next);
                                            setShowDesignAddOp(false);
                                            toast.push({ title: 'Operations added', message: `${designAddSelected.length} item(s)`, tone: 'success' });
                                            return;
                                        }
                                        const lines = String(designAddManualBatch || '')
                                            .split(/\r?\n/g)
                                            .map((x) => x.trim())
                                            .filter(Boolean);
                                        if (lines.length === 0) {
                                            toast.push({ title: 'Paste at least one operation name', tone: 'warning' });
                                            return;
                                        }
                                        const next = [...designOperations];
                                        let seq = currentMaxOrder + 1;
                                        for (const name of lines) {
                                            next.push({ opId: mintManualOpId(), opName: name, targetSmv: 0.5, order: seq });
                                            seq++;
                                        }
                                        updateDesignOperations(next);
                                        setShowDesignAddOp(false);
                                        toast.push({ title: 'Operations added', message: `${lines.length} item(s)`, tone: 'success' });
                                    }}
                                >
                                    Add
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {showProdAddOp && (
                <div className="fixed inset-0 z-[260] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4">
                    <div className="bg-white rounded-[2.5rem] w-full max-w-2xl shadow-3xl overflow-hidden border border-slate-100">
                        <header className="px-8 py-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
                            <div>
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Add production operation</div>
                                <div className="mt-1 text-sm font-black text-slate-900">Choose from IE library or add manually.</div>
                            </div>
                            <button
                                onClick={() => setShowProdAddOp(false)}
                                className="w-12 h-12 rounded-2xl bg-white border border-slate-200 text-slate-400 hover:text-slate-900 hover:border-slate-900 transition-colors font-black"
                            >
                                ✕
                            </button>
                        </header>

                        <div className="p-8 space-y-6">
                            <div className="flex gap-2 p-1.5 bg-slate-100 rounded-2xl shadow-inner w-fit">
                                <button
                                    type="button"
                                    className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${
                                        prodAddMode === 'IE' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                    onClick={() => setProdAddMode('IE')}
                                >
                                    IE library
                                </button>
                                <button
                                    type="button"
                                    className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${
                                        prodAddMode === 'MANUAL' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                    onClick={() => setProdAddMode('MANUAL')}
                                >
                                    Manual
                                </button>
                            </div>

                            <div className="space-y-4">
                                <div>
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Target qty</div>
                                    <input
                                        type="number"
                                        value={prodAddDraft.targetQty}
                                        onChange={(e) => setProdAddDraft((d) => ({ ...d, targetQty: Math.max(0, Math.floor(Number(e.target.value || 0))) }))}
                                        className="w-full h-12 rounded-2xl border border-slate-200 bg-white px-4 text-[12px] font-black text-slate-900 outline-none focus:border-indigo-500"
                                    />
                                </div>

                                {prodAddMode === 'IE' ? (
                                    <div className="space-y-4">
                                        <div>
                                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Search IE operations</div>
                                            <SearchInput
                                                value={prodAddQuery}
                                                onChange={(e) => setProdAddQuery(String((e.target as any).value || ''))}
                                                className="mt-2"
                                                placeholder={UI_TEXT.SEARCH_IE_PLACEHOLDER}
                                            />
                                        </div>

                                        <div className="flex items-center justify-between">
                                            <div className="text-[10px] font-mono text-slate-500">{prodAddSelected.length} selected</div>
                                            <Button
                                                variant="ghost"
                                                className="h-10 px-3 rounded-2xl text-[10px] font-black uppercase"
                                                onClick={() => setProdAddSelected([])}
                                                disabled={prodAddSelected.length === 0}
                                            >
                                                Clear
                                            </Button>
                                        </div>

                                        <div className="max-h-[40vh] overflow-y-auto custom-scrollbar space-y-2">
                                            {rankQuickSearch(
                                                ieOps,
                                                prodAddQuery,
                                                (o) => `${o.id} ${o.name} ${(o as any).category || ''} ${(o as any).machineType || ''} ${o.standardSmv}`,
                                                { limit: 120 }
                                            ).map(({ item: o }) => {
                                                const id = String(o.id || '').trim();
                                                const checked = prodAddSelected.includes(id);
                                                return (
                                                    <button
                                                        key={o.id}
                                                        type="button"
                                                        className={`w-full text-left p-4 rounded-2xl border transition-colors ${
                                                            checked ? 'border-indigo-300 bg-indigo-50' : 'border-slate-100 hover:border-slate-300 hover:bg-slate-50'
                                                        }`}
                                                        onClick={() => {
                                                            setProdAddSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
                                                        }}
                                                    >
                                                        <div className="flex items-start justify-between gap-4">
                                                            <div className="min-w-0">
                                                                <div className="text-[12px] font-black text-slate-900 truncate">
                                                                    {o.id} • {o.name}
                                                                </div>
                                                                <div className="mt-1 text-[10px] font-mono text-slate-500 truncate">
                                                                    {(o as any).category || ''} • SMV {Number(o.standardSmv || 0).toFixed(2)}
                                                                </div>
                                                            </div>
                                                            <div className="shrink-0 w-5 h-5 rounded-md border flex items-center justify-center">
                                                                {checked ? <div className="w-3 h-3 bg-indigo-600 rounded-sm" /> : null}
                                                            </div>
                                                        </div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                            Paste operation names (one per line)
                                        </div>
                                        <textarea
                                            value={prodAddManualBatch}
                                            onChange={(e) => setProdAddManualBatch(String(e.target.value || ''))}
                                            className="w-full min-h-[200px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                                        />
                                        <div className="text-[10px] font-mono text-slate-400">Empty lines are ignored.</div>
                                    </div>
                                )}
                            </div>

                            <div className="flex justify-end gap-2">
                                <Button
                                    variant="outline"
                                    className="h-11 px-5 rounded-2xl text-[10px] font-black uppercase bg-white"
                                    onClick={() => setShowProdAddOp(false)}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    className="h-11 px-6 rounded-2xl text-[10px] font-black uppercase"
                                    onClick={() => {
                                        const targetQty = Math.max(0, Math.floor(Number(prodAddDraft.targetQty || 0)));
                                        if (prodAddMode === 'IE') {
                                            if (prodAddSelected.length === 0) {
                                                toast.push({ title: 'Select at least one operation', tone: 'warning' });
                                                return;
                                            }
                                            const next = [...prodOpsNormalized];
                                            for (const opId of prodAddSelected) {
                                                const lib = ieById.get(String(opId || '').trim());
                                                if (!lib) continue;
                                                const moduleId = inferModuleFromIeCategory((lib as any).category);
                                                next.push({ id: lib.id, name: lib.name, targetQty, completedQty: 0, orderIndex: 9999, moduleId });
                                            }
                                            setProdOperations(next);
                                            setShowProdAddOp(false);
                                            toast.push({ title: 'Operations added', message: `${prodAddSelected.length} item(s)`, tone: 'success' });
                                            return;
                                        }
                                        const lines = String(prodAddManualBatch || '')
                                            .split(/\r?\n/g)
                                            .map((x) => x.trim())
                                            .filter(Boolean);
                                        if (lines.length === 0) {
                                            toast.push({ title: 'Paste at least one operation name', tone: 'warning' });
                                            return;
                                        }
                                        const next = [...prodOpsNormalized];
                                        for (const name of lines) {
                                            next.push({ id: mintManualProdOpId(), name, targetQty, completedQty: 0, orderIndex: 9999, moduleId: 'OTHER' });
                                        }
                                        setProdOperations(next);
                                        setShowProdAddOp(false);
                                        toast.push({ title: 'Operations added', message: `${lines.length} item(s)`, tone: 'success' });
                                    }}
                                >
                                    Add
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {cadPreview && (
                <div className="fixed inset-0 z-[260] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4">
                    <div className="bg-white rounded-[2.5rem] w-full max-w-5xl shadow-3xl overflow-hidden border border-slate-100">
                        <header className="px-8 py-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
                            <div className="min-w-0">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">CAD Preview</div>
                                <div className="mt-1 text-sm font-black text-slate-900 truncate">{cadPreview.fileName}</div>
                            </div>
                            <button
                                onClick={() => {
                                    if (cadPreview.url) URL.revokeObjectURL(cadPreview.url);
                                    setCadPreview(null);
                                }}
                                className="w-12 h-12 rounded-2xl bg-white border border-slate-200 text-slate-400 hover:text-slate-900 hover:border-slate-900 transition-colors font-black"
                            >
                                ✕
                            </button>
                        </header>
                        <div className="p-6 bg-white">
                            {cadPreview.mimeType.includes('pdf') ? (
                                <iframe title="cad-pdf" src={cadPreview.url} className="w-full h-[70vh] rounded-2xl border border-slate-100" />
                            ) : cadPreview.mimeType.startsWith('image/') || cadPreview.mimeType.includes('svg') ? (
                                <img src={cadPreview.url} className="w-full max-h-[70vh] object-contain rounded-2xl border border-slate-100 bg-slate-50" />
                            ) : (
                                <div className="p-8 rounded-2xl border border-slate-200 bg-slate-50">
                                    <div className="text-[11px] font-mono text-slate-700">
                                        Preview is not supported for this file type. Use Download to open it in a CAD tool.
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

// --- 🎯 统一款式生命周期卡片 ---
const UnifiedLifecycleCard: React.FC<{ item: any; type: 'DESIGN' | 'PRODUCTION'; onSelect: (it: any, ty: 'DESIGN' | 'PRODUCTION') => void }> = ({ item, type, onSelect }) => {
    const getStatusLabel = () => {
        if (type === 'PRODUCTION') return { label: '大货生产', color: 'bg-indigo-600', icon: '🏭' };
        const masterStatus = item.master?.status;
        if (masterStatus === 'DONE' || masterStatus === 'COMPLETED') return { label: '成品资产', color: 'bg-emerald-600', icon: '💎' };
        return { label: '样衣研发', color: 'bg-amber-500', icon: '🧵' };
    };

    const status = getStatusLabel();
    const name = type === 'DESIGN' ? item.master.name : item.master.productName;
    const thumbnail = type === 'PRODUCTION' ? item.master.thumbnail : 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&q=80&w=400';
    const progress = type === 'PRODUCTION' ? (item.master.completedQty / item.master.plannedQty * 100) : 100;

    return (
        <Card className="p-0 border-none shadow-xl rounded-[3rem] bg-white group hover:shadow-3xl transition-all relative overflow-hidden flex flex-col h-[480px]">
            <div className={`absolute top-6 right-0 px-6 py-2 rounded-l-full ${status.color} text-white text-[10px] font-black uppercase tracking-[0.2em] shadow-lg z-20 flex items-center gap-2`}>
                <span>{status.icon}</span>
                <span>{status.label}</span>
            </div>
            <div className="h-48 relative overflow-hidden bg-slate-100">
                <img src={thumbnail} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-1000" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent opacity-60"></div>
                <div className="absolute bottom-6 left-8">
                    <div className="text-[10px] font-mono font-bold text-white/70 uppercase mb-1 tracking-widest">{item.id}</div>
                    <h3 className="text-xl font-black text-white leading-none uppercase tracking-tighter truncate w-64">{name}</h3>
                </div>
            </div>
            <div className="flex-1 p-8 flex flex-col justify-between">
                <div>
                    <div className="flex justify-between items-end mb-6">
                        <div><div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">复杂等级</div><div className="text-lg font-black text-slate-900 italic">Level {type === 'DESIGN' ? item.master.complexityScore : 'High'}</div></div>
                        <div className="text-right"><div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">SMV 实绩</div><div className="text-lg font-black text-indigo-600 italic">{type === 'DESIGN' ? item.techPack.totalSmv : (item.master.plannedQty * 0.12).toFixed(1)}m</div></div>
                    </div>
                    <div className="space-y-4">
                        <div className="flex justify-between text-[9px] font-black uppercase tracking-widest text-slate-400"><span>业务进展</span><span className={type === 'PRODUCTION' ? 'text-indigo-600' : 'text-emerald-600'}>{progress.toFixed(0)}%</span></div>
                        <div className="h-2 bg-slate-50 rounded-full overflow-hidden border border-slate-100"><div className={`h-full transition-all duration-1000 ${type === 'PRODUCTION' ? 'bg-indigo-600 shadow-[0_0_10px_rgba(79,70,229,0.5)]' : 'bg-emerald-500'}`} style={{ width: `${progress}%` }}></div></div>
                    </div>
                </div>
                <div className="pt-6 border-t border-slate-50 flex justify-between items-center">
                    <div className="flex -space-x-2">{[1,2,3].map(i => <div key={i} className="w-8 h-8 rounded-full bg-slate-100 border-2 border-white flex items-center justify-center text-[10px] font-black text-slate-400">M</div>)}</div>
                    <Button variant="outline" className="rounded-2xl h-10 px-6 text-[9px] font-black uppercase bg-white border-slate-200" onClick={() => onSelect(item, type)}>查看详情 →</Button>
                </div>
            </div>
        </Card>
    );
};

// --- 🧠 研发大脑主视图 ---
const DesignBrain: React.FC<{ onNavigate: (m: string) => void }> = ({ onNavigate }) => {
    const [view, setView] = useState<'BOARD' | 'GANTT' | 'IE' | 'BOM'>('BOARD');
    const [selectedItem, setSelectedItem] = useState<{item: any, type: 'DESIGN' | 'PRODUCTION'} | null>(null);
    const [matrix, setMatrix] = useState<DesignAggregate[]>([]);
    const [prodOrders, setProdOrders] = useState<ProductionAggregate[]>([]);
    const [atoms, setAtoms] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    const reload = async () => {
        setLoading(true);
        try {
            const [m, a, p] = await Promise.all([designService.getMatrix(), designService.getIEAtoms(), productionRepo.findAll()]);
            setMatrix(m);
            setAtoms(a);
            setProdOrders(p);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { reload(); }, []);

    useEffect(() => {
        if (loading) return;
        if (selectedItem) return;
        const ctx = getFocusContext() as any;
        const designId = String(ctx.focusDesignId || '').trim();
        if (!designId) return;
        const hit = matrix.find((m: any) => String(m.id || '').trim() === designId) || null;
        if (hit) {
            setSelectedItem({ item: hit, type: 'DESIGN' });
        }
        clearFocusContext(['focusDesignId']);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loading, matrix.length]);

    const allStyles = useMemo(() => {
        const list: any[] = [];
        matrix.forEach(m => list.push({ ...m, uiType: 'DESIGN' }));
        prodOrders.forEach(p => list.push({ ...p, uiType: 'PRODUCTION' }));
        return list;
    }, [matrix, prodOrders]);

    if (selectedItem) {
        return <UnifiedStyleDetail item={selectedItem.item} type={selectedItem.type} onBack={async () => { setSelectedItem(null); await reload(); }} />;
    }

    return (
        <div className="space-y-10 animate-in fade-in pb-32">
            <header className="bg-slate-900 p-12 rounded-[4rem] text-white flex justify-between items-end relative overflow-hidden shadow-3xl border border-white/5">
                <div className="absolute right-0 top-0 p-12 opacity-5 text-[220px] font-black italic select-none pointer-events-none">BRAIN</div>
                <div className="relative z-10 flex-1">
                    <div className="flex items-center gap-4 mb-4">
                        <h1 className="text-5xl font-black tracking-tighter uppercase leading-none italic">研产协同中心</h1>
                        <Badge status="Unified Operations" size="sm" />
                    </div>
                    <div className="flex flex-wrap gap-3 mt-12 bg-white/5 p-2 rounded-[2.5rem] w-fit border border-white/10 backdrop-blur-3xl">
                        {[
                            { id: 'BOARD', label: '款式全周期看板', icon: '🧥' },
                            { id: 'GANTT', label: '排产执行甘特', icon: '📊' },
                            { id: 'IE', label: '标准工序原子库', icon: '🧪' },
                            { id: 'BOM', label: 'BOM / Recipe', icon: '🧾' }
                        ].map(tab => (
                            <button key={tab.id} onClick={() => setView(tab.id as any)} className={`px-8 py-3.5 rounded-[1.5rem] text-[10px] font-black uppercase tracking-[0.2em] transition-all flex items-center gap-3 ${view === tab.id ? 'bg-indigo-600 text-white shadow-2xl' : 'text-slate-400 hover:text-white'}`}><span className="text-lg">{tab.icon}</span>{tab.label}</button>
                        ))}
                    </div>
                </div>
            </header>

            <main>
                {loading ? (
                    <div className="p-40 text-center flex flex-col items-center gap-6"><div className="w-16 h-16 border-t-4 border-indigo-600 rounded-full animate-spin"></div><p className="text-slate-300 font-black text-xs uppercase tracking-[0.5em] animate-pulse">正在穿透全域 4-Table 结构...</p></div>
                ) : (
                    <>
                        {view === 'BOARD' && (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-10 animate-in slide-in-from-bottom-4 duration-700">
                                {allStyles.map((item, i) => (
                                    <UnifiedLifecycleCard key={i} item={item} type={item.uiType} onSelect={(it, ty) => setSelectedItem({item: it, type: ty})} />
                                ))}
                            </div>
                        )}
                        {view === 'GANTT' && (
                            <div className="p-40 text-center opacity-30 font-black uppercase text-xl">排产甘特视图组件按原样载入中...</div>
                        )}
                        {view === 'IE' && (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 animate-in slide-in-from-bottom-4">
                                {atoms.map(a => (
                                    <Card key={a.id} className="p-8 rounded-[2.5rem] bg-white border-2 border-slate-50 hover:border-indigo-500 transition-all"><div className="text-[10px] font-black text-indigo-500 uppercase tracking-widest mb-4">{a.id}</div><h4 className="font-black text-slate-900 text-lg mb-8 leading-tight h-12 overflow-hidden uppercase">{a.name}</h4><div className="flex justify-between items-end border-t border-slate-50 pt-6"><div><div className="text-[9px] text-slate-400 uppercase font-black">标工 (SMV)</div><div className="text-3xl font-black text-slate-900 italic">{a.standardSmv}</div></div><span className="text-[10px] font-black px-4 py-2 bg-slate-100 text-slate-500 rounded-xl">调整决策</span></div></Card>
                                ))}
                            </div>
                        )}
                        {view === 'BOM' && (
                            <div className="animate-in slide-in-from-bottom-4">
                                <RecipeRegistryPanel />
                            </div>
                        )}
                    </>
                )}
            </main>
            <AIInsightBadge text="Titans 研产协同提示：检测到当前看板中 12% 的“样衣”款式已符合“大货转产”标准。系统已自动生成其对应的 BOM 锁定建议，并预测排产入库后的资产周转率将提升 4.5%。" />
        </div>
    );
};

export const designPlugin: PluginDefinition = {
    id: 'design',
    name: '研发大脑 (R&D)',
    version: '22.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" /></svg>,
    component: DesignBrain
};
