
import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button, AIInsightBadge } from '../../ui/components/SharedUI';
import { projectService } from '../../application/ProjectService';
import { ProjectAggregate, StrategicAdvice, WorkflowNode, DeliveryMilestone } from '../../domains/project/domain';

// ============================================================================
// ⏱️ 全生命周期图谱 (C2C Pulse)
// ============================================================================
const C2CPulseWidget: React.FC<{ milestones: DeliveryMilestone[] }> = ({ milestones }) => (
    <div className="space-y-6">
        <div className="flex justify-between items-center px-4">
            <h4 className="text-[11px] font-black text-slate-800 uppercase tracking-[0.3em]">商流与资金流全脉络 (Cash-to-Cash Pulse)</h4>
            <div className="flex gap-4">
                <span className="flex items-center gap-1.5 text-[9px] font-bold text-indigo-500"><span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span> 商业/财务</span>
                <span className="flex items-center gap-1.5 text-[9px] font-bold text-emerald-500"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> 物理交付</span>
            </div>
        </div>
        <div className="relative pt-4 pb-2 px-10">
            <div className="absolute top-[3.25rem] left-14 right-14 h-0.5 bg-slate-100"></div>
            <div className="flex justify-between relative z-10">
                {milestones.map((m, i) => {
                    const isDone = m.actualDate !== null;
                    const isFinance = m.stage === 'COMMERCIAL' || m.stage === 'FINANCE';
                    const isDelayed = !isDone && m.estimatedDate > m.plannedDate;
                    
                    return (
                        <div key={i} className="flex flex-col items-center w-24">
                            <div className={`w-10 h-10 rounded-2xl border-4 flex items-center justify-center transition-all ${
                                isDone ? 'bg-slate-900 border-slate-200 text-white' : 
                                isDelayed ? 'bg-rose-500 border-rose-100 text-white animate-pulse' :
                                isFinance ? 'bg-indigo-50 border-indigo-100 text-indigo-600' : 'bg-white border-slate-100 text-slate-300'
                            }`}>
                                <span className="text-[10px] font-black">{i + 1}</span>
                            </div>
                            <div className="mt-4 text-center">
                                <div className="text-[10px] font-black text-slate-800 uppercase tracking-tighter truncate w-full">{m.label}</div>
                                <div className={`text-[8px] font-bold mt-1 ${isDelayed ? 'text-rose-500' : 'text-slate-400'}`}>
                                    {isDone ? `实: ${m.actualDate?.toLocaleDateString().slice(5)}` : `预: ${m.estimatedDate.toLocaleDateString().slice(5)}`}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    </div>
);

// ============================================================================
// ⚖️ 商业契约卡片 (The Start)
// ============================================================================
const LegalContractCard: React.FC<{ project: ProjectAggregate }> = ({ project }) => {
    if (!project.contract) return null;
    const c = project.contract;
    return (
        <Card className="p-8 bg-white border-slate-100 rounded-[2.5rem] shadow-xl relative overflow-hidden group">
            <div className="absolute right-0 top-0 p-8 opacity-[0.03] text-8xl font-black italic text-slate-900 leading-none">START</div>
            <div className="flex justify-between items-center mb-6">
                <Badge status="SIGNED" size="sm" />
                <span className="text-[10px] font-mono text-slate-400">#{c.contractNo}</span>
            </div>
            <h4 className="text-xl font-black text-slate-900 mb-6 uppercase tracking-tight">商流契约起点</h4>
            <div className="space-y-4">
                <div className="flex justify-between items-end border-b border-slate-50 pb-3">
                    <span className="text-[9px] font-black text-slate-400 uppercase">合同总额</span>
                    <span className="text-lg font-black text-slate-900">¥{c.totalValue.toLocaleString()}</span>
                </div>
                <div className="flex justify-between items-end border-b border-slate-50 pb-3">
                    <span className="text-[9px] font-black text-slate-400 uppercase">交期红线</span>
                    <span className="text-sm font-black text-rose-600">{c.deliveryDeadline.toLocaleDateString()}</span>
                </div>
                <div className="pt-2">
                    <div className="text-[9px] font-black text-slate-400 uppercase mb-2">签署生效日</div>
                    <div className="text-xs font-bold text-slate-700">{c.signedAt.toLocaleDateString()}</div>
                </div>
            </div>
        </Card>
    );
};

// ============================================================================
// 💰 货款结算卡片 (The End)
// ============================================================================
const FinancialSettlementCard: React.FC<{ project: ProjectAggregate }> = ({ project }) => {
    if (!project.settlement) return null;
    const s = project.settlement;
    const progress = (s.receivedAmount / s.invoicedAmount) * 100;
    return (
        <Card className="p-8 bg-slate-900 text-white rounded-[2.5rem] shadow-2xl relative overflow-hidden group">
            <div className="absolute -left-6 -bottom-6 text-8xl opacity-10 font-black group-hover:rotate-6 transition-transform leading-none">CASH</div>
            <h4 className="text-xl font-black mb-6 uppercase tracking-tight">业务资金终点</h4>
            <div className="space-y-6 relative z-10">
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <div className="text-[9px] text-white/40 uppercase font-black">应收总额</div>
                        <div className="text-lg font-black italic">¥{s.invoicedAmount.toLocaleString()}</div>
                    </div>
                    <div className="text-right">
                        <div className="text-[9px] text-emerald-400 uppercase font-black">实收金额</div>
                        <div className="text-lg font-black text-emerald-400">¥{s.receivedAmount.toLocaleString()}</div>
                    </div>
                </div>
                <div>
                    <div className="flex justify-between text-[10px] font-black uppercase mb-2">
                        <span className="text-white/40">回款进度</span>
                        <span className="text-emerald-400">{progress.toFixed(1)}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-500 rounded-full transition-all duration-1000" style={{ width: `${progress}%` }}></div>
                    </div>
                </div>
                <Button className="w-full mt-4 h-12 bg-white/10 hover:bg-white/20 border border-white/10 rounded-xl text-[9px] font-black uppercase tracking-widest">
                    📑 钻取财务明细流水
                </Button>
            </div>
        </Card>
    );
};

const ProjectControlView: React.FC = () => {
    const [projects, setProjects] = useState<ProjectAggregate[]>([]);
    const [activePrjId, setActivePrjId] = useState<string | null>(null);
    const [advices, setAdvices] = useState<StrategicAdvice[]>([]);

    useEffect(() => { projectService.getProjectList().then(setProjects); }, []);
    useEffect(() => { if (activePrjId) projectService.getStrategicAdvices(activePrjId).then(setAdvices); }, [activePrjId]);

    const activePrj = projects.find(p => p.id === activePrjId);

    if (!activePrj) {
        return (
            <div className="space-y-10 pb-20 animate-in fade-in">
                <header className="flex justify-between items-end">
                    <div>
                        <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase">项目指挥塔 (C2C Hub)</h1>
                        <p className="text-slate-500 mt-2 font-bold italic border-l-4 border-indigo-500 pl-4">贯穿“契约”到“货款”的闭环价值流</p>
                    </div>
                    <Button className="bg-slate-900 rounded-2xl px-12 h-16 font-black text-xs uppercase shadow-2xl hover:scale-105 transition-transform">+ 开启全链路商业项目</Button>
                </header>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
                    {projects.map(p => (
                        <Card key={p.id} className="p-10 hover:shadow-3xl transition-all cursor-pointer border-slate-100 group relative overflow-hidden rounded-[3rem]" onClick={() => setActivePrjId(p.id)}>
                            <div className="absolute -right-8 -top-8 text-[120px] font-black text-slate-50 opacity-[0.05] rotate-12">{p.master.skuName.charAt(0)}</div>
                            <div className="flex justify-between items-start mb-8 relative z-10">
                                <div className="w-16 h-16 rounded-3xl bg-slate-900 text-white flex items-center justify-center font-black text-2xl shadow-2xl group-hover:rotate-6 transition-transform">
                                    {p.master.skuName.charAt(0)}
                                </div>
                                <div className="flex flex-col items-end gap-2">
                                    <Badge status={p.master.lifecycleStatus} size="sm" />
                                    <span className="bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-lg text-[9px] font-black">C2C: {p.cashCycleDays}D</span>
                                </div>
                            </div>
                            <h3 className="text-xl font-black text-slate-900 truncate mb-2">{p.master.skuName}</h3>
                            <div className="flex items-center gap-3 mb-10">
                                <span className="text-xs font-mono text-indigo-600 font-black tracking-widest">{p.master.skuCode}</span>
                            </div>

                            <div className="space-y-4">
                                <div className="flex justify-between text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]"><span>价值变现进度</span><span>{p.settlement ? ((p.settlement.receivedAmount/p.settlement.invoicedAmount)*100).toFixed(0) : 0}%</span></div>
                                <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                                    <div className="bg-indigo-600 h-full rounded-full transition-all duration-1000" style={{ width: `${p.settlement ? (p.settlement.receivedAmount/p.settlement.invoicedAmount)*100 : 0}%` }}></div>
                                </div>
                            </div>
                        </Card>
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div className="animate-in fade-in zoom-in-95 duration-500 pb-20">
            <header className="flex justify-between items-center mb-12">
                <div className="flex items-center gap-8">
                    <button onClick={() => { setActivePrjId(null); }} className="w-16 h-16 rounded-[2rem] hover:bg-white flex items-center justify-center text-slate-400 hover:text-slate-900 transition-all border border-transparent hover:border-slate-100 shadow-sm">←</button>
                    <div>
                        <div className="flex items-center gap-4">
                            <h1 className="text-4xl font-black text-slate-900 tracking-tighter uppercase">{activePrj.master.skuName}</h1>
                            <span className="bg-slate-900 text-white px-3 py-1 rounded-lg text-xs font-black font-mono tracking-widest">LIFE_CYCLE_9.5</span>
                        </div>
                        <p className="text-slate-400 text-xs font-black uppercase tracking-[0.3em] mt-2">项目负责人: {activePrj.master.manager} • 周期健康度: {activePrj.scheduleVariance < 0 ? '偏离' : '正常'}</p>
                    </div>
                </div>
                <div className="flex gap-4">
                    <Button variant="outline" className="bg-white rounded-2xl h-14 px-8 font-black uppercase text-[10px] tracking-widest">导出全周期成本审计</Button>
                    <Button className="bg-indigo-600 text-white rounded-2xl h-14 px-10 font-black uppercase text-[10px] tracking-widest shadow-2xl">发布正式款结案</Button>
                </div>
            </header>

            <div className="grid grid-cols-12 gap-10">
                <div className="col-span-12 lg:col-span-8 space-y-10">
                    <Card className="p-10 rounded-[4rem] bg-white border-slate-100 shadow-2xl relative overflow-hidden">
                         <C2CPulseWidget milestones={activePrj.milestones} />
                    </Card>

                    <div className="grid grid-cols-12 gap-8">
                         <div className="col-span-12 md:col-span-6 space-y-8">
                             <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-[0.3em] ml-6 mb-4">商业前端 (Commercial Start)</h4>
                             <LegalContractCard project={activePrj} />
                         </div>
                         <div className="col-span-12 md:col-span-6 space-y-8">
                             <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-[0.3em] ml-6 mb-4">财务后端 (Financial End)</h4>
                             <FinancialSettlementCard project={activePrj} />
                         </div>
                    </div>
                </div>

                <div className="col-span-12 lg:col-span-4 space-y-8">
                    <div className="space-y-6">
                        <h3 className="text-[11px] font-black text-slate-400 uppercase tracking-[0.3em] ml-4">AI 业务智能建议</h3>
                        {advices.map(a => (
                            <Card key={a.id} className="p-8 border-l-4 border-indigo-600 bg-white shadow-xl hover:scale-[1.02] transition-all">
                                <h4 className="text-sm font-black text-slate-800">{a.title}</h4>
                                <p className="text-[11px] text-slate-500 mt-4 leading-relaxed font-medium">“{a.content}”</p>
                                <Button className="mt-6 text-[9px] h-10 px-6 rounded-xl bg-indigo-50 text-indigo-600 font-black uppercase tracking-widest">{a.actionLabel}</Button>
                            </Card>
                        ))}
                    </div>

                    <Card className="p-10 bg-indigo-50 border-indigo-100 rounded-[3rem]">
                        <h4 className="text-[10px] font-black text-indigo-400 uppercase mb-8 tracking-widest">周期商业指标 (Commercial KPIs)</h4>
                        <div className="space-y-6">
                            <div className="flex justify-between items-center">
                                <span className="text-xs font-black text-slate-600 uppercase tracking-tighter">投入产出比 (ROI)</span>
                                <span className="text-lg font-black text-slate-900">1 : 1.56</span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-xs font-black text-slate-600 uppercase tracking-tighter">款项回收周期 (DSO)</span>
                                <span className="text-lg font-black text-slate-900">22.4 <span className="text-[10px]">DAYS</span></span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-xs font-black text-slate-600 uppercase tracking-tighter">契约合规评级</span>
                                <span className="text-[10px] font-black text-emerald-600 uppercase">Verified</span>
                            </div>
                        </div>
                    </Card>
                </div>
            </div>
        </div>
    );
};

export const projectControlPlugin: PluginDefinition = {
    id: 'project_control',
    name: '周期指挥中心',
    version: '9.5.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>,
    component: ProjectControlView
};
