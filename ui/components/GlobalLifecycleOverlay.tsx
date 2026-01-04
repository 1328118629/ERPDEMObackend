
import React, { useState, useEffect } from 'react';
import { Card, Badge, Button } from './SharedUI';
import { lifecycleProbeService, SkuDigitalPulse, LifecycleMilestone } from '../../application/LifecycleProbeService';

interface Props {
    skuId: string;
    onClose: () => void;
}

const DomainLabel: React.FC<{ domain: string }> = ({ domain }) => {
    const config: any = {
        PROCUREMENT: { label: '采购合同', color: 'bg-indigo-100 text-indigo-700', icon: '🛒' },
        INBOUND: { label: 'AI 入库', color: 'bg-emerald-100 text-emerald-700', icon: '👁️' },
        INVENTORY: { label: '库存台账', color: 'bg-blue-100 text-blue-700', icon: '📦' },
        PRODUCTION: { label: '生产制造', color: 'bg-purple-100 text-purple-700', icon: '🧵' },
        SALES: { label: '销售履约', color: 'bg-amber-100 text-amber-700', icon: '🛍️' },
        FINANCE: { label: '财务结算', color: 'bg-rose-100 text-rose-700', icon: '💰' }
    };
    const c = config[domain] || { label: '基础档案', color: 'bg-slate-100', icon: '📄' };
    return (
        <div className={`flex items-center gap-2 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-tighter ${c.color}`}>
            <span>{c.icon}</span>
            <span>{c.label}</span>
        </div>
    );
};

// 🏛️ 架构分层展示组件
const ArchitectureLayerCard: React.FC<{ title: string; subtitle: string; content: string; color: string }> = ({ title, subtitle, content, color }) => (
    <div className={`p-4 rounded-2xl bg-white border-l-4 ${color} shadow-sm mb-3 group hover:shadow-md transition-all`}>
        <div className="flex justify-between items-center mb-1">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{title}</span>
            <span className="text-[9px] font-bold text-slate-300">#{subtitle}</span>
        </div>
        <div className="text-[11px] font-bold text-slate-700">{content}</div>
    </div>
);

