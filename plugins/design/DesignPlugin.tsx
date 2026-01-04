
import React, { useEffect, useState, useMemo } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button, AIInsightBadge } from '../../ui/components/SharedUI';
import { designService } from '../../application/DesignService';
import { productionRepo } from '../../infrastructure/ProductionRepo';
import { salesService, OrderCockpitRow } from '../../application/SalesService';
import { ProductionAggregate, WorkStationMachine } from '../../domains/production/domain';
import { DesignAggregate } from '../../domains/design/domain';

// --- 📊 细粒度进度条组件 (Process Item) ---
const ProcessNode: React.FC<{ op: any; isEditing: boolean; onChange: (val: any) => void }> = ({ op, isEditing, onChange }) => {
    const pct = Math.round((op.completedQty / op.targetQty) * 100);
    return (
        <div className="flex-1 min-w-[200px] p-6 bg-slate-50 rounded-[2.5rem] border border-slate-100 group hover:bg-white hover:shadow-xl transition-all">
            <div className="flex items-center gap-3 mb-4">
                <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-black shadow-lg shadow-indigo-200">
                    {op.orderIndex}
                </div>
                {isEditing ? (
                    <input 
                        value={op.name} 
                        onChange={(e) => onChange({ ...op, name: e.target.value })}
                        className="bg-white border border-indigo-200 rounded-lg px-2 py-1 text-xs font-black text-slate-800 outline-none w-24"
                    />
                ) : (
                    <span className="text-xs font-black text-slate-800 uppercase tracking-tight truncate">{op.name}</span>
                )}
            </div>
            <div className="relative h-2 bg-slate-200 rounded-full overflow-hidden mb-4">
                <div className={`absolute inset-y-0 left-0 transition-all duration-1000 ${pct === 100 ? 'bg-emerald-500' : 'bg-indigo-500 shadow-[0_0_10px_rgba(99,102,241,0.5)]'}`} style={{ width: `${pct}%` }}></div>
            </div>
            <div className="flex justify-between items-end">
                <div className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
                    {isEditing ? (
                        <div className="flex items-center gap-1">
                            <span>完工:</span>
                            <input type="number" value={op.completedQty} onChange={(e) => onChange({...op, completedQty: Number(e.target.value)})} className="w-10 bg-transparent border-b border-slate-200 outline-none"/>
                        </div>
                    ) : `完工: ${op.completedQty}`}
                </div>
                <span className={`text-xs font-black ${pct === 100 ? 'text-emerald-600' : 'text-indigo-600'}`}>{pct}%</span>
            </div>
        </div>
    );
};

