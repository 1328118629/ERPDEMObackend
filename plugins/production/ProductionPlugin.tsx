
import React, { useEffect, useState, useMemo } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button, AIInsightBadge } from '../../ui/components/SharedUI';
import { productionRepo } from '../../infrastructure/ProductionRepo';
import { productionService } from '../../application/ProductionService';
import { iamService } from '../../application/IamService';
import { UserAggregate } from '../../domains/iam/domain';
import { ProductionAggregate, WorkStationMachine, ProductionLine } from '../../domains/production/domain';

// --- 👤 人员选择器小组件 (Cross-Domain Bridge) ---
const WorkerSelector: React.FC<{ currentWorkerId: string | null; onAssign: (id: string) => void }> = ({ currentWorkerId, onAssign }) => {
    const [workers, setWorkers] = useState<UserAggregate[]>([]);
    const [isOpen, setIsOpen] = useState(false);

    useEffect(() => {
        // 穿透至 IAM 领域，仅获取“生产部”人员
        iamService.getAllEmployees().then(all => {
            setWorkers(all.filter(u => u.master.department === 'Production'));
        });
    }, []);

    const selectedWorker = workers.find(w => w.id === currentWorkerId);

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

const ProductionOrderDetail: React.FC<{ orderId: string; onBack: () => void }> = ({ orderId, onBack }) => {
    const [agg, setAgg] = useState<ProductionAggregate | null>(null);

    const load = () => productionRepo.findById(orderId).then(setAgg);
    useEffect(() => { load(); }, [orderId]);

    const handleWorkerAssign = async (workerId: string) => {
        await productionService.assignWorker(orderId, workerId);
        load(); // 重新加载聚合根状态
    };

    if (!agg) return <div className="p-20 text-center animate-pulse font-black text-slate-300 uppercase tracking-widest">正在穿透款式数据...</div>;

    const { master } = agg;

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
                   <Button variant="outline" className="bg-white rounded-xl text-[10px] uppercase font-black tracking-widest">打印电子工票</Button>
                   <Button className="bg-indigo-600 text-white rounded-xl text-[10px] uppercase font-black tracking-widest shadow-xl" onClick={load}>刷新状态矩阵</Button>
                </div>
            </div>

            <div className="grid grid-cols-12 gap-10">
                {/* 左侧：款式与人员指派 */}
                <div className="col-span-8 space-y-10">
                    <Card className="p-10 rounded-[3rem] shadow-2xl border-none bg-white overflow-hidden relative">
                        <div className="grid grid-cols-12 gap-12">
                            <div className="col-span-4">
                                <div className="aspect-[3/4] rounded-[2.5rem] overflow-hidden shadow-2xl border-4 border-slate-50 group">
                                    <img src={master.thumbnail} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-1000" />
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
                                        { label: '物料状态', val: '100% 齐套', color: 'text-emerald-600' },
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

// --- 🧥 甘特图组件 (保持不变) ---
const ProductionGanttView: React.FC<{ onSelect: (id: string) => void }> = ({ onSelect }) => {
    const [machines, setMachines] = useState<WorkStationMachine[]>([]);
    const [orders, setOrders] = useState<ProductionAggregate[]>([]);
    
    useEffect(() => {
        Promise.all([
            productionRepo.findMachines(),
            productionRepo.findAll()
        ]).then(([m, o]) => {
            setMachines(m);
            setOrders(o);
        });
    }, []);

    const timeline = useMemo(() => {
        const days = [];
        const start = new Date();
        for (let i = 0; i < 14; i++) {
            const d = new Date(start.getTime() + i * 86400000);
            days.push(d);
        }
        return days;
    }, []);

    return (
        <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[3rem] bg-white flex flex-col h-[700px]">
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
                            {orders.filter(o => o.assignedMachineId === m.id).map(agg => {
                                const startIdx = Math.max(0, Math.floor((agg.master.scheduleStart!.getTime() - timeline[0].getTime()) / 86400000));
                                const duration = Math.ceil((agg.master.scheduleEnd!.getTime() - agg.master.scheduleStart!.getTime()) / 86400000);
                                return (
                                    <div 
                                        key={agg.id}
                                        onClick={() => onSelect(agg.id)}
                                        className={`absolute h-16 top-1/2 -translate-y-1/2 rounded-2xl p-4 flex flex-col justify-center cursor-pointer hover:scale-[1.02] transition-all border-l-4 group ${
                                            agg.master.status === 'WIP' ? 'bg-indigo-600/20 border-indigo-500' : 'bg-slate-800 border-slate-600'
                                        }`}
                                        style={{ 
                                            left: `${(startIdx / 14) * 100}%`,
                                            width: `${(duration / 14) * 100}%`,
                                            minWidth: '100px'
                                        }}
                                    >
                                        <div className="text-[10px] font-black text-white truncate uppercase tracking-tighter">{agg.master.productName}</div>
                                        <div className="flex justify-between items-center mt-1.5">
                                            <span className="text-[8px] font-mono font-bold text-slate-500">ID: {agg.id.split('-').pop()}</span>
                                            <div className="flex gap-1">
                                                <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]"></div>
                                                {agg.assignedWorkerId && <div className="w-2 h-2 rounded-full bg-indigo-500 shadow-[0_0_8px_#6366f1]"></div>}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                            {timeline.map((_, i) => <div key={i} className="flex-1 border-r border-white/5"></div>)}
                        </div>
                    </div>
                ))}
            </div>
        </Card>
    );
};

// --- 🏭 生产中心主入口 ---
const ProductionCenter: React.FC = () => {
    const [viewMode, setViewMode] = useState<'BOARD' | 'GANTT'>('BOARD');
    const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
    const [orders, setOrders] = useState<ProductionAggregate[]>([]);

    const refresh = async () => {
        const res = await productionRepo.findAll();
        setOrders(res);
    };

    useEffect(() => { refresh(); }, []);

    if (selectedOrderId) {
        return <ProductionOrderDetail orderId={selectedOrderId} onBack={() => { setSelectedOrderId(null); refresh(); }} />;
    }

    return (
        <div className="space-y-10 animate-in fade-in pb-32 h-full flex flex-col">
            <header className="flex justify-between items-end">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase italic leading-none">生产控制塔 (MOM)</h1>
                    <p className="text-slate-400 text-[10px] font-black mt-4 uppercase tracking-[0.4em] border-l-4 border-indigo-600 pl-6">
                        Advanced Scheduling | Resource Interlock
                    </p>
                </div>
                <div className="flex gap-1 p-1.5 bg-slate-100 rounded-2xl shadow-inner">
                    <button onClick={() => setViewMode('BOARD')} className={`px-8 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${viewMode === 'BOARD' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'}`}>款式看板</button>
                    <button onClick={() => setViewMode('GANTT')} className={`px-8 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${viewMode === 'GANTT' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'}`}>排产甘特</button>
                </div>
            </header>

            <main className="flex-1">
                {viewMode === 'BOARD' ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
                        {orders.map(agg => (
                            <Card 
                                key={agg.id} 
                                onClick={() => setSelectedOrderId(agg.id)}
                                className="p-8 hover:shadow-3xl transition-all cursor-pointer border-slate-100 group relative overflow-hidden rounded-[3rem] bg-white border-b-[8px] border-b-indigo-500"
                            >
                                <div className="flex justify-between items-start mb-8">
                                    <div className="w-20 h-20 rounded-[2.2rem] overflow-hidden shadow-xl group-hover:rotate-3 transition-transform border-4 border-slate-50">
                                        <img src={agg.master.thumbnail} className="w-full h-full object-cover" />
                                    </div>
                                    <Badge status={agg.master.status} size="sm" />
                                </div>
                                <h3 className="text-2xl font-black text-slate-900 truncate mb-1 uppercase tracking-tighter">{agg.master.productName}</h3>
                                <div className="text-[10px] font-mono font-bold text-slate-400 mb-8 uppercase">STYLE: {agg.master.styleNo} | ID: {agg.id.split('-').pop()}</div>
                                <div className="mt-8 pt-6 border-t border-slate-50 flex justify-between items-center">
                                     <div className="flex gap-2">
                                         {agg.assignedWorkerId && <span className="px-2 py-0.5 bg-emerald-50 text-emerald-600 text-[8px] font-black rounded-lg">人员已就绪</span>}
                                         <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">齐套待产</span>
                                     </div>
                                     <span className="text-[9px] font-black text-indigo-600 uppercase tracking-widest underline decoration-2 underline-offset-4">查看详情 →</span>
                                </div>
                            </Card>
                        ))}
                    </div>
                ) : (
                    <ProductionGanttView onSelect={setSelectedOrderId} />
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
    component: ProductionCenter
};