export const GlobalLifecycleOverlay: React.FC<Props> = ({ skuId, onClose }) => {
    const [data, setData] = useState<SkuDigitalPulse | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const runProbe = async () => {
            setLoading(true);
            const result = await lifecycleProbeService.probeSku(skuId);
            setData(result);
            setLoading(false);
        };
        runProbe();
    }, [skuId]);

    return (
        <div className="fixed inset-0 z-[200] bg-slate-950/80 backdrop-blur-xl flex justify-end animate-in fade-in duration-300">
            <div className="flex-1" onClick={onClose}></div>

            <div className="w-full max-w-5xl bg-[#F8FAFC] h-screen shadow-[-40px_0_100px_rgba(0,0,0,0.5)] flex flex-col animate-in slide-in-from-right duration-500 ease-out">
                
                <header className="bg-white px-12 py-10 border-b border-slate-100 flex justify-between items-center">
                    <div>
                        <div className="flex items-center gap-4 mb-2">
                            <span className="text-[10px] font-black text-indigo-600 uppercase tracking-[0.3em]">Lifecycle Probe Engine (DDD Core)</span>
                            <Badge status="LIVE DATA" size="sm" />
                        </div>
                        <h2 className="text-4xl font-black text-slate-900 tracking-tighter uppercase">
                            {loading ? '穿透全域数据中...' : (data?.name || 'UNKNOWN ASSET')}
                        </h2>
                    </div>
                    <button onClick={onClose} className="w-14 h-14 rounded-full hover:bg-slate-50 flex items-center justify-center text-3xl text-slate-300 transition-all">✕</button>
                </header>

                <div className="flex-1 overflow-y-auto p-12 custom-scrollbar">
                    {loading ? (
                        <div className="h-full flex flex-col items-center justify-center">
                            <div className="w-20 h-20 border-t-4 border-blue-600 border-r-4 border-transparent rounded-full animate-spin mb-8"></div>
                            <p className="text-slate-400 font-black text-xs uppercase tracking-[0.5em]">正在解构多维状态表数据...</p>
                        </div>
                    ) : data ? (
                        <div className="grid grid-cols-12 gap-12">
                            
                            {/* 💎 左侧：分层架构镜像 (Architecture Layers) */}
                            <div className="col-span-4 space-y-8">
                                <Card className="p-8 border-none shadow-2xl rounded-[3rem] bg-indigo-600 text-white relative overflow-hidden">
                                    <div className="absolute -right-8 -bottom-8 opacity-10 text-[180px] font-black pointer-events-none">TWIN</div>
                                    <div className="text-[10px] font-black uppercase tracking-widest opacity-60 mb-10">资产数字孪生摘要 (DIGITAL TWIN)</div>
                                    <div className="space-y-8 relative z-10">
                                        <div><div className="text-[11px] opacity-50 uppercase font-bold mb-1">实物库存 (ON-HAND)</div><div className="text-5xl font-black">{data.currentStock} <span className="text-lg opacity-40">Pcs</span></div></div>
                                        <div><div className="text-[11px] opacity-50 uppercase font-bold mb-1">全链路经济贡献值</div><div className="text-3xl font-black italic">¥{data.summary.economicValue.toLocaleString()}</div></div>
                                    </div>
                                    <div className="mt-12 pt-8 border-t border-white/10 flex justify-between items-center relative z-10">
                                        <span className="text-[10px] font-bold uppercase tracking-widest opacity-40">系统置信度</span>
                                        <span className="text-sm font-black text-emerald-300">{data.summary.qualityPassRate}%</span>
                                    </div>
                                </Card>

                                <div className="space-y-4">
                                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] ml-2 mb-4">底层 4-表数据分层镜像</h4>
                                    <ArchitectureLayerCard title="核心主档 (Master)" subtitle="IDENTITY" content={`${data.name} (${data.skuId})`} color="border-emerald-500" />
                                    <ArchitectureLayerCard title="业务策略 (Business)" subtitle="STRATEGY" content={`关联订单数: ${data.timeline.filter(t=>t.domain!=='INVENTORY').length} | MRP 对齐: PASS`} color="border-blue-500" />
                                    <ArchitectureLayerCard title="状态日志 (State)" subtitle="JOURNAL" content={`全量审计记录: ${data.timeline.length} 条已锁定`} color="border-rose-500" />
                                    <ArchitectureLayerCard title="配置扩展 (Extension)" subtitle="CONTEXT" content="标准工序/物性参数/AI 置信度快照" color="border-amber-500" />
                                </div>
                            </div>

                            {/* 📈 右侧：时序脉络 (Timeline) */}
                            <div className="col-span-8">
                                <div className="flex justify-between items-end mb-12">
                                     <h3 className="text-sm font-black text-slate-800 uppercase tracking-widest flex items-center gap-3">
                                        <span className="w-2 h-8 bg-slate-900 rounded-full"></span>
                                        生命周期轨迹 (PULSE TRACE)
                                    </h3>
                                    <span className="text-[11px] font-bold text-slate-400 font-mono tracking-tighter">命中 {data.timeline.length} 条原子记录</span>
                                </div>

                                <div className="relative border-l-2 border-slate-100 ml-6 space-y-12">
                                    {data.timeline.map((node, i) => (
                                        <div key={node.id} className="relative pl-14 group">
                                            <div className="absolute -left-[11px] top-6 w-5 h-5 bg-white border-2 border-indigo-600 rounded-full z-20 group-hover:scale-150 transition-all shadow-[0_0_15px_rgba(79,70,229,0.3)]"></div>
                                            
                                            <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm hover:shadow-2xl transition-all group-hover:-translate-y-2 group-hover:border-indigo-100">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="flex flex-col gap-3">
                                                        <DomainLabel domain={node.domain} />
                                                        <h5 className="text-lg font-black text-slate-900 tracking-tight">{node.event}</h5>
                                                    </div>
                                                    <div className="text-right">
                                                        <div className="text-[11px] font-black text-slate-900 uppercase">{node.timestamp.toLocaleDateString()}</div>
                                                        <div className="text-[10px] text-slate-400 font-mono mt-1">{node.timestamp.toLocaleTimeString()}</div>
                                                    </div>
                                                </div>
                                                
                                                <p className="text-sm text-slate-500 leading-relaxed mb-6 font-medium">{node.description}</p>
                                                
                                                {node.impactValue && (
                                                    <div className="inline-flex items-center gap-2 bg-slate-50 px-4 py-2 rounded-xl border border-slate-100 mb-6">
                                                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-tighter">财务影响</span>
                                                        <span className={`text-sm font-black ${node.impactValue.startsWith('+') ? 'text-emerald-600' : 'text-slate-900'}`}>
                                                            {node.impactValue}
                                                        </span>
                                                    </div>
                                                )}

                                                <div className="pt-6 border-t border-slate-50 flex justify-between items-center">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center text-[10px] font-black">A</div>
                                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">执行: {node.actor}</div>
                                                    </div>
                                                    <button className="text-[10px] font-black text-indigo-600 uppercase tracking-widest hover:translate-x-1 transition-transform">穿透审计: {node.linkId} ↗</button>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="h-full flex flex-col items-center justify-center opacity-30">
                            <div className="text-8xl mb-10">🔭</div>
                            <p className="text-xl font-black uppercase tracking-widest text-slate-900">未检索到该资产的生命周期层级</p>
                        </div>
                    )}
                </div>
                
                <footer className="bg-white p-10 border-t border-slate-100 flex justify-between items-center">
                    <div className="text-[11px] text-slate-400 font-black uppercase tracking-[0.2em]">
                        Kernel v8.5 Lifecycle Probe • 实时跨表 JOIN 完成
                    </div>
                    <div className="flex gap-4">
                         <Button variant="outline" className="rounded-2xl px-8 h-14 font-black text-xs uppercase" onClick={onClose}>结束追溯</Button>
                         <Button className="bg-slate-900 text-white rounded-2xl px-10 h-14 font-black uppercase text-xs tracking-widest shadow-2xl hover:scale-105 transition-transform">生成全链路审计报告</Button>
                    </div>
                </footer>
            </div>
        </div>
    );
};
