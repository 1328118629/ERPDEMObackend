
import React, { useEffect, useState } from 'react';
import { PluginDefinition, ViewSchema } from '../../types';
import { Card, Badge, Button, AIInsightBadge } from '../../ui/components/SharedUI';
import { financeCausalService, P2PReconRow } from '../../application/FinanceCausalService';
import { financeRepo } from '../../infrastructure/FinanceRepo';
import { financeService, CCCMetrics, InventoryAssetSummary } from '../../application/FinanceService';
import { financeGovernanceService } from '../../application/FinanceGovernanceService';
import { viewSchemaAssembler } from '../../application/ViewSchemaAssembler';
import { GenericFormEngine } from '../../ui/components/GenericFormEngine';

const FinancePluginView: React.FC = () => {
    const [viewMode, setViewMode] = useState<'GOV' | 'P2P' | 'PNL' | 'LEDGER' | 'INV'>('PNL');
    const [tickets, setTickets] = useState<any[]>([]);
    const [p2pRows, setP2pRows] = useState<P2PReconRow[]>([]);
    const [ledgerEntries, setLedgerEntries] = useState<any[]>([]);
    const [ccc, setCcc] = useState<CCCMetrics | null>(null);
    const [invValuation, setInvValuation] = useState<InventoryAssetSummary | null>(null);
    const [activeSchema, setActiveSchema] = useState<ViewSchema | null>(null);
    const [loading, setLoading] = useState(false);

    const refresh = async () => {
        setLoading(true);
        try {
            await financeGovernanceService.scanAndCreateTickets();
            const agg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
            setTickets(agg.tickets);
            setLedgerEntries(agg.ledger);
            
            const [p2p, cccMetrics, invReport] = await Promise.all([
                financeCausalService.getP2PReconciliation(),
                financeService.calculateCCC(),
                financeService.getInventoryAssetValuation()
            ]);
            setP2pRows(p2p);
            setCcc(cccMetrics);
            setInvValuation(invReport);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { 
        refresh(); 
        const t = setInterval(refresh, 15000); 
        return () => clearInterval(t); 
    }, []);

    const handleOpenDetail = async (poId: string) => {
        const schema = await viewSchemaAssembler.assembleProcurementSchema(poId);
        setActiveSchema(schema);
    };

    const handleOpenLedgerDetail = async (entryId: string) => {
        const schema = await viewSchemaAssembler.assembleLedgerEntrySchema(entryId);
        setActiveSchema(schema);
    };

    const handleReleasePayment = async (poId: string) => {
        if (!window.confirm(`确认执行 PO: ${poId} 的货款释放？\n这会直接触发网银预支付分录。`)) return;
        await financeService.releasePayment(poId);
        refresh();
    };

    return (
        <div className="space-y-10 animate-in fade-in pb-40">
            {activeSchema && (
                <GenericFormEngine 
                    schema={activeSchema} 
                    onClose={() => setActiveSchema(null)} 
                    onSuccess={refresh}
                />
            )}

            <header className="flex justify-between items-end px-4">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase italic leading-none underline decoration-indigo-600 decoration-8 underline-offset-8">业财治理中枢</h1>
                    <p className="text-slate-400 mt-6 font-bold uppercase text-[10px] tracking-[0.4em] border-l-4 border-indigo-600 pl-6 italic">Causal Financial Hub v72.5</p>
                </div>
                <div className="flex gap-1 p-1.5 bg-slate-100 rounded-3xl shadow-inner scale-90">
                    <button onClick={() => setViewMode('PNL')} className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'PNL' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}>📈 经营大脑</button>
                    <button onClick={() => setViewMode('INV')} className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'INV' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}>🏺 资产台账</button>
                    <button onClick={() => setViewMode('P2P')} className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'P2P' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}>🔍 P2P对账</button>
                    <button onClick={() => setViewMode('GOV')} className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'GOV' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}>⚖️ 治理队列</button>
                    <button onClick={() => setViewMode('LEDGER')} className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'LEDGER' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}>📖 总账</button>
                </div>
            </header>

            <main>
                {/* 1. 经营大脑视图 (PNL) */}
                {viewMode === 'PNL' && ccc && (
                    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2">
                        <div className="grid grid-cols-4 gap-6">
                            <Card className="p-8 bg-slate-900 text-white rounded-[2.5rem] border-none flex flex-col justify-between h-44 shadow-2xl">
                                <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">现金周期 (CCC)</div>
                                <div className="text-5xl font-black italic text-indigo-400">{ccc.ccc}<span className="text-sm ml-2">Days</span></div>
                                <div className="text-[9px] font-bold text-slate-500 uppercase">Cash Flow Latency</div>
                            </Card>
                            <Card className="p-8 bg-white rounded-[2.5rem] flex flex-col justify-between h-44 shadow-xl border-slate-100">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">库存周转 (DIO)</div>
                                <div className="text-5xl font-black text-slate-900 italic">{ccc.dio}</div>
                                <div className="text-[9px] font-bold text-slate-400 uppercase">Inventory Velocity</div>
                            </Card>
                            <Card className="p-8 bg-white rounded-[2.5rem] flex flex-col justify-between h-44 shadow-xl border-slate-100">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">回款周期 (DSO)</div>
                                <div className="text-5xl font-black text-emerald-600 italic">{ccc.dso}</div>
                                <div className="text-[9px] font-bold text-slate-400 uppercase">Collection Speed</div>
                            </Card>
                            <Card className="p-8 bg-white rounded-[2.5rem] flex flex-col justify-between h-44 shadow-xl border-slate-100">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">应付周期 (DPO)</div>
                                <div className="text-5xl font-black text-slate-900 italic">{ccc.dpo}</div>
                                <div className="text-[9px] font-bold text-slate-400 uppercase">Supplier Leverage</div>
                            </Card>
                        </div>
                        <AIInsightBadge text="CFO 决策室：当前现金周期 (CCC) 表现稳健。通过因果穿透发现，近期 DSO 的优化主要归功于 O2C 链路中‘自动确权脉冲’的零时延推送，加速了下游对账流程。" />
                    </div>
                )}

                {/* 2. 资产台账视图 (INV) */}
                {viewMode === 'INV' && invValuation && (
                    <Card className="p-12 bg-white rounded-[3.5rem] shadow-3xl border-none animate-in fade-in">
                        <div className="flex justify-between items-start mb-12">
                            <div>
                                <h3 className="text-3xl font-black text-slate-900 uppercase tracking-tighter">实物资产分布 (PHYSICAL INVENTORY)</h3>
                                <p className="text-[10px] text-slate-400 font-bold uppercase mt-2">物料实绩 VS 财务总账 实时对冲</p>
                            </div>
                            <div className="text-right">
                                <div className="text-[10px] font-black text-slate-400 uppercase mb-2">资产估值合计</div>
                                <div className="text-5xl font-black text-slate-900 italic">¥{invValuation.totalValue.toLocaleString()}</div>
                            </div>
                        </div>
                        <div className="space-y-10">
                            {invValuation.categories.map((cat, i) => (
                                <div key={i} className="group">
                                    <div className="flex justify-between items-end mb-4">
                                        <div className="flex items-center gap-4">
                                            <span className="text-lg font-black text-slate-800">{cat.label}</span>
                                            <Badge status={`${cat.count} SKUS`} size="sm" />
                                        </div>
                                        <div className="text-xl font-black text-slate-900 italic">¥{cat.value.toLocaleString()}</div>
                                    </div>
                                    <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                                        <div className="h-full transition-all duration-1000" style={{ width: `${(cat.value/invValuation.totalValue)*100}%`, backgroundColor: cat.color }}></div>
                                    </div>
                                </div>
                            ))}
                        </div>
                        {invValuation.reconciliationStatus === 'DRIFT' && (
                            <div className="mt-12 p-6 bg-rose-50 border border-rose-100 rounded-[2rem] flex items-center justify-between">
                                <div className="flex items-center gap-4">
                                    <div className="w-10 h-10 rounded-full bg-rose-500 text-white flex items-center justify-center font-black">!</div>
                                    <span className="text-xs font-black text-rose-700 uppercase">监测到账实不符偏移：¥{invValuation.ledgerVariance.toLocaleString()}</span>
                                </div>
                                <Button variant="danger" className="h-10 px-6 text-[9px] rounded-xl font-black">执行因果平账</Button>
                            </div>
                        )}
                    </Card>
                )}

                {/* 3. P2P 对账视图 (P2P) */}
                {viewMode === 'P2P' && (
                    <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[4rem] bg-white animate-in slide-in-from-bottom-4">
                        <header className="px-12 py-10 bg-slate-50 border-b border-slate-100 flex justify-between items-center">
                            <div>
                                <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tighter">P2P 业财对账矩阵 (Three-Way Match)</h3>
                                <p className="text-[10px] text-slate-400 font-bold uppercase mt-2 tracking-widest italic">点击单号可执行因果穿透，调取原始合同与物料实绩</p>
                            </div>
                            <Button variant="outline" className="h-12 px-8 rounded-2xl font-black text-[10px] uppercase bg-white" onClick={refresh}>刷新因果事实</Button>
                        </header>
                        
                        <div className="grid grid-cols-12 bg-slate-950 text-white/40 px-12 py-5 text-[9px] font-black uppercase tracking-widest italic">
                            <div className="col-span-3">采购契约 (PO) / 供应商</div>
                            <div className="col-span-2 text-right px-6">合同金额</div>
                            <div className="col-span-2 text-right px-6">到货净值 (GR)</div>
                            <div className="col-span-2 text-right px-6">发票金额 (IV)</div>
                            <div className="col-span-1.5 text-center">三单匹配状态</div>
                            <div className="col-span-1.5 text-right pr-6">结算动作</div>
                        </div>

                        <div className="divide-y divide-slate-100 min-h-[500px]">
                            {p2pRows.map(row => (
                                <div key={row.poId} className="grid grid-cols-12 py-10 px-12 items-center hover:bg-indigo-50/30 transition-all group">
                                    <div className="col-span-3 cursor-pointer" onClick={() => handleOpenDetail(row.poId)}>
                                        <div className="text-lg font-black text-slate-900 tracking-tight underline decoration-indigo-200 underline-offset-4 group-hover:text-indigo-600 transition-colors">{row.poId}</div>
                                        <div className="text-[10px] text-slate-400 font-bold uppercase mt-1 truncate">{row.supplierName}</div>
                                    </div>
                                    <div className="col-span-2 text-right px-6 font-black text-slate-600">¥{row.contractAmount.toLocaleString()}</div>
                                    <div className="col-span-2 text-right px-6">
                                        <div className={`font-black ${row.receivedValue > 0 ? 'text-indigo-600' : 'text-slate-300'}`}>¥{row.receivedValue.toLocaleString()}</div>
                                        <div className="text-[8px] font-bold text-slate-400 uppercase mt-1">物理事实</div>
                                    </div>
                                    <div className="col-span-2 text-right px-6">
                                        <div className={`font-black ${row.invoicedAmount > 0 ? 'text-slate-900' : 'text-slate-300'}`}>¥{row.invoicedAmount.toLocaleString()}</div>
                                        <div className="text-[8px] font-bold text-slate-400 uppercase mt-1">账面事实</div>
                                    </div>
                                    <div className="col-span-1.5 flex justify-center"><Badge status={row.matchStatus} size="sm" /></div>
                                    <div className="col-span-1.5 text-right pr-6">
                                        {row.isPayable ? (
                                            <Button onClick={() => handleReleasePayment(row.poId)} className="h-9 px-5 rounded-xl font-black text-[9px] uppercase bg-emerald-600 text-white shadow-lg animate-in zoom-in">核准并付</Button>
                                        ) : (
                                            <span className="text-[9px] font-black text-slate-300 uppercase tracking-widest border-b-2 border-slate-100 pb-1">支付锁定</span>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Card>
                )}

                {/* 4. 治理队列视图 (GOV) */}
                {viewMode === 'GOV' && (
                    <div className="space-y-8 animate-in fade-in">
                        <div className="grid grid-cols-3 gap-6">
                            <Card className="p-8 bg-rose-950 text-white rounded-[2.5rem] h-40 flex flex-col justify-between border-none">
                                <div className="text-[10px] font-black text-rose-400 uppercase tracking-widest">待处理治理工单 (OPEN)</div>
                                <div className="text-5xl font-black italic">{tickets.filter(t=>t.status==='OPEN').length}</div>
                            </Card>
                            <Card className="p-8 bg-white rounded-[2.5rem] h-40 flex flex-col justify-between shadow-xl border-slate-100">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">平均响应时延</div>
                                <div className="text-5xl font-black text-slate-900 italic">14.2<span className="text-sm">h</span></div>
                            </Card>
                        </div>
                        <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[4rem] bg-white">
                            <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-12 py-8 text-[9px] font-black uppercase italic">
                                <div className="col-span-3">工单标识</div>
                                <div className="col-span-4 px-10">异常摘要</div>
                                <div className="col-span-2 text-center">状态</div>
                                <div className="col-span-3 text-right">审核权限</div>
                            </div>
                            <div className="divide-y divide-slate-100">
                                {tickets.map(t => (
                                    <div key={t.id} className="grid grid-cols-12 py-8 px-12 items-center hover:bg-slate-50 transition-all">
                                        <div className="col-span-3 cursor-pointer" onClick={() => handleOpenDetail(t.triggerLogId)}>
                                            <div className="text-sm font-black text-slate-900 underline decoration-slate-200 underline-offset-4">{t.id}</div>
                                            <div className="text-[9px] text-slate-400 font-bold truncate">Subject: {t.triggerLogId}</div>
                                        </div>
                                        <div className="col-span-4 px-10"><p className="text-xs font-bold text-slate-600 italic">“{t.description}”</p></div>
                                        <div className="col-span-2 text-center"><Badge status={t.status} size="sm" /></div>
                                        <div className="col-span-3 text-right flex gap-2 justify-end">
                                            {t.status === 'OPEN' && (
                                                <>
                                                    <Button onClick={() => financeGovernanceService.rejectTicket(t.id, '因果不匹配，回退重填', 'ADMIN').then(refresh)} variant="danger" className="h-9 text-[9px] font-black rounded-xl px-4">审核驳回</Button>
                                                    <Button onClick={() => financeGovernanceService.resolveTicket(t.id, 'MANUAL_OVERRIDE', 'ADMIN').then(refresh)} className="h-9 text-[9px] font-black bg-indigo-600 text-white rounded-xl px-4">核准通过</Button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </Card>
                    </div>
                )}

                {/* 5. 总账明细视图 (LEDGER) */}
                {viewMode === 'LEDGER' && (
                    <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[4rem] bg-white animate-in slide-in-from-right-4">
                        <header className="px-12 py-8 bg-slate-50 border-b border-slate-100">
                            <h3 className="text-xl font-black text-slate-900 uppercase tracking-tighter">企业通用总账 (General Ledger)</h3>
                            <p className="text-[10px] text-slate-400 font-bold uppercase mt-1 tracking-widest italic">点击摘要可执行凭证级因果溯源与冲销回退</p>
                        </header>
                        <div className="grid grid-cols-12 bg-slate-950 text-white/40 px-12 py-6 text-[9px] font-black uppercase tracking-widest border-b border-white/5 italic">
                            <div className="col-span-2">过账日期</div>
                            <div className="col-span-4 px-6">摘要 / 因果令牌</div>
                            <div className="col-span-3">会计科目</div>
                            <div className="col-span-2 text-right">金额</div>
                            <div className="col-span-1 text-center">状态</div>
                        </div>
                        <div className="divide-y divide-slate-100 max-h-[700px] overflow-y-auto custom-scrollbar font-mono">
                            {ledgerEntries.map((e, idx) => (
                                <div key={idx} className="grid grid-cols-12 py-6 px-12 items-center hover:bg-indigo-50/30 transition-colors cursor-pointer group" onClick={() => handleOpenLedgerDetail(e.id)}>
                                    <div className="col-span-2">
                                        <div className="text-xs font-bold text-slate-600">{new Date(e.date).toLocaleDateString()}</div>
                                        <div className="text-[10px] text-slate-400 mt-0.5">{e.id}</div>
                                    </div>
                                    <div className="col-span-4 px-6">
                                        <div className="text-xs font-black text-slate-900 uppercase group-hover:text-indigo-600 transition-colors underline decoration-slate-200 underline-offset-4">{e.description}</div>
                                        <div className="text-[8px] text-slate-400 mt-1 uppercase font-bold tracking-tighter">TRACE: {e.traceToken}</div>
                                    </div>
                                    <div className="col-span-3 text-xs font-bold text-slate-500 uppercase tracking-widest">{e.account}</div>
                                    <div className={`col-span-2 text-right text-sm font-black ${e.direction === 'CR' ? 'text-rose-500' : 'text-emerald-600'}`}>
                                        {e.direction === 'CR' ? '-' : '+'}¥{e.amount.toLocaleString()}
                                    </div>
                                    <div className="col-span-1 text-center"><Badge status={e.status} size="sm" /></div>
                                </div>
                            ))}
                        </div>
                    </Card>
                )}
            </main>
        </div>
    );
};

export const financePlugin: PluginDefinition = {
    id: 'finance',
    name: '财务中心 (FICO)',
    version: '72.6.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>,
    component: FinancePluginView
};
