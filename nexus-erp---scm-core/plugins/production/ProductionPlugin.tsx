
import React, { useEffect, useState, useMemo } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button, AIInsightBadge, SearchInput } from '../../ui/components/SharedUI';
import { productionService } from '../../application/ProductionService';
import { iamService } from '../../application/IamService';
import { apsService, ApsRunResult } from '../../application/ApsService';
import { governanceNoteService } from '../../application/GovernanceNoteService';
import { UserAggregate } from '../../domains/iam/domain';
import { ProductionAggregate, WorkStationMachine, ProductionLine } from '../../domains/production/domain';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';
import { inventoryService } from '../../application/InventoryService';
import { supplierRepo } from '../../infrastructure/SupplierRepo';
import { causalEngine } from '../../core/CausalEngine';
import { OrderProcurementStatusPanel } from '../../ui/components/OrderProcurementStatusPanel';
import { salesService } from '../../application/SalesService';
import { UiActionBanner } from '../../ui/interaction/UiActionBanner';
import { useUiActionRunner } from '../../ui/interaction/useUiActionRunner';
import { clearFocusContext, getFocusContext, setFocusContext } from '../../ui/interaction/FocusContext';
import { buildMesProjection } from '../../application/projections/mesProjection';
import { InventoryAggregate } from '../../domains/inventory/domain';
import { useToast } from '../../ui/interaction/toast/ToastContext';
import { rankQuickSearch } from '../../ui/search/quickSearch';
import { useModal } from '../../ui/modal/ModalContext';