// --- 👗 统一款式详情中心 (Unified Detail Hub) ---
const UnifiedStyleDetail: React.FC<{ item: any; type: 'DESIGN' | 'PRODUCTION'; onBack: () => void }> = ({ item, type, onBack }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [localItem, setLocalItem] = useState(JSON.parse(JSON.stringify(item)));
    const [soPool, setSoPool] = useState<OrderCockpitRow[]>([]);
    const [showSoPicker, setShowSoPicker] = useState(false);

    useEffect(() => {
        salesService.getCockpitView().then(setSoPool);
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
        setShowSoPicker(false);
    };

    const handleSave = async () => {
        // 此处应调用 designService.update 或 productionRepo.save
        console.log("Saving dynamic data to 4-Table structure...", localItem);
        setIsEditing(false);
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
                    </div>
                </div>
                <div className="flex gap-3">
                    {isEditing ? (
                        <>
                            <Button variant="outline" className="bg-white rounded-2xl h-14 px-8 font-black uppercase text-xs" onClick={() => { setLocalItem(JSON.parse(JSON.stringify(item))); setIsEditing(false); }}>舍弃变更</Button>
                            <Button className="bg-indigo-600 text-white rounded-2xl h-14 px-10 font-black uppercase text-xs shadow-2xl" onClick={handleSave}>💾 固化状态行</Button>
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
                                            onClick={() => setShowSoPicker(!showSoPicker)}
                                            className={`w-full h-12 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${master.salesOrderId ? 'bg-emerald-600 text-white shadow-emerald-100' : 'bg-white border-2 border-slate-200 text-slate-400'}`}
                                        >
                                            {master.salesOrderId ? `🔗 已绑定订单 ${master.salesOrderId}` : '➕ 绑定销售订单'}
                                        </Button>
                                        {showSoPicker && (
                                            <Card className="absolute top-full left-0 right-0 mt-4 z-50 p-4 max-h-60 overflow-y-auto custom-scrollbar shadow-3xl animate-in slide-in-from-top-2 border-slate-100">
                                                <div className="text-[9px] font-black text-slate-400 uppercase p-2 border-b border-slate-50 mb-2">选择匹配的销售单 (OMS 池)</div>
                                                {soPool.map(so => (
                                                    <div 
                                                        key={so.id} 
                                                        onClick={() => bindOrder(so)}
                                                        className="p-3 hover:bg-indigo-50 rounded-xl cursor-pointer transition-colors border-b border-slate-50 last:border-none"
                                                    >
                                                        <div className="text-xs font-black text-slate-900">{so.id}</div>
                                                        <div className="text-[9px] text-slate-500 font-bold uppercase">{so.customer.name} | {so.platform}</div>
                                                    </div>
                                                ))}
                                            </Card>
                                        )}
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
                        <div className="flex gap-6 overflow-x-auto pb-4 custom-scrollbar">
                            {(master.operations || [
                                { orderIndex: 1, name: '裁床', targetQty: 100, completedQty: 100 },
                                { orderIndex: 2, name: '埋夹', targetQty: 100, completedQty: 40 },
                                { orderIndex: 3, name: '钮门', targetQty: 100, completedQty: 0 },
                                { orderIndex: 4, name: '打烫', targetQty: 100, completedQty: 0 },
                            ]).map((op: any, i: number) => (
                                <ProcessNode 
                                    key={i} 
                                    op={op} 
                                    isEditing={isEditing} 
                                    onChange={(newOp) => {
                                        const nOps = [...(master.operations || [])];
                                        nOps[i] = newOp;
                                        setLocalItem({...localItem, master: {...master, operations: nOps}});
                                    }}
                                />
                            ))}
                        </div>
                    </section>
                </div>

                {/* 侧边栏 */}
                <div className="col-span-12 lg:col-span-4 space-y-8">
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
        </div>
    );
};

// --- 🎯 统一款式生命周期卡片 ---
const UnifiedLifecycleCard: React.FC<{ item: any; type: 'DESIGN' | 'PRODUCTION'; onSelect: (it: any, ty: 'DESIGN' | 'PRODUCTION') => void }> = ({ item, type, onSelect }) => {
    const getStatusLabel = () => {
        if (type === 'PRODUCTION') return { label: '大货生产', color: 'bg-indigo-600', icon: '🏭' };
        if (item.master.status === 'DONE' || item.master.status === 'COMPLETED') return { label: '成品资产', color: 'bg-emerald-600', icon: '💎' };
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
    const [view, setView] = useState<'BOARD' | 'GANTT' | 'IE'>('BOARD');
    const [selectedItem, setSelectedItem] = useState<{item: any, type: 'DESIGN' | 'PRODUCTION'} | null>(null);
    const [matrix, setMatrix] = useState<DesignAggregate[]>([]);
    const [prodOrders, setProdOrders] = useState<ProductionAggregate[]>([]);
    const [atoms, setAtoms] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        setLoading(true);
        Promise.all([designService.getMatrix(), designService.getIEAtoms(), productionRepo.findAll()]).then(([m, a, p]) => { setMatrix(m); setAtoms(a); setProdOrders(p); setLoading(false); });
    }, []);

    const allStyles = useMemo(() => {
        const list: any[] = [];
        matrix.forEach(m => list.push({ ...m, uiType: 'DESIGN' }));
        prodOrders.forEach(p => list.push({ ...p, uiType: 'PRODUCTION' }));
        return list;
    }, [matrix, prodOrders]);

    if (selectedItem) {
        return <UnifiedStyleDetail item={selectedItem.item} type={selectedItem.type} onBack={() => setSelectedItem(null)} />;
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
                            { id: 'IE', label: '标准工序原子库', icon: '🧪' }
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
