
import React, { useState, useEffect } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button } from '../../ui/components/SharedUI';
import { inboundAiService, MultiModalResult } from '../../application/InboundAiService';

const InboundAiView: React.FC = () => {
    const [status, setStatus] = useState<'IDLE' | 'SCANNING' | 'SUCCESS'>('IDLE');
    const [result, setResult] = useState<MultiModalResult | null>(null);
    const [selectedQty, setSelectedQty] = useState(50);
    const [logIndex, setLogIndex] = useState(0);

    const MOCK_CAPTURE_URL = "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&q=80&w=1200";

    const handleStart = async () => {
        setStatus('SCANNING');
        setResult(null);
        setLogIndex(0);
        
        try {
            const data = await inboundAiService.processMultiModalInbound();
            setTimeout(() => {
                setResult(data);
                setStatus('SUCCESS');
            }, 1500);
        } catch (e) {
            console.error(e);
            setStatus('IDLE');
        }
    };

    useEffect(() => {
        if (status === 'SUCCESS' && result && logIndex < result.aiReasoning.length) {
            const timer = setTimeout(() => setLogIndex(prev => prev + 1), 400);
            return () => clearTimeout(timer);
        }
    }, [status, result, logIndex]);

    const handleInboundConfirm = async () => {
        if (!result) return;
        await inboundAiService.confirmFinalInbound(result, selectedQty);
        alert(`业务闭环完成！\n采购单 ${result.procurement.poId} 状态已更新。`);
        setStatus('IDLE');
        setResult(null);
    };

    return (
        <div className="flex flex-col h-[calc(100vh-100px)] space-y-6 animate-in fade-in select-none">
            <header className="flex justify-between items-end bg-white p-6 rounded-[2.5rem] shadow-sm border border-slate-100">
                <div>
                    <h1 className="text-3xl font-black text-slate-900 tracking-tighter uppercase">AI 多模态入库工作站</h1>
                    <div className="flex items-center gap-4 mt-2">
                        <div className={`w-2 h-2 rounded-full ${status !== 'IDLE' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`}></div>
                        <span className="text-[10px] text-slate-400 font-black uppercase tracking-widest">
                            {status === 'IDLE' ? '边缘节点: 待机' : 'AI 分布式决策中...'}
                        </span>
                    </div>
                </div>
                <div className="flex gap-2">
                    <Button variant="outline" className="rounded-xl px-6 font-bold text-slate-700 bg-white" onClick={() => setStatus('IDLE')}>重置工作站</Button>
                    <Button variant="primary" className="rounded-xl px-8 font-black bg-slate-900 text-white shadow-xl" onClick={handleStart} disabled={status === 'SCANNING'}>
                        {status === 'IDLE' ? '📸 扫描实物' : '重新扫描'}
                    </Button>
                </div>
            </header>

            <div className="flex-1 flex gap-8 min-h-0">
                <div className="flex-1 relative bg-slate-950 rounded-[3.5rem] overflow-hidden shadow-2xl border-8 border-white/5">
                    {status === 'IDLE' ? (
                        <div className="h-full flex flex-col items-center justify-center opacity-20">
                            <div className="text-6xl mb-4">📸</div>
                            <p className="text-white text-[10px] font-black uppercase tracking-widest text-center">相机预警：等待入库实物信号...</p>
                        </div>
                    ) : (
                        <div className="h-full relative">
                            <img src={MOCK_CAPTURE_URL} className={`w-full h-full object-cover transition-opacity duration-1000 ${status === 'SCANNING' ? 'opacity-30' : 'opacity-60 grayscale-0'}`} />
                            {status === 'SCANNING' && (
                                <div className="absolute inset-x-0 h-1 bg-indigo-500 shadow-[0_0_30px_#6366f1] top-0 animate-[scan_2s_linear_infinite] z-20"></div>
                            )}
                            {status === 'SUCCESS' && result && (
                                <div className="absolute top-[25%] left-[30%] w-[40%] h-[40%] border-2 border-emerald-500 rounded-3xl bg-emerald-500/10 shadow-[0_0_50px_rgba(16,185,129,0.3)] animate-in zoom-in-90">
                                    <div className="absolute -top-10 left-0 bg-emerald-500 text-white px-3 py-1 rounded-lg text-[10px] font-black uppercase">
                                        MATCH: {result.skuId} | 99.8%
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                    
                    <div className="absolute bottom-8 inset-x-8 h-20 bg-slate-900/60 backdrop-blur-3xl rounded-[2rem] border border-white/10 flex items-center px-10 justify-between z-40">
                         <div className="flex gap-10">
                            {[
                                { label: '物性对齐', ok: result?.physical.isWeightMatch },
                                { label: '采购匹配', ok: result?.procurement.isPoMatch },
                                { label: '物流跟踪', ok: result?.logistics.isLogisticsMatch }
                            ].map(item => (
                                <div key={item.label} className="flex items-center gap-3">
                                    <div className={`w-3 h-3 rounded-full ${item.ok ? 'bg-emerald-500 shadow-[0_0_12px_#10b981]' : 'bg-white/10'}`}></div>
                                    <span className={`text-[10px] font-black uppercase tracking-widest ${item.ok ? 'text-white' : 'text-white/30'}`}>{item.label}</span>
                                </div>
                            ))}
                         </div>
                    </div>
                </div>

                <div className="w-[450px] flex flex-col gap-6 overflow-hidden">
                    <Card className="p-8 bg-slate-900 text-white border-none shadow-2xl rounded-[3rem] overflow-hidden">
                        <h3 className="text-[10px] font-black text-indigo-400 uppercase tracking-[0.3em] mb-6 flex items-center gap-3">
                            <span className="w-1.5 h-4 bg-indigo-500 rounded-full"></span>
                            AI 推理引擎 (Log Trace)
                        </h3>
                        <div className="space-y-3 min-h-[140px]">
                            {result ? result.aiReasoning.slice(0, logIndex).map((log, i) => (
                                <div key={i} className="text-[11px] font-mono text-white/80 border-l-2 border-indigo-500/50 pl-4 py-1 animate-in slide-in-from-left-2">
                                    {log}
                                </div>
                            )) : <p className="text-[10px] text-white/30 italic">系统就绪，等待扫描...</p>}
                        </div>
                    </Card>

                    <Card className="flex-1 p-8 bg-white border-none shadow-2xl rounded-[3rem] overflow-y-auto custom-scrollbar">
                        <h3 className="text-xs font-black text-slate-900 uppercase tracking-widest mb-8">底层数据对齐报告</h3>
                        <div className="space-y-6">
                            <div className={`p-5 rounded-3xl border-2 ${result?.procurement.isPoMatch ? 'bg-indigo-50 border-indigo-100' : 'bg-slate-50 border-slate-100'}`}>
                                <div className="text-[9px] font-black text-slate-400 uppercase mb-1">采购单命中</div>
                                <div className="font-black text-slate-900">{result?.procurement.poId || 'PENDING...'}</div>
                                <div className="text-[10px] text-slate-500 mt-1 font-bold">待收量: {result ? result.procurement.orderedQty - result.procurement.receivedQty : 0} Pcs</div>
                            </div>
                            <div className="p-5 rounded-3xl border-2 border-slate-50 bg-slate-50">
                                <div className="text-[9px] font-black text-slate-400 uppercase mb-1">物流在途链路</div>
                                <div className="font-black text-slate-800 truncate">{result?.logistics.carrier || 'N/A'}</div>
                                <div className="text-[9px] text-slate-500 font-mono font-bold">{result?.logistics.trackingNo || '---'}</div>
                            </div>
                        </div>
                    </Card>

                    <div className="bg-slate-900 p-8 rounded-[3rem]">
                        <div className="flex items-center justify-between mb-8">
                            <span className="text-[10px] font-black text-white/50 uppercase tracking-widest">确认入账数量</span>
                            <div className="flex items-center gap-4 bg-white/10 p-2 rounded-2xl border border-white/5">
                                <button onClick={() => setSelectedQty(q => Math.max(1, q-1))} className="w-8 h-8 rounded-lg bg-white/10 text-white font-black text-xl hover:bg-white/20 transition-colors">-</button>
                                <span className="text-xl font-black text-white w-10 text-center">{selectedQty}</span>
                                <button onClick={() => setSelectedQty(q => q+1)} className="w-8 h-8 rounded-lg bg-white/10 text-white font-black text-xl hover:bg-white/20 transition-colors">+</button>
                            </div>
                        </div>
                        <Button 
                            disabled={!result?.canInbound} 
                            onClick={handleInboundConfirm}
                            className={`w-full h-16 rounded-[1.5rem] font-black text-xs uppercase tracking-[0.4em] shadow-2xl transition-all ${result?.canInbound ? 'bg-indigo-600 text-white hover:scale-[1.02] shadow-indigo-600/30' : 'bg-white/5 text-white/20'}`}
                        >
                            发布入库凭证
                        </Button>
                    </div>
                </div>
            </div>
            
            <style>{`
                @keyframes scan {
                    0% { top: 0%; opacity: 0; }
                    5% { opacity: 1; }
                    95% { opacity: 1; }
                    100% { top: 100%; opacity: 0; }
                }
            `}</style>
        </div>
    );
};

export const inboundAiPlugin: PluginDefinition = {
    id: 'inbound_ai',
    name: '智能入库 (MOM)',
    version: '3.0.1',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>,
    component: InboundAiView
};