const WorkCenterManager: React.FC<{ onBack: () => void; onAssignToMo?: (workCenterId: string) => void }> = ({ onBack, onAssignToMo }) => {
    const uiAction = useUiActionRunner();
    const { openFormModal } = useModal();
    const [rows, setRows] = useState<Array<any>>([]);
    const [lines, setLines] = useState<ProductionLine[]>([]);
    const [machines, setMachines] = useState<WorkStationMachine[]>([]);

    const refresh = React.useCallback(async () => {
        const [wcs, ls, ms] = await Promise.all([
            productionService.listWorkCenters(),
            productionService.listLines(),
            productionService.listMachines(),
        ]);
        setRows(wcs);
        setLines(ls);
        setMachines(ms);
    }, []);

    useEffect(() => { void refresh(); }, [refresh]);

    const lineOptions = useMemo(() => {
        return [{ label: 'NONE', value: '' }, ...lines.map(l => ({ label: `${l.name} (${l.id})`, value: l.id }))];
    }, [lines]);

    const openEditor = (defaults: {
        id: string;
        name: string;
        type: string;
        lineId: string;
        machineIdsText: string;
        status: string;
        scadaTag: string;
        dailyCapacity: any;
    }) => {
        openFormModal({
            title: WC_UI_TEXT.TITLE,
            subtitle: 'Create or update a work center (line + machine ids).',
            fields: [
                { name: 'id', label: WC_UI_TEXT.ID, type: 'text', required: true, defaultValue: String(defaults.id || '') },
                { name: 'name', label: WC_UI_TEXT.NAME, type: 'text', required: true, defaultValue: String(defaults.name || '') },
                {
                    name: 'type',
                    label: WC_UI_TEXT.TYPE,
                    type: 'select',
                    required: true,
                    defaultValue: String(defaults.type || 'OTHER'),
                    options: ['CUT', 'SEW', 'QC', 'PACK', 'OTHER'].map((t) => ({ label: t, value: t })),
                },
                { name: 'lineId', label: WC_UI_TEXT.LINE, type: 'select', defaultValue: String(defaults.lineId || ''), options: lineOptions },
                {
                    name: 'status',
                    label: WC_UI_TEXT.STATUS,
                    type: 'select',
                    required: true,
                    defaultValue: String(defaults.status || 'ACTIVE'),
                    options: ['ACTIVE', 'INACTIVE'].map((s) => ({ label: s, value: s })),
                },
                { name: 'machineIds', label: `${WC_UI_TEXT.MACHINES} (comma-separated ids)`, type: 'textarea', defaultValue: String(defaults.machineIdsText || '') },
                { name: 'scadaTag', label: 'SCADA tag (optional)', type: 'text', defaultValue: String(defaults.scadaTag || '') },
                { name: 'dailyCapacity', label: 'Daily capacity (optional)', type: 'number', defaultValue: String(defaults.dailyCapacity ?? '') },
            ],
            submitLabel: WC_UI_TEXT.SAVE,
            onSubmit: async (data) => {
                await uiAction.run({
                    label: 'UPSERT_WORKCENTER',
                    traceToken: `TRC-MES-WC-${String((data as any).id || 'NEW')}`,
                    subjectId: String((data as any).id || 'NEW'),
                    action: async () => {
                        const machineIds = String((data as any).machineIds || '')
                            .split(/[,\\n\\r\\t ]+/g)
                            .map((x) => String(x).trim())
                            .filter(Boolean);
                        await productionService.upsertWorkCenter({
                            id: String((data as any).id || '').trim(),
                            name: String((data as any).name || '').trim(),
                            type: String((data as any).type || '').trim(),
                            lineId: String((data as any).lineId || '').trim() || null,
                            machineIds,
                            status: String((data as any).status || 'ACTIVE') === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
                            scadaTag: String((data as any).scadaTag || '').trim() || undefined,
                            dailyCapacity: Number.isFinite(Number((data as any).dailyCapacity)) ? Number((data as any).dailyCapacity) : undefined,
                            actor: 'ADMIN',
                        });
                        await refresh();
                        return true;
                    },
                    successMessage: 'Work center saved.',
                });
            },
        });
    };

    const openCreate = () => {
        openEditor({
            id: '',
            name: '',
            type: 'SEW',
            lineId: '',
            machineIdsText: '',
            status: 'ACTIVE',
            scadaTag: '',
            dailyCapacity: '',
        });
    };

    const openEdit = (row: any) => {
        openEditor({
            id: String(row?.id || ''),
            name: String(row?.name || ''),
            type: String(row?.type || 'OTHER'),
            lineId: String(row?.lineId || ''),
            machineIdsText: Array.isArray(row?.machineIds) ? row.machineIds.join(',') : '',
            status: String(row?.status || 'ACTIVE'),
            scadaTag: String(row?.scadaTag || ''),
            dailyCapacity: row?.dailyCapacity ?? '',
        });
    };

    return (
        <div className="space-y-6 animate-in fade-in">
            <div className="flex justify-between items-center">
                <div>
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{WC_UI_TEXT.TITLE}</div>
                    <div className="mt-1 text-2xl font-black text-slate-900 tracking-tighter">{WC_UI_TEXT.SUBTITLE}</div>
                </div>
                <div className="flex gap-2 items-center">
                    <Button
                        variant="outline"
                        className="h-12 px-6 rounded-2xl font-black uppercase text-[10px] bg-white"
                        onClick={() => void refresh()}
                    >
                        {WC_UI_TEXT.REFRESH}
                    </Button>
                    <Button
                        variant="outline"
                        className="h-12 px-6 rounded-2xl font-black uppercase text-[10px] bg-white"
                        onClick={async () => {
                            await uiAction.run({
                                label: 'BOOTSTRAP_WORKCENTERS',
                                traceToken: 'TRC-MES-WC-BOOTSTRAP',
                                subjectId: 'WORKCENTERS',
                                action: async () => {
                                    const created = await productionService.bootstrapWorkCentersFromMachines({ actor: 'ADMIN' });
                                    await refresh();
                                    return created;
                                },
                                successMessage: 'Work centers bootstrapped.',
                            });
                        }}
                    >
                        {WC_UI_TEXT.AUTO_BOOTSTRAP}
                    </Button>
                    <Button
                        className="h-12 px-6 rounded-2xl font-black uppercase text-[10px] bg-indigo-600 text-white shadow-lg"
                        onClick={openCreate}
                    >
                        {WC_UI_TEXT.CREATE}
                    </Button>
                </div>
            </div>

            <UiActionBanner status={uiAction.status} error={uiAction.error} info={uiAction.info} />

            <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[3rem] bg-white">
                <div className="grid grid-cols-12 bg-slate-950 text-white/40 px-10 py-5 text-[9px] font-black uppercase tracking-widest italic">
                    <div className="col-span-3">{WC_UI_TEXT.NAME}</div>
                    <div className="col-span-2">{WC_UI_TEXT.TYPE}</div>
                    <div className="col-span-3">{WC_UI_TEXT.LINE}</div>
                    <div className="col-span-2">{WC_UI_TEXT.MACHINES}</div>
                    <div className="col-span-2 text-right">{WC_UI_TEXT.STATUS}</div>
                </div>

                <div className="divide-y divide-slate-100 min-h-[420px]">
                    {rows.length === 0 ? (
                        <div className="p-12 text-center text-slate-400 font-bold text-sm">No work centers yet.</div>
                    ) : (
                        rows.map((r: any) => (
                            <div key={String(r.id)} className="grid grid-cols-12 px-10 py-8 items-center hover:bg-indigo-50/30 transition-all">
                                <div className="col-span-3 min-w-0">
                                    <div className="text-sm font-black text-slate-900 truncate">{String(r.name || r.id)}</div>
                                    <div className="mt-1 text-[10px] font-mono text-slate-400 truncate">{String(r.id)}</div>
                                </div>
                                <div className="col-span-2">
                                    <Badge status={String(r.type)} size="sm" />
                                </div>
                                <div className="col-span-3 min-w-0">
                                    <div className="text-[11px] font-mono text-slate-700 truncate">{String(r.lineId || 'NONE')}</div>
                                </div>
                                <div className="col-span-2">
                                    <div className="text-[11px] font-black text-slate-700">{Array.isArray(r.machineIds) ? r.machineIds.length : 0}</div>
                                </div>
                                <div className="col-span-2 flex justify-end gap-2">
                                    {onAssignToMo && (
                                        <Button
                                            className="h-10 px-4 rounded-2xl font-black text-[10px] uppercase bg-slate-900 text-white"
                                            onClick={() => onAssignToMo(String(r.id))}
                                        >
                                            {WC_UI_TEXT.ASSIGN_TO_MO}
                                        </Button>
                                    )}
                                    <Button
                                        variant="outline"
                                        className="h-10 px-4 rounded-2xl font-black text-[10px] uppercase bg-white"
                                        onClick={() => openEdit(r)}
                                    >
                                        Edit
                                    </Button>
                                    <Button
                                        variant="outline"
                                        className="h-10 px-4 rounded-2xl font-black text-[10px] uppercase bg-white"
                                        onClick={async () => {
                                            await uiAction.run({
                                                label: 'DELETE_WORKCENTER',
                                                traceToken: `TRC-MES-WC-${String(r.id)}`,
                                                subjectId: String(r.id),
                                                action: async () => {
                                                    await productionService.deleteWorkCenter(String(r.id));
                                                    await refresh();
                                                    return true;
                                                },
                                                successMessage: 'Work center deleted.',
                                            });
                                        }}
                                    >
                                        {WC_UI_TEXT.DELETE}
                                    </Button>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </Card>

            {/* Note: work center editor is opened via global ModalProvider (single instance). */}
        </div>
    );
};

const WC_UI_TEXT = {
    TITLE: 'Work Centers',
    SUBTITLE: 'MES master data: routing will bind to work centers (line + machines + capability).',
    REFRESH: 'Refresh',
    AUTO_BOOTSTRAP: 'Bootstrap from machines',
    CREATE: 'Create',
    SAVE: 'Save',
    DELETE: 'Delete',
    CLOSE: 'Close',
    ASSIGN_TO_MO: 'Assign to MO',
    ID: 'Id',
    NAME: 'Name',
    TYPE: 'Type',
    LINE: 'Line',
    MACHINES: 'Machines',
    STATUS: 'Status',
    ACTIVE: 'ACTIVE',
    INACTIVE: 'INACTIVE',
} as const;

// --- 👤 人员选择器小组件 (Cross-Domain Bridge) ---
const WorkerSelector: React.FC<{
    currentWorkerId: string | null;
    onAssign: (id: string) => void;
    onNavigateToPersonnel?: () => void;
}> = ({ currentWorkerId, onAssign, onNavigateToPersonnel }) => {
    const [workers, setWorkers] = useState<UserAggregate[]>([]);
    const [isOpen, setIsOpen] = useState(false);
    const preferredWorkerId = String(localStorage.getItem('nexus:preferredWorkerId') || '').trim();

    useEffect(() => {
        // 穿透至 IAM 领域，仅获取“生产部”人员
        iamService.getAllEmployees().then(all => {
            setWorkers(all.filter(u => u.master.department === 'Production'));
        });
    }, []);

    const selectedWorker = workers.find(w => w.id === currentWorkerId);
    const preferredWorker = workers.find(w => w.id === preferredWorkerId);

    return (
        <div className="relative">
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">责任人员指派 (Personnel Link)</label>
            <div 
                onClick={() => setIsOpen(!isOpen)}
                className="p-5 bg-white border-2 border-slate-100 rounded-3xl flex items-center justify-between cursor-pointer hover:border-indigo-500 transition-all shadow-sm group"
            >
                <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center font-black text-lg">
                        {selectedWorker ? selectedWorker.master.fullName.charAt(0) : '?'}
                    </div>
                    <div>
                        <div className="text-sm font-black text-slate-900 uppercase">
                            {selectedWorker ? selectedWorker.master.fullName : '尚未指派人员'}
                        </div>
                        <div className="text-[10px] text-slate-400 font-bold">
                            {selectedWorker ? `${selectedWorker.master.jobTitle} • ${selectedWorker.master.orgLevel.split('_')[0]}` : '点击选择生产人员'}
                        </div>
                    </div>
                </div>
                <div className="text-slate-300 group-hover:text-indigo-500 transition-colors">▼</div>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
                <div className="text-[10px] font-mono text-slate-400">
                    {preferredWorker ? `组织已选：${preferredWorker.master.fullName}` : preferredWorkerId ? `组织已选：${preferredWorkerId}` : '可先去「组织与绩效」选人'}
                </div>
                <div className="flex gap-2">
                    {preferredWorkerId && preferredWorkerId !== currentWorkerId && (
                        <Button
                            variant="outline"
                            className="h-9 px-3 rounded-xl font-black text-[9px] uppercase bg-white"
                            onClick={(e) => { e.stopPropagation(); onAssign(preferredWorkerId); }}
                        >
                            应用组织选人
                        </Button>
                    )}
                    <Button
                        variant="ghost"
                        className="h-9 px-3 rounded-xl font-black text-[9px] uppercase"
                        onClick={(e) => { e.stopPropagation(); onNavigateToPersonnel?.(); }}
                    >
                        去组织选人
                    </Button>
                </div>
            </div>

            {isOpen && (
                <div className="absolute top-full left-0 right-0 mt-4 bg-white border border-slate-100 rounded-[2rem] shadow-3xl z-[300] p-4 max-h-80 overflow-y-auto custom-scrollbar animate-in slide-in-from-top-2">
                    <div className="text-[9px] font-black text-slate-400 uppercase p-4 tracking-widest border-b border-slate-50 mb-2">匹配生产部门候选人</div>
                    {workers.map(w => (
                        <div 
                            key={w.id} 
                            onClick={() => { onAssign(w.id); setIsOpen(false); }}
                            className={`flex items-center justify-between p-4 rounded-2xl hover:bg-slate-50 cursor-pointer transition-colors ${currentWorkerId === w.id ? 'bg-indigo-50/50 ring-1 ring-indigo-100' : ''}`}
                        >
                            <div className="flex items-center gap-4">
                                <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center font-bold text-slate-500">{w.master.fullName.charAt(0)}</div>
                                <div>
                                    <div className="text-xs font-black text-slate-800">{w.master.fullName}</div>
                                    <div className="text-[9px] text-slate-400 font-bold uppercase">{w.master.jobTitle}</div>
                                </div>
                            </div>
                            {currentWorkerId === w.id && <span className="text-indigo-600 text-lg">✓</span>}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

const GranularProgressItem: React.FC<{ op: any }> = ({ op }) => {
    const pct = Math.round((op.completedQty / op.targetQty) * 100);
    return (
        <div className="flex-1 min-w-[140px] p-4 bg-slate-50 rounded-2xl border border-slate-100 relative group hover:bg-white hover:shadow-lg transition-all">
            <div className="flex items-center gap-3 mb-3">
                <div className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[10px] font-black">{op.orderIndex}</div>
                <span className="text-[11px] font-black text-slate-800 uppercase truncate">{op.name}</span>
            </div>
            <div className="relative h-1.5 bg-slate-200 rounded-full overflow-hidden mb-3">
                <div className="absolute inset-y-0 left-0 bg-indigo-600 transition-all duration-1000" style={{ width: `${pct}%` }}></div>
            </div>
            <div className="flex justify-between items-end">
                <div className="text-[9px] text-slate-400 font-bold uppercase tracking-tighter">完工: {op.completedQty}</div>
                <span className="text-xs font-black text-indigo-600">{pct}%</span>
            </div>
        </div>
    );
};

const ProductionOrderDetail: React.FC<{ orderId: string; onBack: () => void; onNavigate?: (moduleId: string) => void }> = ({ orderId, onBack, onNavigate }) => {
    const uiAction = useUiActionRunner();
    const [agg, setAgg] = useState<ProductionAggregate | null>(null);
    const [mesProjection, setMesProjection] = useState<any | null>(null);
    const [inventorySnapshot, setInventorySnapshot] = useState<{ totalOnHand: number; totalAvailable: number; recentMoves: any[] } | null>(null);
    const [showDailyReport, setShowDailyReport] = useState(false);
    const [dailyQty, setDailyQty] = useState<number>(10);
    const [dailyAssetId, setDailyAssetId] = useState<string>('M1-SEW-01');
    const [materialPlan, setMaterialPlan] = useState<Array<{
        skuId: string;
        name: string;
        category: string;
        uom: string;
        requiredQty: number;
        availableQty: number;
        shortageQty: number;
        supplierId: string;
        supplierName: string;
        etaIso: string;
    }>>([]);
    const [suppliers, setSuppliers] = useState<any[]>([]);
    const [outVendorId, setOutVendorId] = useState<string>('SUP-001');
    const [outEtaIso, setOutEtaIso] = useState<string>(new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10));
    const [outNote, setOutNote] = useState<string>('');
    const [outDeliveredQty, setOutDeliveredQty] = useState<number>(10);
    const [outUnitCost, setOutUnitCost] = useState<number>(0);
    const [showIssueLots, setShowIssueLots] = useState(false);
    const [issueDraft, setIssueDraft] = useState<Array<{ skuId: string; lotId: string; qty: number }>>([]);
    const [issueLotsBySku, setIssueLotsBySku] = useState<Record<string, Array<{ id: string; locationId: string; qtyOnHand: number }>>>({});

    const load = React.useCallback(() => productionService.getOrderAggregate(orderId).then(setAgg), [orderId]);
    useEffect(() => { load(); }, [load]);

    useEffect(() => {
        let cancelled = false;
        const run = async () => {
            try {
                const proj = await buildMesProjection(orderId);
                if (!cancelled) setMesProjection(proj);
            } catch {
                if (!cancelled) setMesProjection(null);
            }
        };
        void run();
        return () => { cancelled = true; };
    }, [orderId, agg?.master?.status, agg?.master?.completedQty, agg?.putawayQty]);

    useEffect(() => {
        supplierRepo.findAll().then(setSuppliers).catch(() => setSuppliers([]));
    }, []);

    const openIssueLots = async () => {
        if (!agg?.bom || agg.bom.length === 0) {
            throw new Error('MO has no BOM. Maintain recipe/BOM first.');
        }
        const lotsBySku: Record<string, Array<{ id: string; locationId: string; qtyOnHand: number }>> = {};
        for (const l of agg.bom) {
            const skuId = String(l.skuId || '').trim();
            if (!skuId) continue;
            // eslint-disable-next-line no-await-in-loop
            const lots = await inventoryService.listLots({ skuId, limit: 50 });
            lotsBySku[skuId] = (lots || [])
                .filter((x: any) => Number(x.qtyOnHand || 0) > 0)
                .map((x: any) => ({ id: String(x.id), locationId: String(x.locationId), qtyOnHand: Number(x.qtyOnHand || 0) }));
        }
        setIssueLotsBySku(lotsBySku);

        const nextDraft: Array<{ skuId: string; lotId: string; qty: number }> = [];
        for (const line of agg.bom) {
            const skuId = String(line.skuId || '').trim();
            const requiredQty = Math.max(0, Math.floor(Number(line.requiredQty || 0)));
            // eslint-disable-next-line no-await-in-loop
            const invAgg = await inventoryRepo.findById(skuId);
            const alreadyIssued = invAgg
                ? invAgg.movements
                      .filter(m => m.type === 'PRODUCTION_ISSUE' && m.referenceId === orderId)
                      .reduce((sum, m) => sum + (Number(m.quantity) || 0), 0)
                : 0;
            const remaining = Math.max(0, requiredQty - Math.floor(alreadyIssued));
            const options = lotsBySku[skuId] || [];
            if (remaining > 0) {
                if (options.length === 0) {
                    throw new Error(`No available lots for SKU ${skuId}. Receive inventory first.`);
                }
                nextDraft.push({ skuId, lotId: options[0].id, qty: Math.min(remaining, Math.floor(options[0].qtyOnHand)) });
            }
        }
        setIssueDraft(nextDraft);
        setShowIssueLots(true);
    };

    const loadInventorySnapshot = React.useCallback(async (skuId: string) => {
        const inv = await inventoryRepo.findById(skuId);
        if (!inv) {
            setInventorySnapshot(null);
            return;
        }
        setInventorySnapshot({
            totalOnHand: inv.totalOnHand,
            totalAvailable: inv.totalAvailable,
            recentMoves: inv.movements.slice(-6).reverse(),
        });
    }, []);

    useEffect(() => {
        if (agg?.master?.skuId) {
            loadInventorySnapshot(agg.master.skuId).catch(() => setInventorySnapshot(null));
        }
    }, [agg?.master?.skuId, loadInventorySnapshot]);

    const chooseSupplierIdByCategory = (category: string): string => {
        const c = String(category || '').toUpperCase();
        if (c === 'ACCESSORY') return 'SUP-002';
        return 'SUP-001';
    };

    const refreshMaterialPlan = React.useCallback(async () => {
        if (!agg?.bom || agg.bom.length === 0) {
            setMaterialPlan([]);
            return;
        }
        const invAll = await inventoryRepo.findAll();
        const invBySku = new Map(invAll.map(i => [i.id, i]));

        const rows = [];
        for (const b of agg.bom) {
            const inv = invBySku.get(b.skuId);
            const availableQty = Number(inv?.totalAvailable) || 0;
            const requiredQty = Number(b.requiredQty) || 0;
            const shortageQty = Math.max(0, requiredQty - availableQty);
            const category = String(inv?.master?.category || 'UNKNOWN');
            const uom = String(inv?.master?.uom || 'Pcs');
            const supplierId = chooseSupplierIdByCategory(category);
            const supplier = await supplierRepo.findById(supplierId);
            rows.push({
                skuId: b.skuId,
                name: b.materialName,
                category,
                uom,
                requiredQty,
                availableQty,
                shortageQty,
                supplierId,
                supplierName: supplier?.master?.name || supplierId,
                etaIso: new Date(Date.now() + 86400000 * 7).toISOString(),
            });
        }
        setMaterialPlan(rows);
    }, [agg?.bom]);

    useEffect(() => {
        refreshMaterialPlan().catch(() => setMaterialPlan([]));
    }, [refreshMaterialPlan]);

    const handleWorkerAssign = async (workerId: string) => {
        await uiAction.run({
            label: 'Assign worker',
            traceToken: `TRC-PROD-${orderId}`,
            subjectId: orderId,
            action: async () => {
                await iamService.assertPermission({
                    permission: 'PRODUCTION_SCHEDULE',
                    traceToken: `TRC-PROD-${orderId}`,
                    subjectId: orderId,
                    decisionOutput: { action: 'ASSIGN_WORKER', workerId },
                });
                await productionService.assignWorker(orderId, workerId);
                return true;
            },
            successMessage: 'Worker assigned.',
            onSuccess: async () => {
                await load();
            },
        });
    };

    // Memoize dailyBars BEFORE conditional return to avoid hooks inconsistency
    const dailyBars = useMemo(() => {
        if (!agg) return [];
        const master = agg.master;
        const history = causalEngine.getFullHistory();
        const logs = history.filter(h => h.eventType === 'ProcessCompleted@v1' && h.subjectId === master.id);
        const byDay = new Map<string, number>();
        for (const l of logs) {
            const occurred = (l as any).occurredOn;
            const day = new Date(occurred instanceof Date ? occurred : (occurred || Date.now())).toISOString().slice(0, 10);
            const qty = Math.max(0, Math.floor(Number(l.decisionOutput?.qty || 0)));
            byDay.set(day, (byDay.get(day) || 0) + qty);
        }
        const days: { day: string; qty: number }[] = [];
        for (let i = 6; i >= 0; i--) {
            const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
            days.push({ day: d, qty: byDay.get(d) || 0 });
        }
        return days;
    }, [agg?.master?.id, agg?.master?.completedQty]);

    const focusedSalesOrderId = useMemo(() => {
        const fromAgg = String((agg as any)?.master?.styleNo || '').trim();
        if (fromAgg) return fromAgg;
        return String(getFocusContext().focusOrderId || '').trim();
    }, [agg]);

    const focusedTraceToken = useMemo(() => {
        const fromLocal = String(getFocusContext().focusTraceToken || '').trim();
        if (fromLocal) return fromLocal;
        if (focusedSalesOrderId) return `TRC-SALES-${focusedSalesOrderId}`;
        return '';
    }, [focusedSalesOrderId]);

    if (!agg) return <div className="p-20 text-center animate-pulse font-black text-slate-300 uppercase tracking-widest">正在穿透款式数据...</div>;

    const { master } = agg;
    const canPutaway = master.status === 'COMPLETED' && Math.floor(Number(master.completedQty || 0)) >= Math.floor(Number(master.plannedQty || 0)) && Math.floor(Number(agg.putawayQty || 0)) < Math.floor(Number(master.completedQty || 0));
    return (
        <div className="bg-[#f8fafc] min-h-screen -m-12 p-12 animate-in fade-in zoom-in-95 duration-500">
            <div className="flex justify-between items-center mb-8">
                <div className="flex items-center gap-4">
                    <button onClick={onBack} className="w-12 h-12 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-slate-400 hover:text-slate-900 transition-all shadow-sm">←</button>
                    <nav className="flex items-center gap-3 text-xs font-bold text-slate-400 uppercase tracking-widest">
                        <span>生产任务</span>
                        <span>/</span>
                        <span className="text-slate-900">数字化工单详情</span>
                    </nav>
                </div>
                <div className="flex gap-3">
                   <Button
                       variant="outline"
                       className="bg-white rounded-xl text-[10px] uppercase font-black tracking-widest"
                       onClick={async () => {
                           await uiAction.run({
                               label: 'Print',
                               traceToken: `TRC-PROD-${orderId}`,
                               subjectId: orderId,
                               action: async () => {
                                   window.print();
                                   return true;
                               },
                               successMessage: 'Print dialog opened.',
                           });
                       }}
                   >
                       打印电子工票
                   </Button>
                   <Button
                       className="bg-indigo-600 text-white rounded-xl text-[10px] uppercase font-black tracking-widest shadow-xl"
                       disabled={uiAction.status === 'RUNNING'}
                       onClick={async () => {
                           await uiAction.run({
                               label: 'Refresh',
                               traceToken: `TRC-PROD-${orderId}`,
                               subjectId: orderId,
                               action: async () => {
                                   await load();
                                   return true;
                               },
                               successMessage: 'Refreshed.',
                           });
                       }}
                   >
                       刷新状态矩阵
                   </Button>
                </div>
            </div>

            {focusedSalesOrderId && focusedTraceToken && (
                <div className="mb-10">
                    <OrderProcurementStatusPanel
                        orderId={focusedSalesOrderId}
                        traceToken={focusedTraceToken}
                        onNavigate={onNavigate}
                    />
                </div>
            )}

            <div className="grid grid-cols-12 gap-10">
                {/* 左侧：款式与人员指派 */}
                <div className="col-span-8 space-y-10">
                    <Card className="p-10 rounded-[3rem] shadow-2xl border-none bg-white overflow-hidden relative">
                        <div className="grid grid-cols-12 gap-12">
                            <div className="col-span-4">
                                <div className="aspect-[3/4] rounded-[2.5rem] overflow-hidden shadow-2xl border-4 border-slate-50 group relative bg-slate-50">
                                    <div className="absolute inset-0 flex items-center justify-center">
                                        <div className="w-20 h-20 rounded-[2rem] bg-white border border-slate-100 shadow-sm flex items-center justify-center text-slate-400 font-black text-3xl">
                                            {String(master.productName || master.skuId || 'MO').trim().charAt(0).toUpperCase()}
                                        </div>
                                    </div>
                                    {master.thumbnail && (
                                        <img
                                            src={master.thumbnail}
                                            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-1000 absolute inset-0"
                                            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                                        />
                                    )}
                                </div>
                            </div>
                            <div className="col-span-8 space-y-10">
                                <div className="grid grid-cols-2 gap-y-8 gap-x-12">
                                        {[
                                        { label: '款式编号', val: master.styleNo },
                                        { label: '款式名称', val: master.productName },
                                        { label: '生产单号', val: master.id },
                                        { label: '客户', val: master.customerName },
                                        { label: '交货时间', val: master.dueDate.toLocaleDateString() },
                                            { label: '物料状态', val: (agg.bom?.length ? `${Math.round((agg.bom.filter(b => b.isReady).length / agg.bom.length) * 100)}% 齐套` : '未生成BOM'), color: agg.bom?.length && agg.bom.some(b => !b.isReady) ? 'text-rose-600' : 'text-emerald-600' },
                                    ].map((field, i) => (
                                        <div key={i}>
                                            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">{field.label}</label>
                                            <div className={`text-sm font-black uppercase ${field.color || 'text-slate-800'}`}>{field.val}</div>
                                        </div>
                                    ))}
                                </div>
                                
                                {/* 👤 实装人员指派 */}
                                <WorkerSelector 
                                    currentWorkerId={agg.assignedWorkerId} 
                                    onAssign={handleWorkerAssign} 
                                    onNavigateToPersonnel={() => onNavigate?.('personnel')}
                                />
                            </div>
                        </div>
                    </Card>

                    <section>
                        <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.4em] mb-6 px-6">全流程数字化工序实绩 (Logistics Feed)</h3>
                        <div className="flex gap-4 overflow-x-auto pb-4 custom-scrollbar">
                            {master.operations.length > 0 ? 
                                master.operations.map(op => <GranularProgressItem key={op.id} op={op} />) :
                                <div className="p-10 border-2 border-dashed border-slate-100 rounded-3xl w-full text-center text-slate-300 font-bold text-xs uppercase tracking-widest">等待工序数据下发...</div>
                            }
                        </div>
                    </section>
                </div>

                {/* 右侧：因果治理与绩效模拟 */}
                <div className="col-span-4 space-y-8">
                    {mesProjection && (
                        <Card className="p-8 bg-white rounded-[2.5rem] border border-slate-100 shadow-xl">
                            <div className="flex items-start justify-between gap-4">
                                <div className="min-w-0">
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">MES Integration Console</div>
                                    <div className="mt-1 text-[11px] font-mono text-slate-800 break-words">
                                        {String(mesProjection.anchor.primary.type)}:{String(mesProjection.anchor.primary.id)}
                                    </div>
                                    <div className="mt-2 text-[10px] font-mono text-slate-400 break-words">TRACE: {String(mesProjection.traceToken)}</div>
                                </div>
                                <div className="flex flex-col gap-2 shrink-0">
                                    <Button
                                        variant="outline"
                                        className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                        onClick={async () => {
                                            const text = `${String(mesProjection.anchor.primary.type)}:${String(mesProjection.anchor.primary.id)}`;
                                            await uiAction.run({
                                                label: 'COPY_MES_ANCHOR',
                                                traceToken: String(mesProjection.traceToken),
                                                subjectId: orderId,
                                                action: async () => {
                                                    if (navigator?.clipboard?.writeText) {
                                                        await navigator.clipboard.writeText(text);
                                                    }
                                                    return true;
                                                },
                                                successMessage: 'MES audit anchor copied.',
                                            });
                                        }}
                                    >
                                        Copy
                                    </Button>
                                    <Button
                                        className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-slate-900 text-white"
                                        onClick={() => {
                                            setFocusContext({ focusTraceToken: String(mesProjection.traceToken) });
                                            onNavigate?.('integration_hub');
                                        }}
                                    >
                                        Trace
                                    </Button>
                                </div>
                            </div>

                            <div className="mt-6 grid grid-cols-12 gap-3">
                                <div className="col-span-6 p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">ERP → MES (MO)</div>
                                    <div className="mt-2 flex items-center justify-between gap-3">
                                        <div className="text-[10px] font-mono text-slate-700 truncate">{master.id}</div>
                                        <Badge status={mesProjection.metrics.hasMoCreatedEvent ? 'OK' : 'MISSING'} size="sm" />
                                    </div>
                                </div>
                                <div className="col-span-6 p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">SCADA (Machine)</div>
                                    <div className="mt-2 flex items-center justify-between gap-3">
                                        <div className="text-[10px] font-mono text-slate-700 truncate">
                                            {agg.assignedMachineId ? String(agg.assignedMachineId) : 'UNASSIGNED'}
                                        </div>
                                        <Badge
                                            status={
                                                !mesProjection.metrics.hasAssignedMachine
                                                    ? 'MISSING'
                                                    : mesProjection.metrics.machineOnline
                                                        ? 'ONLINE'
                                                        : 'OFFLINE'
                                            }
                                            size="sm"
                                        />
                                    </div>
                                </div>
                                <div className="col-span-6 p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">WMS → MES (Material issue by lot)</div>
                                    <div className="mt-2 flex items-center justify-between gap-3">
                                        <div className="text-[10px] font-mono text-slate-700 truncate">
                                            lots={mesProjection.docs.find((d: any) => d.docType === 'MATERIAL_ISSUE')?.evidence?.lotAllocations?.length || 0}
                                        </div>
                                        <Badge status={mesProjection.metrics.hasMaterialIssueEvent ? 'OK' : 'MISSING'} size="sm" />
                                    </div>
                                </div>
                                <div className="col-span-6 p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">MES (Operation progress)</div>
                                    <div className="mt-2 flex items-center justify-between gap-3">
                                        <div className="text-[10px] font-mono text-slate-700 truncate">
                                            {Math.floor(Number(master.completedQty || 0))}/{Math.floor(Number(master.plannedQty || 0))}
                                        </div>
                                        <Badge status={mesProjection.metrics.hasOperationProgressEvent ? 'OK' : 'MISSING'} size="sm" />
                                    </div>
                                </div>
                                <div className="col-span-6 p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">QMS (QC)</div>
                                    <div className="mt-2 flex items-center justify-between gap-3">
                                        <div className="text-[10px] font-mono text-slate-700 truncate">
                                            {Math.floor(Number(mesProjection.metrics.qcCompletedQty || 0))}/{Math.floor(Number(mesProjection.metrics.qcTargetQty || 0))}
                                        </div>
                                        <Badge status={mesProjection.metrics.qcTargetQty ? (mesProjection.metrics.qcPassed ? 'PASSED' : 'OPEN') : 'MISSING'} size="sm" />
                                    </div>
                                </div>
                                <div className="col-span-6 p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">MES → WMS (FG putaway)</div>
                                    <div className="mt-2 flex items-center justify-between gap-3">
                                        <div className="text-[10px] font-mono text-slate-700 truncate">
                                            putaway={Math.floor(Number(agg.putawayQty || 0))}
                                        </div>
                                        <Badge status={mesProjection.metrics.hasPutawayEvent ? 'OK' : 'MISSING'} size="sm" />
                                    </div>
                                </div>
                            </div>

                            {Array.isArray(mesProjection.issues) && mesProjection.issues.length > 0 && (
                                <div className="mt-5">
                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Issues</div>
                                    <div className="mt-2 flex flex-wrap gap-2">
                                        {mesProjection.issues.slice(0, 8).map((it: string) => (
                                            <span key={it} className="px-3 py-1 rounded-full bg-white border border-rose-200 text-[10px] font-mono text-rose-700">{it}</span>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </Card>
                    )}
                    <Card className="p-8 bg-white rounded-[2.5rem] border border-slate-100 shadow-xl">
                                <div className="flex items-center justify-between mb-6">
                            <div>
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">仓储 → 生产联动</div>
                                        <div className="text-sm font-black text-slate-900 uppercase mt-1">领料 → 日报工 → 完工确认 → 入库</div>
                            </div>
                            <Badge status={uiAction.status} size="sm" />
                        </div>
                        <UiActionBanner status={uiAction.status} error={uiAction.error} info={uiAction.info} />

                        <div className="space-y-4">
                            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">MO</div>
                                <div className="mt-1 text-xs font-mono text-slate-800 break-words">{master.id}</div>
                                <div className="mt-2 text-[10px] font-black text-slate-400 uppercase tracking-widest">FG SKU</div>
                                <div className="mt-1 text-xs font-mono text-slate-800">{master.skuId}</div>
                            </div>

                            {agg.bom && agg.bom.length > 0 && (
                                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">BOM</div>
                                    <div className="space-y-2">
                                        {agg.bom.map((b, idx) => (
                                            <div key={`${b.skuId}-${idx}`} className="flex items-center justify-between gap-3">
                                                <div className="min-w-0">
                                                    <div className="text-[11px] font-mono text-slate-700 truncate">{b.skuId}</div>
                                                    <div className="text-[10px] font-bold text-slate-400 truncate">{b.materialName}</div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <div className="text-[11px] font-black text-slate-700">x{b.requiredQty}</div>
                                                    <Badge status={b.isReady ? 'READY' : 'NEEDS_STOCK'} size="sm" />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="p-4 rounded-2xl bg-white border border-slate-100">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">物料需求 / 采购建议</div>
                                <div className="mt-3 space-y-2">
                                    {agg.bom && agg.bom.length > 0 ? (
                                        <div className="space-y-2">
                                            {materialPlan.map((m) => (
                                                <div key={`MAT-${m.skuId}`} className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                                                    <div className="flex items-start justify-between gap-3">
                                                        <div className="min-w-0">
                                                            <div className="text-[11px] font-mono text-slate-800 truncate">{m.name} ({m.skuId})</div>
                                                            <div className="mt-1 text-[10px] font-bold text-slate-600">
                                                                需求 {m.requiredQty} {m.uom} • 可用 {m.availableQty} {m.uom} • 缺口{' '}
                                                                <span className={m.shortageQty > 0 ? 'text-rose-700 font-black' : 'text-emerald-700 font-black'}>{m.shortageQty}</span>
                                                            </div>
                                                            {m.shortageQty > 0 && (
                                                                <div className="mt-1 text-[10px] font-bold text-slate-500">
                                                                    建议采购：{m.supplierName}（{m.supplierId}） • ETA {m.etaIso.slice(0, 10)}
                                                                </div>
                                                            )}
                                                        </div>
                                                        <div className="shrink-0">
                                                            <Badge status={m.shortageQty > 0 ? 'NEEDS_STOCK' : 'READY'} size="sm" />
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="text-[11px] font-bold text-slate-400">
                                            当前工单未生成 BOM。若要输出布料/辅料需求，请先在「设计/Recipe Registry」维护产品配方。
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <Button
                                    variant="outline"
                                    className="h-11 rounded-xl font-black text-[10px] uppercase bg-white"
                                    onClick={async () => {
                                        await uiAction.run({
                                            label: 'Open issue (by lot)',
                                            traceToken: `TRC-PROD-${orderId}`,
                                            subjectId: orderId,
                                            action: async () => {
                                                await iamService.assertPermission({
                                                    permission: 'PRODUCTION_REPORT',
                                                    traceToken: `TRC-PROD-${orderId}`,
                                                    subjectId: orderId,
                                                    decisionOutput: { action: 'ISSUE_MATERIALS_BY_LOT' },
                                                });
                                                await openIssueLots();
                                                return true;
                                            },
                                            successMessage: 'Ready to issue.',
                                        });
                                    }}
                                >
                                    领料
                                </Button>
                                <Button
                                    className="h-11 rounded-xl font-black text-[10px] uppercase bg-indigo-600 text-white"
                                    onClick={() => setShowDailyReport(v => !v)}
                                >
                                    日报工
                                </Button>
                            </div>

                            {showIssueLots && (
                                <div className="fixed inset-0 z-[260] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4">
                                    <div className="bg-white rounded-[3.5rem] w-full max-w-3xl shadow-3xl overflow-hidden border border-slate-100">
                                        <header className="px-10 py-8 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                                            <div>
                                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Issue materials by lot</div>
                                                <div className="mt-1 text-xl font-black text-slate-900 tracking-tighter uppercase">MO {orderId}</div>
                                            </div>
                                            <button onClick={() => setShowIssueLots(false)} className="w-12 h-12 rounded-full hover:bg-slate-200 flex items-center justify-center text-slate-300 text-2xl transition-all">
                                                ✕
                                            </button>
                                        </header>

                                        <div className="p-10 space-y-6">
                                            {issueDraft.length === 0 ? (
                                                <div className="text-sm font-bold text-slate-400">Nothing to issue (all BOM lines are already satisfied).</div>
                                            ) : (
                                                issueDraft.map((row, idx) => {
                                                    const opts = issueLotsBySku[row.skuId] || [];
                                                    const selectedLot = opts.find(o => o.id === row.lotId) || opts[0];
                                                    const maxQty = selectedLot ? Math.max(0, Math.floor(Number(selectedLot.qtyOnHand || 0))) : 0;
                                                    return (
                                                        <div key={`${row.skuId}-${idx}`} className="p-5 rounded-2xl border border-slate-100 bg-white">
                                                            <div className="flex items-center justify-between gap-3">
                                                                <div className="text-xs font-black text-slate-900">{row.skuId}</div>
                                                                <Badge status="LOT" size="sm" />
                                                            </div>
                                                            <div className="mt-3 grid grid-cols-12 gap-3 items-end">
                                                                <div className="col-span-7">
                                                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Lot</div>
                                                                    <select
                                                                        value={row.lotId}
                                                                        onChange={(e) => {
                                                                            const lotId = e.target.value;
                                                                            setIssueDraft(prev => prev.map((x, j) => (j === idx ? { ...x, lotId } : x)));
                                                                        }}
                                                                        className="w-full h-11 rounded-xl border-2 border-slate-100 bg-slate-50 px-4 text-[11px] font-mono font-bold outline-none focus:border-indigo-500 focus:bg-white"
                                                                    >
                                                                        {opts.map(o => (
                                                                            <option key={o.id} value={o.id}>
                                                                                {o.id} • {o.locationId} • onHand {o.qtyOnHand}
                                                                            </option>
                                                                        ))}
                                                                    </select>
                                                                </div>
                                                                <div className="col-span-5">
                                                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Qty (max {maxQty})</div>
                                                                    <input
                                                                        type="number"
                                                                        value={row.qty}
                                                                        min={1}
                                                                        max={maxQty}
                                                                        onChange={(e) => {
                                                                            const next = Math.max(1, Math.min(maxQty, Math.floor(Number(e.target.value || 1))));
                                                                            setIssueDraft(prev => prev.map((x, j) => (j === idx ? { ...x, qty: next } : x)));
                                                                        }}
                                                                        className="w-full h-11 rounded-xl border-2 border-slate-100 bg-slate-50 px-4 text-sm font-black outline-none focus:border-indigo-500 focus:bg-white"
                                                                    />
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })
                                            )}
                                        </div>

                                        <footer className="p-10 bg-slate-50 border-t border-slate-100 flex gap-4">
                                            <button
                                                type="button"
                                                onClick={() => setShowIssueLots(false)}
                                                className="flex-1 h-14 rounded-2xl font-black uppercase text-xs tracking-widest bg-white border border-slate-200 text-slate-500 hover:bg-slate-50 transition-colors"
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    await uiAction.run({
                                                        label: 'Issue materials (by lot)',
                                                        traceToken: `TRC-PROD-${orderId}`,
                                                        subjectId: orderId,
                                                        action: async () => {
                                                            await productionService.issueMaterialsByLot({ moId: orderId, allocations: issueDraft, actor: 'SYSTEM' } as any);
                                                            return true;
                                                        },
                                                        successMessage: 'Materials issued (by lot).',
                                                        onSuccess: async () => {
                                                            setShowIssueLots(false);
                                                            await load();
                                                        },
                                                    });
                                                }}
                                                className="flex-[2] h-14 bg-slate-900 text-white rounded-2xl font-black uppercase text-xs tracking-[0.3em] shadow-2xl hover:scale-[1.02] active:scale-95 transition-all"
                                            >
                                                Confirm issue
                                            </button>
                                        </footer>
                                    </div>
                                </div>
                            )}

                            {showDailyReport && (
                                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">生产日报工（可溯源）</div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">数量</div>
                                            <input
                                                value={dailyQty}
                                                type="number"
                                                className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm font-black"
                                                onChange={(e) => setDailyQty(Math.max(1, Math.floor(Number(e.target.value || 1))))}
                                            />
                                        </div>
                                        <div>
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">机台</div>
                                            <input
                                                value={dailyAssetId}
                                                className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm font-mono"
                                                onChange={(e) => setDailyAssetId(String(e.target.value || '').trim())}
                                            />
                                        </div>
                                    </div>
                                    <div className="mt-3 flex items-center justify-between gap-2">
                                        <div className="text-[10px] font-mono text-slate-500">责任人：{agg.assignedWorkerId || '未指派'}</div>
                                        <Button
                                            className="h-10 px-4 rounded-xl font-black text-[10px] uppercase bg-slate-900 text-white"
                                            onClick={async () => {
                                                await uiAction.run({
                                                    label: 'Report completion',
                                                    traceToken: `TRC-PROD-${orderId}`,
                                                    subjectId: orderId,
                                                    action: async () => {
                                                        if (!agg.assignedWorkerId) throw new Error('No assignee. Please assign a worker first.');
                                                        await iamService.assertPermission({
                                                            permission: 'PRODUCTION_REPORT',
                                                            traceToken: `TRC-PROD-${orderId}`,
                                                            subjectId: orderId,
                                                            decisionOutput: { action: 'COMPLETE_OPERATION', qty: dailyQty },
                                                        });
                                                        await productionService.completeOperation(orderId, agg.assignedWorkerId, dailyAssetId || (agg.assignedMachineId || 'M1-SEW-01'), dailyQty);
                                                        return true;
                                                    },
                                                    successMessage: 'Daily output reported.',
                                                    onSuccess: async () => {
                                                        await load();
                                                        setShowDailyReport(false);
                                                    },
                                                });
                                            }}
                                        >
                                            确认报工
                                        </Button>
                                    </div>
                                </div>
                            )}

                            <div className="grid grid-cols-2 gap-3">
                                <div className="p-3 rounded-2xl bg-white border border-slate-100">
                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">进度</div>
                                    <div className="text-sm font-black text-slate-900">{master.completedQty}/{master.plannedQty}</div>
                                </div>
                                <Button
                                    className={`h-11 rounded-xl font-black text-[10px] uppercase ${canPutaway ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'}`}
                                    disabled={!canPutaway}
                                    onClick={async () => {
                                        await uiAction.run({
                                            label: 'Confirm putaway',
                                            traceToken: `TRC-PROD-${orderId}`,
                                            subjectId: orderId,
                                            action: async () => {
                                                await iamService.assertPermission({
                                                    permission: 'PRODUCTION_REPORT',
                                                    traceToken: `TRC-PROD-${orderId}`,
                                                    subjectId: orderId,
                                                    decisionOutput: { action: 'CONFIRM_PUTAWAY' },
                                                });
                                                await productionService.confirmPutaway(orderId);
                                                return true;
                                            },
                                            successMessage: 'Putaway confirmed.',
                                            onSuccess: async () => {
                                                await load();
                                            },
                                        });
                                    }}
                                >
                                    入库确认
                                </Button>
                            </div>

                            <div className="p-4 rounded-2xl bg-white border border-slate-100">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">日产量溯源（近 7 天）</div>
                                <div className="space-y-2">
                                    {dailyBars.map(d => (
                                        <div key={d.day} className="flex items-center gap-3">
                                            <div className="w-20 text-[10px] font-mono text-slate-500">{d.day.slice(5)}</div>
                                            <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                                                <div className="h-full bg-indigo-600" style={{ width: `${Math.min(100, (d.qty / Math.max(1, Math.ceil(master.plannedQty / 7))) * 100)}%` }} />
                                            </div>
                                            <div className="w-10 text-right text-[10px] font-black text-slate-700">{d.qty}</div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">外包（可选）</div>
                                {agg.outsourcing?.mode === 'OUTSOURCED' ? (
                                    <div className="mt-3 space-y-3">
                                        <div className="text-xs font-black text-slate-900">已外包：{agg.outsourcing.vendorName || agg.outsourcing.vendorId}</div>
                                        <div className="text-[10px] font-mono text-slate-500">ETA: {agg.outsourcing.eta ? new Date(agg.outsourcing.eta).toISOString().slice(0, 10) : '-' } • {agg.outsourcing.status || 'PLANNED'}</div>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">到货数量</div>
                                                <input
                                                    value={outDeliveredQty}
                                                    type="number"
                                                    className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm font-black"
                                                    onChange={(e) => setOutDeliveredQty(Math.max(1, Math.floor(Number(e.target.value || 1))))}
                                                />
                                            </div>
                                            <div>
                                                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">单价(成本)</div>
                                                <input
                                                    value={outUnitCost}
                                                    type="number"
                                                    className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm font-black"
                                                    onChange={(e) => setOutUnitCost(Math.max(0, Number(e.target.value || 0)))}
                                                />
                                            </div>
                                        </div>
                                        <Button
                                            className="h-11 w-full rounded-xl font-black text-[10px] uppercase bg-slate-900 text-white"
                                            onClick={async () => {
                                                await uiAction.run({
                                                    label: 'Confirm outsourced delivery',
                                                    traceToken: `TRC-PROD-${orderId}`,
                                                    subjectId: orderId,
                                                    action: async () => {
                                                        await productionService.confirmOutsourcedDelivery({ moId: orderId, deliveredQty: outDeliveredQty, unitCost: outUnitCost });
                                                        return true;
                                                    },
                                                    successMessage: 'Outsourced delivery confirmed.',
                                                    onSuccess: async () => {
                                                        await load();
                                                    },
                                                });
                                            }}
                                        >
                                            外包到货确认
                                        </Button>
                                    </div>
                                ) : (
                                    <div className="mt-3 space-y-3">
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">外包供应商</div>
                                                <select
                                                    value={outVendorId}
                                                    className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm font-black bg-white"
                                                    onChange={(e) => setOutVendorId(String(e.target.value || '').trim())}
                                                >
                                                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.master.name} ({s.id})</option>)}
                                                </select>
                                            </div>
                                            <div>
                                                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">ETA</div>
                                                <input
                                                    value={outEtaIso}
                                                    type="date"
                                                    className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm font-black"
                                                    onChange={(e) => setOutEtaIso(String(e.target.value || '').trim())}
                                                />
                                            </div>
                                        </div>
                                        <div>
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">备注</div>
                                            <input
                                                value={outNote}
                                                className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm font-mono"
                                                onChange={(e) => setOutNote(String(e.target.value || ''))}
                                            />
                                        </div>
                                        <Button
                                            variant="outline"
                                            className="h-11 w-full rounded-xl font-black text-[10px] uppercase bg-white"
                                            onClick={async () => {
                                                await uiAction.run({
                                                    label: 'Set outsourcing',
                                                    traceToken: `TRC-PROD-${orderId}`,
                                                    subjectId: orderId,
                                                    action: async () => {
                                                        await productionService.outsourceMo({ moId: orderId, vendorId: outVendorId, etaIso: new Date(outEtaIso).toISOString(), note: outNote });
                                                        return true;
                                                    },
                                                    successMessage: 'Outsourcing set.',
                                                    onSuccess: async () => {
                                                        await load();
                                                    },
                                                });
                                            }}
                                        >
                                            设为外包工单
                                        </Button>
                                    </div>
                                )}
                            </div>

                            {inventorySnapshot && (
                                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                        <div className="flex items-center justify-between mb-3">
                                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">成品库存</div>
                                        <Button
                                            variant="ghost"
                                            className="h-8 px-3 rounded-lg font-black text-[9px] uppercase"
                                            onClick={() => loadInventorySnapshot(master.skuId)}
                                        >
                                                刷新
                                        </Button>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="p-3 rounded-xl bg-white border border-slate-100">
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">On Hand</div>
                                            <div className="text-lg font-black text-slate-900">{inventorySnapshot.totalOnHand}</div>
                                        </div>
                                        <div className="p-3 rounded-xl bg-white border border-slate-100">
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Available</div>
                                            <div className="text-lg font-black text-slate-900">{inventorySnapshot.totalAvailable}</div>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </Card>

                    <Card className="p-8 bg-slate-900 text-white rounded-[2.5rem] shadow-2xl relative overflow-hidden">
                        <div className="absolute right-0 top-0 p-6 opacity-10 text-6xl">💰</div>
                        <h4 className="text-[10px] font-black text-indigo-400 uppercase mb-8 tracking-widest italic">绩效预测 (Simulation)</h4>
                        <div className="space-y-6 relative z-10">
                            <div className="flex justify-between items-end border-b border-white/5 pb-4">
                                <span className="text-[10px] font-bold text-slate-500 uppercase">工单计件产值</span>
                                <span className="text-2xl font-black italic">¥{(master.plannedQty * 2.5).toLocaleString()}</span>
                            </div>
                            <div className="flex justify-between items-end border-b border-white/5 pb-4">
                                <span className="text-[10px] font-bold text-slate-500 uppercase">预计标工耗时</span>
                                <span className="text-lg font-black">{((master.plannedQty * 12) / 60).toFixed(1)} <span className="text-[10px] opacity-40">HRS</span></span>
                            </div>
                            <AIInsightBadge text="Titans 建议：当前指派的人员‘技艺等级’与该款式的‘工艺复杂度’完美契合，预计一次合格率（FPY）将提升 3.2%。" />
                        </div>
                    </Card>

                    <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-xl">
                        <div className="flex items-center gap-3 mb-6">
                            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                            <h4 className="text-xs font-black text-slate-900 uppercase tracking-widest">DDD 绑定声明</h4>
                        </div>
                        <p className="text-[11px] text-slate-500 leading-relaxed font-medium italic">
                            “该界面的‘人员指派’动作已与 HRM 领域的【生产一组】成本中心建立动态映射。任何完工信号都将直接触发财务领域的‘计件工资预提’事件。”
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
};

function toYmd(input: Date | string | undefined | null): string {
    if (!input) return '';
    const d = typeof input === 'string' ? new Date(input) : input;
    if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '';
    return d.toISOString().slice(0, 10);
}

function canUseStorage(): boolean {
    try {
        return typeof window !== 'undefined' && Boolean(window.localStorage);
    } catch {
        return false;
    }
}

function safeGetStorage(key: string): string {
    if (!canUseStorage()) return '';
    try {
        return String(window.localStorage.getItem(key) || '');
    } catch {
        return '';
    }
}

function safeSetStorage(key: string, value: string): void {
    if (!canUseStorage()) return;
    try {
        window.localStorage.setItem(key, value);
    } catch {
        // ignore
    }
}

type ReadinessSnapshot = {
    hasBom: boolean;
    missingMaterials: number;
    sampleStatus: 'NONE' | 'PENDING' | 'READY';
};

function computeReadinessSnapshot(params: {
    mo: ProductionAggregate;
    inventoryBySkuId: Map<string, InventoryAggregate>;
    sampleStatus: 'NONE' | 'PENDING' | 'READY';
}): ReadinessSnapshot {
    const hasBom = Array.isArray((params.mo as any).bom) && (params.mo as any).bom.length > 0;
    if (!hasBom) return { hasBom: false, missingMaterials: 0, sampleStatus: params.sampleStatus };

    let missingMaterials = 0;
    for (const line of (params.mo as any).bom || []) {
        const skuId = String(line?.skuId || '').trim();
        const required = Number(line?.requiredQty) || 0;
        if (!skuId || required <= 0) continue;
        const inv = params.inventoryBySkuId.get(skuId);
        const available = Number((inv as any)?.totalAvailable) || 0;
        if (available < required) missingMaterials++;
    }
    return { hasBom: true, missingMaterials, sampleStatus: params.sampleStatus };
}

function isReadyForProduction(snapshot: ReadinessSnapshot): boolean {
    if (!snapshot.hasBom) return false;
    if (snapshot.missingMaterials > 0) return false;
    if (snapshot.sampleStatus === 'PENDING') return false;
    return true;
}

// --- 🧥 甘特图组件 ---
const ProductionGanttView: React.FC<{
    onSelect: (id: string) => void;
    orders: ProductionAggregate[];
    previewSuggestions?: ApsRunResult['suggestions'];
    previewEnabled?: boolean;
}> = ({ onSelect, orders, previewSuggestions, previewEnabled }) => {
    const [machines, setMachines] = useState<WorkStationMachine[]>([]);
    const [ganttQuery, setGanttQuery] = useState('');
    
    useEffect(() => {
        productionService.listMachines().then((m) => setMachines(m));
    }, []);

    const visibleOrders = useMemo(() => {
        const q = ganttQuery.trim();
        if (!q) return orders;
        return rankQuickSearch(
            orders,
            q,
            (o) => `${o.id} ${o.master.productName} ${o.master.skuId} ${o.master.styleNo} ${o.master.customerName} ${(o as any).assignedMachineId || ''}`,
            { limit: orders.length }
        ).map((h) => h.item);
    }, [orders, ganttQuery]);

    const timeline = useMemo(() => {
        const start = new Date();
        const startDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));

        let maxEnd = startDay;
        for (const o of visibleOrders) {
            const end = o.master.scheduleEnd instanceof Date ? o.master.scheduleEnd : undefined;
            if (end && end.getTime() > maxEnd.getTime()) maxEnd = end;
        }
        if (previewEnabled && Array.isArray(previewSuggestions)) {
            for (const s of previewSuggestions) {
                const end = new Date(String(s.endDate || ''));
                if (!Number.isNaN(end.getTime()) && end.getTime() > maxEnd.getTime()) maxEnd = end;
            }
        }
        const daysCount = Math.max(14, Math.min(45, Math.ceil((maxEnd.getTime() - startDay.getTime()) / 86400000) + 3));
        return Array.from({ length: daysCount }).map((_, i) => new Date(startDay.getTime() + i * 86400000));
    }, [visibleOrders, previewEnabled, previewSuggestions]);

    return (
        <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[3rem] bg-white flex flex-col h-[700px]">
            <div className="p-6 bg-slate-950 border-b border-white/10">
                <div className="grid grid-cols-12 gap-4 items-end">
                    <div className="col-span-12 md:col-span-7">
                        <div className="text-[10px] font-black text-white/50 uppercase tracking-widest">Quick search (Gantt)</div>
                        <SearchInput
                            value={ganttQuery}
                            onChange={(e) => setGanttQuery(String((e.target as any).value || ''))}
                            className="mt-2"
                            placeholder="Search MO / product / machine…"
                        />
                    </div>
                    <div className="col-span-12 md:col-span-5 flex items-center justify-end gap-2">
                        <div className="text-[10px] font-mono text-white/40">
                            Showing {visibleOrders.length}/{orders.length}
                        </div>
                        {ganttQuery.trim() && (
                            <Button
                                variant="ghost"
                                className="h-10 px-3 rounded-2xl text-[10px] font-black uppercase text-white/70 hover:text-white"
                                onClick={() => setGanttQuery('')}
                            >
                                Clear
                            </Button>
                        )}
                    </div>
                </div>
            </div>
            <div className="flex bg-slate-900 text-white/50 border-b border-white/5 overflow-x-auto">
                <div className="w-64 flex-shrink-0 p-6 border-r border-white/10 font-black text-[10px] uppercase tracking-widest">产线 / 数字化机位</div>
                <div className="flex-1 flex min-w-[1200px]">
                    {timeline.map((d, i) => (
                        <div key={i} className="flex-1 text-center py-6 border-r border-white/5 min-w-[100px]">
                            <div className="text-[10px] font-black text-white">{d.getDate()}</div>
                            <div className="text-[8px] font-bold uppercase opacity-40">Day {i + 1}</div>
                        </div>
                    ))}
                </div>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar bg-slate-950">
                {machines.map(m => (
                    <div key={m.id} className="flex border-b border-white/5 min-h-[100px] hover:bg-white/5 transition-colors relative">
                        <div className="w-64 flex-shrink-0 p-6 border-r border-white/10 flex flex-col justify-center">
                            <div className="text-sm font-black text-white">{m.name}</div>
                            <div className="flex items-center gap-2 mt-2">
                                <div className={`w-1.5 h-1.5 rounded-full ${m.state === 'RUNNING' ? 'bg-emerald-500' : 'bg-amber-500'}`}></div>
                                <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">{m.state}</span>
                            </div>
                        </div>
                        <div className="flex-1 flex min-w-[1200px] relative">
                            {visibleOrders
                                .filter((o) => String((o as any).assignedMachineId || '').trim() === m.id)
                                .map((agg) => {
                                    if (!(agg.master.scheduleStart instanceof Date) || !(agg.master.scheduleEnd instanceof Date)) return null;
                                    const startIdx = Math.max(0, Math.floor((agg.master.scheduleStart.getTime() - timeline[0].getTime()) / 86400000));
                                    const duration = Math.max(1, Math.ceil((agg.master.scheduleEnd.getTime() - agg.master.scheduleStart.getTime()) / 86400000));
                                    return (
                                        <div
                                            key={agg.id}
                                            onClick={() => onSelect(agg.id)}
                                            className={`absolute h-16 top-1/2 -translate-y-1/2 rounded-2xl p-4 flex flex-col justify-center cursor-pointer hover:scale-[1.02] transition-all border-l-4 group ${
                                                String(agg.master.status || '').toUpperCase() === 'WIP' ? 'bg-indigo-600/20 border-indigo-500' : 'bg-slate-800 border-slate-600'
                                            }`}
                                            style={{
                                                left: `${(startIdx / timeline.length) * 100}%`,
                                                width: `${(duration / timeline.length) * 100}%`,
                                                minWidth: '120px',
                                            }}
                                        >
                                            <div className="text-[10px] font-black text-white truncate uppercase tracking-tighter">{agg.master.productName}</div>
                                            <div className="flex justify-between items-center mt-1.5">
                                                <span className="text-[8px] font-mono font-bold text-slate-500">
                                                    {toYmd(agg.master.scheduleStart)}→{toYmd(agg.master.scheduleEnd)}
                                                </span>
                                                <div className="flex gap-1">
                                                    <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]" />
                                                    {(agg as any).assignedWorkerId && <div className="w-2 h-2 rounded-full bg-indigo-500 shadow-[0_0_8px_#6366f1]" />}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}

                            {previewEnabled &&
                                Array.isArray(previewSuggestions) &&
                                previewSuggestions
                                    .filter((s) => String(s.assignedMachineId || '').trim() === m.id)
                                    .map((s) => {
                                        const start = new Date(String(s.startDate || ''));
                                        const end = new Date(String(s.endDate || ''));
                                        if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
                                        const startIdx = Math.max(0, Math.floor((start.getTime() - timeline[0].getTime()) / 86400000));
                                        const duration = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000));
                                        return (
                                            <div
                                                key={`preview-${s.moId}`}
                                                className="absolute h-14 top-1/2 -translate-y-1/2 rounded-2xl px-4 flex flex-col justify-center border border-amber-400/60 bg-amber-200/10 backdrop-blur cursor-default"
                                                style={{
                                                    left: `${(startIdx / timeline.length) * 100}%`,
                                                    width: `${(duration / timeline.length) * 100}%`,
                                                    minWidth: '120px',
                                                }}
                                                title={`Preview: ${s.moId} ${toYmd(s.startDate)}→${toYmd(s.endDate)}`}
                                            >
                                                <div className="text-[9px] font-black text-amber-200 truncate uppercase tracking-widest">PREVIEW</div>
                                                <div className="mt-0.5 text-[10px] font-black text-white truncate">{s.moId}</div>
                                            </div>
                                        );
                                    })}

                            {timeline.map((_, i) => <div key={i} className="flex-1 border-r border-white/5" />)}
                        </div>
                    </div>
                ))}
            </div>
        </Card>
    );
};

// --- 🏭 生产中心主入口 ---
export const ProductionView: React.FC<{ onNavigate?: (moduleId: string) => void }> = ({ onNavigate }) => {
    const toast = useToast();
    const { openFormModal, openNodeModal } = useModal();
    const [viewMode, setViewMode] = useState<'BOARD' | 'GANTT' | 'WORKCENTERS'>('BOARD');
    const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
    const [orders, setOrders] = useState<ProductionAggregate[]>([]);
    const [inventoryAll, setInventoryAll] = useState<InventoryAggregate[]>([]);
    const [apsRun, setApsRun] = useState<ApsRunResult | null>(null);
    const [apsStatus, setApsStatus] = useState<'IDLE' | 'RUNNING' | 'READY' | 'ADVISE_ONLY' | 'BLOCK' | 'ERROR'>('IDLE');
    const [apsMessage, setApsMessage] = useState<{ kind: 'INFO' | 'WARN' | 'ERROR'; text: string } | null>(null);
    const [apsPreviewEnabled, setApsPreviewEnabled] = useState(false);
    const [showApsNote, setShowApsNote] = useState(false);
    const [apsNoteDraft, setApsNoteDraft] = useState('');
    const [salesOrderOptions, setSalesOrderOptions] = useState<{ label: string; value: string }[]>([]);
    const [productSkuOptions, setProductSkuOptions] = useState<{ label: string; value: string }[]>([]);
    const [boardQuery, setBoardQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<'ALL' | 'CREATED' | 'SCHEDULED' | 'READY' | 'WIP' | 'PAUSED' | 'COMPLETED'>('ALL');
    const openBoardGuideModal = React.useCallback(() => {
        openNodeModal(({ close }) => (
            <div className="fixed inset-0 z-[260] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-6">
                <div className="w-full max-w-2xl bg-white rounded-[3rem] border border-slate-100 shadow-3xl overflow-hidden">
                    <div className="px-10 py-8 bg-slate-50 border-b border-slate-100 flex items-start justify-between gap-6">
                        <div>
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Production guide</div>
                            <div className="mt-2 text-2xl font-black text-slate-900">How to use Board + APS safely</div>
                        </div>
                        <Button variant="ghost" className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase" onClick={close}>
                            Close
                        </Button>
                    </div>
                    <div className="p-10 space-y-5">
                        <Card className="p-6 rounded-[2rem] bg-white border border-slate-100">
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Board</div>
                            <div className="mt-2 text-[11px] font-mono text-slate-700">
                                Use search + status filters to find MOs quickly. Click a card to open MO detail and execute: issue by lot → report → putaway.
                            </div>
                        </Card>
                        <Card className="p-6 rounded-[2rem] bg-white border border-slate-100">
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">APS</div>
                            <div className="mt-2 text-[11px] font-mono text-slate-700">
                                RUN APS generates schedule suggestions. COMMIT applies patches to eligible MOs.
                            </div>
                        </Card>
                        <Card className="p-6 rounded-[2rem] bg-white border border-slate-100">
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Freeze Window</div>
                            <div className="mt-2 text-[11px] font-mono text-slate-700">
                                If an MO is in-flight (issued/started/assigned), auto schedule patches are blocked/skipped and a governance ticket is created. This prevents unstable auto-collaboration.
                            </div>
                            <div className="mt-4 flex gap-2">
                                <Button
                                    variant="outline"
                                    className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                    onClick={() => {
                                        close();
                                        onNavigate?.('constitution');
                                    }}
                                >
                                    Open Constitution
                                </Button>
                                <Button
                                    className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-slate-900 text-white"
                                    onClick={() => {
                                        close();
                                        onNavigate?.('finance');
                                    }}
                                >
                                    Open Finance (Gov)
                                </Button>
                            </div>
                        </Card>
                    </div>
                </div>
            </div>
        ));
    }, [openNodeModal, onNavigate]);

    const filteredOrders = useMemo(() => {
        const list = orders
            .filter((o) => {
                if (statusFilter === 'ALL') return true;
                return String(o.master.status || '').toUpperCase() === statusFilter;
            });
        const q = boardQuery.trim();
        if (!q) return list;
        return rankQuickSearch(
            list,
            q,
            (o) => `${o.id} ${o.master.productName} ${o.master.skuId} ${o.master.styleNo} ${o.master.customerName}`,
            { limit: list.length }
        ).map((h) => h.item);
    }, [orders, boardQuery, statusFilter]);

    const kanban = useMemo(() => {
        const buckets: Record<string, ProductionAggregate[]> = {
            CREATED: [],
            SCHEDULED: [],
            READY: [],
            WIP: [],
            PAUSED: [],
            COMPLETED: [],
        };
        for (const o of filteredOrders) {
            const s = String(o.master.status || '').toUpperCase();
            if (buckets[s]) buckets[s].push(o);
            else buckets.CREATED.push(o);
        }
        const orderByDue = (a: ProductionAggregate, b: ProductionAggregate) =>
            new Date(a.master.dueDate).getTime() - new Date(b.master.dueDate).getTime();
        for (const k of Object.keys(buckets)) buckets[k].sort(orderByDue);
        return buckets;
    }, [filteredOrders]);

    const refresh = async () => {
        const [res, inv] = await Promise.all([productionService.listOrders(), inventoryRepo.findAll()]);
        setOrders(res);
        setInventoryAll(inv);
    };

    useEffect(() => { refresh(); }, []);

    const inventoryBySkuId = useMemo(() => {
        return new Map((inventoryAll || []).map((i) => [i.id, i]));
    }, [inventoryAll]);

    const apsSuggestedByMoId = useMemo(() => {
        const map = new Map<string, ApsRunResult['suggestions'][number]>();
        const list = apsRun?.suggestions || [];
        for (const s of list) map.set(String((s as any).moId || '').trim(), s as any);
        return map;
    }, [apsRun?.suggestions]);

    const sampleStatusByOrderId = useMemo(() => {
        const map = new Map<string, 'NONE' | 'PENDING' | 'READY'>();
        for (const mo of orders) {
            const orderId = String(mo.master.styleNo || '').trim();
            if (!orderId) continue;
            if (mo.master.orderType !== 'SAMPLE') continue;
            const prev = map.get(orderId) || 'NONE';
            const completed = String(mo.master.status || '').toUpperCase() === 'COMPLETED';
            if (completed) {
                map.set(orderId, 'READY');
                continue;
            }
            if (prev !== 'READY') map.set(orderId, 'PENDING');
        }
        return map;
    }, [orders]);

    useEffect(() => {
        const STORAGE_KEY = 'nexus:production:readySignalSent:v1';
        const raw = safeGetStorage(STORAGE_KEY).trim();
        let sent: Record<string, string> = {};
        try {
            sent = raw ? (JSON.parse(raw) as Record<string, string>) : {};
        } catch {
            sent = {};
        }

        const candidates = orders.filter((o) => {
            const s = String(o.master.status || '').toUpperCase();
            return s === 'CREATED' || s === 'SCHEDULED';
        });

        const newlyReady: ProductionAggregate[] = [];
        for (const mo of candidates) {
            const sampleStatus = (() => {
                const orderId = String(mo.master.styleNo || '').trim();
                if (!orderId) return 'NONE' as const;
                return sampleStatusByOrderId.get(orderId) || ('NONE' as const);
            })();
            const snap = computeReadinessSnapshot({ mo, inventoryBySkuId, sampleStatus });
            if (!isReadyForProduction(snap)) continue;
            if (sent[mo.id]) continue;
            newlyReady.push(mo);
        }
        if (newlyReady.length === 0) return;

        (async () => {
            const nowIso = new Date().toISOString();
            for (const mo of newlyReady) {
                try {
                    // Mark as READY so the production team can filter and start.
                    (mo.master as any).status = 'READY';
                    // eslint-disable-next-line no-await-in-loop
                    await productionService.saveAggregate(mo);
                    // eslint-disable-next-line no-await-in-loop
                    await causalEngine.publishState({
                        id: `MO-READY-${Date.now()}-${mo.id}`,
                        eventType: 'MoReadyForProduction@v1',
                        domainId: 'PRODUCTION',
                        traceToken: `TRC-PROD-${mo.id}`,
                        subjectId: mo.id,
                        decisionOutput: {
                            moId: mo.id,
                            skuId: mo.master.skuId,
                            dueDate: mo.master.dueDate?.toISOString?.() || '',
                            reason: 'BOM + materials (+sample) ready',
                        },
                        confidence: 1.0,
                        occurredOn: new Date(),
                        status: 'COMMITTED',
                    });
                    sent[mo.id] = nowIso;
                    toast.push({
                        title: 'Ready for production',
                        message: `${mo.id} is now READY (BOM/materials OK).`,
                        tone: 'success',
                        ttlMs: 6500,
                    });
                } catch (e: any) {
                    toast.push({
                        title: 'Ready signal failed',
                        message: e?.message || String(e),
                        tone: 'error',
                    });
                }
            }
            safeSetStorage(STORAGE_KEY, JSON.stringify(sent));
            await refresh();
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orders.length, inventoryAll.length]);

    useEffect(() => {
        // Options for Create MO form (real data, no placeholders).
        Promise.all([salesService.getCockpitView(), inventoryRepo.findAll()])
            .then(([sos, inv]) => {
                setSalesOrderOptions(
                    sos.map((so) => ({
                        label: `${so.id} - ${so.customer?.name || ''} - CNY ${Math.round(Number(so.financials?.totalAmount || 0)).toLocaleString()}`,
                        value: so.id,
                    }))
                );
                setProductSkuOptions(
                    inv
                        .filter((x: any) => String(x?.master?.category || '').toUpperCase() === 'PRODUCT')
                        .map((x: any) => ({ label: `${x.master.name} - ${x.id}`, value: x.id }))
                );
            })
            .catch(() => {
                setSalesOrderOptions([]);
                setProductSkuOptions([]);
            });
    }, []);

    // Cross-module handoff: Sales can set `nexus:focusOrderId` to jump directly into the related MO.
    useEffect(() => {
        const focusOrderId = String(getFocusContext().focusOrderId || '').trim();
        if (!focusOrderId) return;
        if (selectedOrderId) return;
        if (orders.length === 0) return;

        const related = orders
            .filter(o => String(o.master.styleNo || '').trim() === focusOrderId)
            .sort((a, b) => {
                // Prefer MASS over SAMPLE
                const ao = a.master.orderType === 'MASS' ? 0 : 1;
                const bo = b.master.orderType === 'MASS' ? 0 : 1;
                return ao - bo;
            })[0];

        if (related) {
            setSelectedOrderId(related.id);
            clearFocusContext(['focusOrderId']);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orders.length]);

    // Cross-module handoff: Global Search can set `focusMoId` to jump directly into an MO.
    useEffect(() => {
        const focusMoId = String((getFocusContext() as any).focusMoId || '').trim();
        if (!focusMoId) return;
        setViewMode('BOARD');
        setBoardQuery(focusMoId);
        setSelectedOrderId(focusMoId);
        clearFocusContext(['focusMoId']);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (selectedOrderId) {
        return <ProductionOrderDetail orderId={selectedOrderId} onBack={() => { setSelectedOrderId(null); refresh(); }} onNavigate={onNavigate} />;
    }

    return (
        <div className="space-y-10 animate-in fade-in pb-32 h-full flex flex-col">
            <header className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase italic leading-none">生产控制塔 (MOM)</h1>
                    <p className="text-slate-400 text-[10px] font-black mt-4 uppercase tracking-[0.4em] border-l-4 border-indigo-600 pl-6">
                        Advanced Scheduling | Resource Interlock
                    </p>
                </div>

                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-end">
                    <div className="flex gap-1 p-1.5 bg-slate-100 rounded-2xl shadow-inner">
                        <button onClick={() => setViewMode('BOARD')} className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${viewMode === 'BOARD' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'}`}>Board</button>
                        <button onClick={() => setViewMode('GANTT')} className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${viewMode === 'GANTT' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'}`}>Gantt</button>
                        <button onClick={() => setViewMode('WORKCENTERS')} className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${viewMode === 'WORKCENTERS' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'}`}>Work Centers</button>
                    </div>

                    <button
                        className="h-11 w-11 rounded-2xl border border-slate-200 bg-white text-slate-400 hover:text-slate-900 hover:border-slate-900 transition-colors font-black"
                        onClick={openBoardGuideModal}
                        title="Guide"
                    >
                        ?
                    </button>
                </div>
            </header>

            {/* Note: Create MO and guide overlays are hosted via global ModalProvider (single instance). */}
            {showApsNote && (
                <Card className="p-6 border border-slate-200 bg-white rounded-[2rem]">
                    <div className="flex items-start justify-between gap-6">
                        <div>
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Debug note (Extension)</div>
                            <div className="mt-1 text-xs text-slate-500 font-bold">Saved into `FinanceAggregate.acceptanceSuite` + replayable pulse.</div>
                        </div>
                        <div className="flex gap-2">
                            <Button
                                variant="outline"
                                className="h-9 px-4 rounded-xl text-[10px] font-black uppercase bg-white"
                                onClick={() => setShowApsNote(false)}
                            >
                                Hide
                            </Button>
                            <Button
                                className="h-9 px-4 rounded-xl text-[10px] font-black uppercase"
                                onClick={async () => {
                                    const traceToken = apsRun?.traceToken || `TRC-APS-ERROR-${Date.now()}`;
                                    const triggerEventId = apsRun?.runId ? `APS-${apsRun.runId}` : `APS-UNKNOWN-${Date.now()}`;
                                    await governanceNoteService.addDebugNote({
                                        triggerEventId,
                                        subjectId: 'APS',
                                        traceToken,
                                        note: apsNoteDraft,
                                    });
                                    setShowApsNote(false);
                                    setApsNoteDraft('');
                                }}
                            >
                                Save
                            </Button>
                        </div>
                    </div>
                    <textarea
                        value={apsNoteDraft}
                        onChange={(e) => setApsNoteDraft(e.target.value)}
                        className="mt-4 w-full min-h-[120px] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                    />
                </Card>
            )}

            {/* APS planning UI is embedded into the Gantt view (no separate header module). */}

            <main className="flex-1">
                {viewMode === 'WORKCENTERS' ? (
                    <WorkCenterManager onBack={() => setViewMode('BOARD')} />
                ) : viewMode === 'BOARD' ? (
                    <div className="space-y-8">
                        <Card className="p-6 rounded-[2.5rem] bg-white border border-slate-100 shadow-sm">
                            <div className="grid grid-cols-12 gap-4 items-end">
                                <div className="col-span-12 md:col-span-6">
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Search</div>
                                    <SearchInput value={boardQuery} onChange={(e) => setBoardQuery(String((e.target as any).value || ''))} className="mt-2" />
                                </div>
                                <div className="col-span-12 md:col-span-6 flex flex-wrap gap-2 justify-end">
                                    {(['ALL', 'CREATED', 'SCHEDULED', 'READY', 'WIP', 'PAUSED', 'COMPLETED'] as const).map((s) => (
                                        <button
                                            key={s}
                                            type="button"
                                            onClick={() => setStatusFilter(s)}
                                            className={`px-4 py-2 rounded-2xl text-[10px] font-black uppercase border transition-all ${
                                                statusFilter === s ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                                            }`}
                                        >
                                            {s}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="mt-4 text-[10px] font-mono text-slate-500">
                                Showing {filteredOrders.length} MOs. Click a card to open detail. APS commit may skip in-flight MOs due to Freeze Window.
                            </div>
                        </Card>

                        <div className="grid grid-cols-12 gap-6">
                            {(['CREATED', 'SCHEDULED', 'READY', 'WIP', 'PAUSED'] as const).map((col) => (
                                <div key={col} className="col-span-12 md:col-span-6 lg:col-span-4">
                                    <div className="mb-3 flex items-center justify-between px-2">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{col}</div>
                                        <Badge status={String(kanban[col].length)} size="sm" />
                                    </div>
                                    <div className="space-y-4">
                                        {col === 'CREATED' && (
                                            <Card
                                                onClick={() => {
                                                    openFormModal({
                                                        title: 'Create Production MO',
                                                        subtitle:
                                                            'Create a MASS MO in Production. Orders with missing materials/sample will be scheduled later by APS.',
                                                        fields: [
                                                            { name: 'orderId', label: 'Link Sales Order (optional)', type: 'select', options: salesOrderOptions },
                                                            { name: 'skuId', label: 'Product SKU (required)', type: 'select', required: true, options: productSkuOptions },
                                                            { name: 'qty', label: 'Planned qty', type: 'number', required: true, defaultValue: 100 },
                                                            {
                                                                name: 'dueDate',
                                                                label: 'Due date',
                                                                type: 'date',
                                                                required: true,
                                                                defaultValue: new Date(Date.now() + 86400000 * 14).toISOString().slice(0, 10),
                                                            },
                                                        ],
                                                        submitLabel: 'Create',
                                                        onSubmit: async (val) => {
                                                            const skuId = String(val.skuId || '').trim();
                                                            const orderId = String(val.orderId || '').trim();
                                                            const qty = Math.max(1, Math.floor(Number(val.qty || 0)));
                                                            const dueDateIso = String(val.dueDate || '').trim();
                                                            if (!skuId) return;
                                                            if (!dueDateIso) return;
                                                            const traceToken = orderId ? `TRC-SALES-${orderId}` : `TRC-PROD-${Date.now()}`;
                                                            await productionService.createMassMoManual({
                                                                orderId,
                                                                skuId,
                                                                plannedQty: qty,
                                                                dueDateIso,
                                                                traceTokenOverride: traceToken,
                                                                actor: 'SYSTEM',
                                                            } as any);
                                                            await refresh();
                                                        },
                                                    });
                                                }}
                                                className="p-6 rounded-[2.5rem] bg-slate-900 text-white border border-slate-900 shadow-xl cursor-pointer hover:shadow-2xl transition-all"
                                            >
                                                <div className="text-[10px] font-black uppercase tracking-widest text-white/60">Create</div>
                                                <div className="mt-2 text-2xl font-black tracking-tight">+ MO</div>
                                                <div className="mt-3 text-[11px] font-mono text-white/60">
                                                    Create a production order directly in the board.
                                                </div>
                                            </Card>
                                        )}
                                        {kanban[col].map((agg) => {
                                            const pct = Math.round((Number(agg.master.completedQty || 0) / Math.max(1, Number(agg.master.plannedQty || 0))) * 100);
                                            const workCenterId = String((agg as any).assignedWorkCenterId || '').trim();
                                            const machineId = String((agg as any).assignedMachineId || '').trim();
                                            const workerId = String((agg as any).assignedWorkerId || '').trim();
                                            const orderId = String(agg.master.styleNo || '').trim();
                                            const sampleStatus = orderId ? (sampleStatusByOrderId.get(orderId) || 'NONE') : 'NONE';
                                            const hasBom = Array.isArray((agg as any).bom) && (agg as any).bom.length > 0;
                                            let missingMaterials = 0;
                                            let totalMaterialLines = 0;
                                            if (hasBom) {
                                                for (const line of (agg as any).bom || []) {
                                                    const skuId = String(line?.skuId || '').trim();
                                                    const required = Number(line?.requiredQty) || 0;
                                                    if (!skuId || required <= 0) continue;
                                                    totalMaterialLines++;
                                                    const inv = inventoryBySkuId.get(skuId);
                                                    const available = Number((inv as any)?.totalAvailable) || 0;
                                                    if (available < required) missingMaterials++;
                                                }
                                            }
                                            const materialStatus =
                                                !hasBom ? 'UNKNOWN' : missingMaterials > 0 ? `SHORT ${missingMaterials}/${Math.max(1, totalMaterialLines)}` : 'OK';
                                            const scheduleStartIso = toYmd(agg.master.scheduleStart as any);
                                            const scheduleEndIso = toYmd(agg.master.scheduleEnd as any);
                                            const suggested = apsSuggestedByMoId.get(String(agg.id || '').trim());
                                            const sugStartIso = suggested ? toYmd((suggested as any).startDate) : '';
                                            const sugEndIso = suggested ? toYmd((suggested as any).endDate) : '';
                                            const hasSchedule = Boolean(scheduleStartIso && scheduleEndIso);
                                            const hasSuggestion = Boolean(sugStartIso && sugEndIso);
                                            const scheduleDiff = Boolean(
                                                hasSuggestion && (!hasSchedule || scheduleStartIso !== sugStartIso || scheduleEndIso !== sugEndIso)
                                            );
                                            return (
                                                <Card
                                                    key={agg.id}
                                                    onClick={() => setSelectedOrderId(agg.id)}
                                                    className="p-6 hover:shadow-2xl transition-all cursor-pointer border-slate-100 group relative overflow-hidden rounded-[2.5rem] bg-white"
                                                >
                                                    <div className="flex items-start justify-between gap-4">
                                                        <div className="flex items-center gap-3 min-w-0">
                                                            <div className="w-12 h-12 rounded-2xl overflow-hidden shadow-sm border border-slate-100 bg-slate-50 relative flex items-center justify-center">
                                                                <div className="text-slate-400 font-black text-lg">
                                                                    {String(agg.master.productName || agg.master.skuId || 'MO').trim().charAt(0).toUpperCase()}
                                                                </div>
                                                                {agg.master.thumbnail && (
                                                                    <img
                                                                        src={agg.master.thumbnail}
                                                                        className="w-full h-full object-cover absolute inset-0"
                                                                        onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                                                                    />
                                                                )}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <div className="text-sm font-black text-slate-900 truncate">{agg.master.productName}</div>
                                                                <div className="mt-1 text-[10px] font-mono text-slate-400 truncate">
                                                                    {agg.id} • SKU {agg.master.skuId}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <Badge status={agg.master.status} size="sm" />
                                                    </div>

                                                    <div className="mt-4">
                                                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                                                            <span>progress</span>
                                                            <span>{Math.floor(Number(agg.master.completedQty || 0))}/{Math.floor(Number(agg.master.plannedQty || 0))} ({pct}%)</span>
                                                        </div>
                                                        <div className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden">
                                                            <div className="h-full bg-indigo-600" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
                                                        </div>
                                                    </div>

                                                    <div className="mt-4 grid grid-cols-12 gap-2">
                                                        <div className="col-span-12">
                                                            <div className="text-[10px] font-mono text-slate-500">
                                                                due: {new Date(agg.master.dueDate).toISOString().slice(0, 10)}
                                                                {orderId ? ` • order: ${orderId}` : ''}
                                                            </div>
                                                        </div>
                                                        <div className="col-span-12 flex flex-wrap gap-2">
                                                            <span className="px-2 py-1 rounded-full bg-white border border-slate-200 text-[10px] font-mono text-slate-700">
                                                                SCH:{hasSchedule ? `${scheduleStartIso}→${scheduleEndIso}` : '—'}
                                                            </span>
                                                            {scheduleDiff && (
                                                                <span className="px-2 py-1 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-mono text-amber-800">
                                                                    SUG:{sugStartIso}→{sugEndIso}
                                                                </span>
                                                            )}
                                                            <span
                                                                className={`px-2 py-1 rounded-full border text-[10px] font-mono ${
                                                                    hasBom ? 'bg-emerald-50 border-emerald-100 text-emerald-800' : 'bg-rose-50 border-rose-100 text-rose-700'
                                                                }`}
                                                            >
                                                                BOM:{hasBom ? 'OK' : 'MISSING'}
                                                            </span>
                                                            <span
                                                                className={`px-2 py-1 rounded-full border text-[10px] font-mono ${
                                                                    materialStatus === 'OK'
                                                                        ? 'bg-emerald-50 border-emerald-100 text-emerald-800'
                                                                        : materialStatus.startsWith('SHORT')
                                                                          ? 'bg-amber-50 border-amber-100 text-amber-800'
                                                                          : 'bg-slate-50 border-slate-100 text-slate-600'
                                                                }`}
                                                            >
                                                                MAT:{materialStatus}
                                                            </span>
                                                            {orderId && (
                                                                <span
                                                                    className={`px-2 py-1 rounded-full border text-[10px] font-mono ${
                                                                        sampleStatus === 'READY'
                                                                            ? 'bg-emerald-50 border-emerald-100 text-emerald-800'
                                                                            : sampleStatus === 'PENDING'
                                                                              ? 'bg-amber-50 border-amber-100 text-amber-800'
                                                                              : 'bg-slate-50 border-slate-100 text-slate-600'
                                                                    }`}
                                                                >
                                                                    SAMPLE:{sampleStatus}
                                                                </span>
                                                            )}
                                                            {workCenterId && <span className="px-2 py-1 rounded-full bg-slate-50 border border-slate-100 text-[10px] font-mono text-slate-700">WC:{workCenterId}</span>}
                                                            {machineId && <span className="px-2 py-1 rounded-full bg-slate-50 border border-slate-100 text-[10px] font-mono text-slate-700">M:{machineId}</span>}
                                                            {workerId && <span className="px-2 py-1 rounded-full bg-slate-50 border border-slate-100 text-[10px] font-mono text-slate-700">W:{workerId}</span>}
                                                        </div>
                                                    </div>
                                                </Card>
                                            );
                                        })}
                                        {kanban[col].length === 0 && (
                                            <Card className="p-6 rounded-[2.5rem] bg-white border border-dashed border-slate-200 shadow-sm">
                                                <div className="text-[11px] font-mono text-slate-400">No MOs in this lane.</div>
                                            </Card>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>

                        {(statusFilter === 'ALL' || statusFilter === 'COMPLETED') && kanban.COMPLETED.length > 0 && (
                            <Card className="p-8 rounded-[2.5rem] bg-white border border-slate-100 shadow-sm">
                                <div className="flex items-center justify-between">
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">COMPLETED</div>
                                    <Badge status={String(kanban.COMPLETED.length)} size="sm" />
                                </div>
                                <div className="mt-4 grid grid-cols-12 gap-3">
                                    {kanban.COMPLETED.slice(0, 12).map((agg) => (
                                        <button
                                            key={agg.id}
                                            type="button"
                                            onClick={() => setSelectedOrderId(agg.id)}
                                            className="col-span-12 md:col-span-6 lg:col-span-4 p-4 rounded-2xl bg-slate-50 border border-slate-100 text-left hover:bg-white transition-all"
                                        >
                                            <div className="text-[11px] font-black text-slate-900 truncate">{agg.master.productName}</div>
                                            <div className="mt-1 text-[10px] font-mono text-slate-500 truncate">{agg.id}</div>
                                        </button>
                                    ))}
                                </div>
                            </Card>
                        )}
                    </div>
                ) : (
                    <div className="space-y-6">
                        <Card className="p-6 rounded-[2.5rem] bg-white border border-slate-100 shadow-sm">
                            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                                <div className="min-w-0">
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">APS Planner (in Gantt)</div>
                                    <div className="mt-2 flex items-center gap-2">
                                        <Badge status={String(apsRun?.gateMode || apsStatus)} size="sm" />
                                        {apsRun?.traceToken && (
                                            <div className="text-[10px] font-mono text-slate-400 truncate max-w-[360px]">{apsRun.traceToken}</div>
                                        )}
                                    </div>
                                    {apsMessage?.text && (
                                        <div className={`mt-2 text-[11px] font-mono break-words ${
                                            apsMessage.kind === 'ERROR'
                                                ? 'text-rose-600'
                                                : apsMessage.kind === 'WARN'
                                                  ? 'text-amber-700'
                                                  : 'text-slate-600'
                                        }`}>
                                            {apsMessage.text}
                                        </div>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2 justify-end">
                                    <Button
                                        variant="outline"
                                        className="h-11 px-5 rounded-2xl text-[10px] font-black uppercase bg-white"
                                        disabled={apsStatus === 'RUNNING'}
                                        onClick={async () => {
                                            setApsMessage(null);
                                            setApsStatus('RUNNING');
                                            try {
                                                const res = await apsService.runAps();
                                                setApsRun(res);
                                                if (res.gateMode === 'BLOCK') setApsStatus('BLOCK');
                                                else if (res.gateMode === 'ADVISE_ONLY') setApsStatus('ADVISE_ONLY');
                                                else setApsStatus('READY');
                                                if (res.gateMode === 'BLOCK') setApsMessage({ kind: 'ERROR', text: res.gateReason || 'Blocked by gate.' });
                                                else if (res.gateMode === 'ADVISE_ONLY') setApsMessage({ kind: 'WARN', text: res.gateReason || 'Advisory plan.' });
                                                else setApsMessage({ kind: 'INFO', text: res.suggestions.length > 0 ? `Plan ready (${res.suggestions.length} suggestions).` : 'No schedule changes suggested.' });
                                                setApsPreviewEnabled(true);
                                                toast.push({
                                                    title: 'APS plan generated',
                                                    message: res.gateReason || (res.suggestions.length > 0 ? `Suggestions: ${res.suggestions.length}` : 'No changes suggested.'),
                                                    tone: res.gateMode === 'BLOCK' ? 'error' : res.gateMode === 'ADVISE_ONLY' ? 'warning' : 'success',
                                                });
                                            } catch (e: any) {
                                                setApsMessage({ kind: 'ERROR', text: e?.message || 'Unknown error' });
                                                setApsStatus('ERROR');
                                                toast.push({ title: 'APS run failed', message: e?.message || 'Unknown error', tone: 'error' });
                                            }
                                        }}
                                    >
                                        Run
                                    </Button>
                                    <Button
                                        className="h-11 px-5 rounded-2xl text-[10px] font-black uppercase"
                                        disabled={!apsRun || apsRun.suggestions.length === 0 || apsStatus === 'RUNNING'}
                                        onClick={async () => {
                                            if (!apsRun) return;
                                            setApsMessage(null);
                                            setApsStatus('RUNNING');
                                            try {
                                                await iamService.assertPermission({
                                                    permission: 'PRODUCTION_SCHEDULE',
                                                    traceToken: apsRun.traceToken,
                                                    subjectId: 'APS_COMMIT',
                                                    decisionOutput: { action: 'COMMIT_SCHEDULE', suggestionCount: apsRun.suggestions.length },
                                                });
                                                const res = await apsService.commitSchedule({ traceToken: apsRun.traceToken, suggestions: apsRun.suggestions });
                                                if (res.status === 'APPLIED') {
                                                    await refresh();
                                                    setApsStatus('READY');
                                                    setApsMessage({ kind: 'INFO', text: res.message || 'Schedule committed.' });
                                                    toast.push({ title: 'Schedule updated', message: res.message || 'Committed.', tone: 'success' });
                                                } else if (res.status === 'ARBITRATION_REQUIRED') {
                                                    setApsStatus('ADVISE_ONLY');
                                                    setApsMessage({ kind: 'WARN', text: res.message || 'Arbitration required.' });
                                                    toast.push({ title: 'Commit requires review', message: res.message || 'Arbitration required.', tone: 'warning' });
                                                } else {
                                                    setApsStatus('BLOCK');
                                                    setApsMessage({ kind: 'ERROR', text: res.message || 'Blocked.' });
                                                    toast.push({ title: 'Commit blocked', message: res.message || 'Blocked.', tone: 'error' });
                                                }
                                            } catch (e: any) {
                                                setApsMessage({ kind: 'ERROR', text: e?.message || 'Unknown error' });
                                                setApsStatus('ERROR');
                                                toast.push({ title: 'Commit failed', message: e?.message || 'Unknown error', tone: 'error' });
                                            }
                                        }}
                                    >
                                        Commit
                                    </Button>
                                    <Button
                                        variant="outline"
                                        className="h-11 px-5 rounded-2xl text-[10px] font-black uppercase bg-white"
                                        disabled={!apsRun}
                                        onClick={() => setApsPreviewEnabled((v) => !v)}
                                    >
                                        {apsPreviewEnabled ? 'Hide preview' : 'Show preview'}
                                    </Button>
                                    <button
                                        className="h-11 w-11 rounded-2xl border border-slate-200 bg-white text-slate-400 hover:text-rose-700 hover:border-rose-300 transition-colors font-black"
                                        onClick={() => {
                                            setApsRun(null);
                                            setApsStatus('IDLE');
                                            setApsMessage(null);
                                            setApsPreviewEnabled(false);
                                        }}
                                        title="Clear"
                                    >
                                        ✕
                                    </button>
                                </div>
                            </div>

                            {apsRun?.noBomMoIds && apsRun.noBomMoIds.length > 0 && (
                                <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                                    <div className="text-[10px] font-black uppercase tracking-widest text-amber-700">Missing BOM</div>
                                    <div className="mt-3 flex flex-wrap gap-2">
                                        {apsRun.noBomMoIds.slice(0, 10).map((moId) => (
                                            <button
                                                key={moId}
                                                className="px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white border border-amber-200 text-amber-800 hover:bg-amber-100 transition-colors"
                                                onClick={() => {
                                                    setViewMode('BOARD');
                                                    setStatusFilter('ALL');
                                                    setBoardQuery(moId);
                                                }}
                                            >
                                                Focus {moId}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </Card>

                        <ProductionGanttView
                            onSelect={setSelectedOrderId}
                            orders={orders}
                            previewSuggestions={apsRun?.suggestions}
                            previewEnabled={apsPreviewEnabled}
                        />
                    </div>
                )}
            </main>
            <AIInsightBadge text="Titans 排产建议：当前已实装‘人员技能匹配互锁’。系统会自动检测指派工人的‘平缝技艺’等级，若等级低于款式复杂度，系统将在完工汇报时自动标记为‘高风险质量节点’。" />
        </div>
    );
};

export const productionPlugin: PluginDefinition = {
    id: 'production',
    name: '生产排产 (MOM)',
    version: '42.0.1',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>,
    component: ProductionView
};
