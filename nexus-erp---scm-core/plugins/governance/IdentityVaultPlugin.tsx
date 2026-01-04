
import React, { useState, useEffect } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button, AIInsightBadge, UniversalFormModal } from '../../ui/components/SharedUI';
import { universalStateService, EntityBio, ChronicleNode, ActiveProbeCard } from '../../application/UniversalStateService';
import { simulationService } from '../../application/SimulationService';
import { supplierRepo } from '../../infrastructure/SupplierRepo';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';

const LikelihoodPulse: React.FC<{ score: number }> = ({ score }) => {
    const isLow = score < 0.5;
    return (
        <div className="flex gap-0.5 items-end h-6 w-12">
            {[1, 2, 3, 4, 5, 6].map((i) => {
                const h = (score * 100) / (7 - i);
                return (
                    <div 
                        key={i} 
                        className={`w-1 rounded-full transition-all duration-500 ${isLow ? 'bg-rose-500 animate-pulse' : 'bg-emerald-500'}`}
                        style={{ height: `${Math.max(15, h)}%` }}
                    ></div>
                );
            })}
        </div>
    );
};

const ChronicleItem: React.FC<{ node: ChronicleNode }> = ({ node }) => (
    <div className="relative pl-10 pb-10 group">
        <div className="absolute left-[15px] top-6 bottom-0 w-0.5 bg-slate-100 group-last:hidden"></div>
        <div className={`absolute left-0 top-0 w-8 h-8 rounded-xl border-2 flex items-center justify-center text-xs z-10 transition-all group-hover:scale-110 ${
            node.sentiment === 'POSITIVE' ? 'bg-emerald-50 border-emerald-200 text-emerald-600' :
            node.sentiment === 'NEGATIVE' ? 'bg-rose-50 border-rose-200 text-rose-600' : 'bg-slate-50 border-slate-200 text-slate-400'
        }`}>
            {node.sentiment === 'POSITIVE' ? '✓' : node.sentiment === 'NEGATIVE' ? '!' : '•'}
        </div>
        <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm group-hover:shadow-xl transition-all group-hover:-translate-y-1">
            <div className="flex justify-between items-start mb-4">
                <div>
                    <span className="text-[11px] font-black text-slate-800 uppercase tracking-widest">{node.event}</span>
                    <div className="text-[9px] font-mono text-slate-400 font-bold mt-1">{node.timestamp.toLocaleString()}</div>
                </div>
                <div className="flex flex-col items-end gap-1">
                    <div className="text-[8px] font-black text-slate-400 uppercase">似然概率</div>
                    <LikelihoodPulse score={node.likelihoodScore} />
                </div>
            </div>
            <p className="text-xs text-slate-500 mb-5 leading-relaxed">{node.description}</p>
            <div className="flex justify-between items-center pt-4 border-t border-slate-50">
                <div className="text-[9px] font-black text-indigo-600 bg-indigo-50 px-3 py-1 rounded-lg uppercase tracking-widest">{node.impact}</div>
                <div className="text-[9px] font-mono font-bold text-slate-400">
                    Vector Gap: <span className={node.vectorGap > 0.5 ? 'text-rose-500' : 'text-slate-600'}>{(node.vectorGap * 100).toFixed(1)}%</span>
                </div>
            </div>
        </div>
    </div>
);

const UniversalProbeOverlay: React.FC<{ id: string; onClose: () => void }> = ({ id, onClose }) => {
    const [bio, setBio] = useState<EntityBio | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        universalStateService.getEntityBio(id).then(res => {
            setBio(res);
            setLoading(false);
        });
    }, [id]);

    if (loading) return (
        <div className="fixed inset-0 z-[300] bg-slate-950/80 backdrop-blur-xl flex items-center justify-center">
            <div className="w-20 h-20 border-t-4 border-indigo-500 rounded-full animate-spin"></div>
        </div>
    );

    if (!bio) return null;

    return (
        <div className="fixed inset-0 z-[300] bg-slate-950/95 backdrop-blur-3xl flex justify-end animate-in fade-in">
            <div className="flex-1" onClick={onClose}></div>
            <div className="w-full max-w-5xl bg-[#f8fafc] h-screen shadow-2xl flex flex-col animate-in slide-in-from-right duration-500">
                <header className="p-12 bg-white border-b border-slate-100 flex justify-between items-center">
                    <div className="flex items-center gap-6">
                        <div className="w-20 h-20 bg-slate-950 rounded-[2rem] flex items-center justify-center text-4xl shadow-2xl">
                             {bio.type === 'PERSON' ? '👤' : bio.type === 'ASSET' ? '⚙️' : bio.type === 'LOGISTICS' ? '🚚' : '📦'}
                        </div>
                        <div>
                            <div className="flex items-center gap-3 mb-2">
                                <span className="text-[10px] font-black text-indigo-600 uppercase tracking-[0.3em]">{bio.type} 结构探测中</span>
                                <Badge status={bio.masterStatus} size="sm" />
                            </div>
                            <h2 className="text-4xl font-black text-slate-900 tracking-tighter uppercase">{bio.name}</h2>
                        </div>
                    </div>
                    <button onClick={onClose} className="w-14 h-14 rounded-full hover:bg-slate-50 flex items-center justify-center text-2xl text-slate-300">✕</button>
                </header>
                <main className="flex-1 overflow-y-auto p-12 custom-scrollbar">
                    <div className="max-w-3xl">
                        {bio.chronicle.map(node => <ChronicleItem key={node.id} node={node} />)}
                    </div>
                </main>
            </div>
        </div>
    );
};

export const IdentityVaultView: React.FC = () => {
    const [search, setSearch] = useState('');
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [activeProbes, setActiveProbes] = useState<ActiveProbeCard[]>([]);
    const [loading, setLoading] = useState(true);
    const [showGenesis, setShowGenesis] = useState(false);
    
    // 🧬 索引数据状态
    const [supplierOptions, setSupplierOptions] = useState<{label: string, value: string}[]>([]);
    const [skuOptions, setSkuOptions] = useState<{label: string, value: string}[]>([]);

    const refresh = async () => {
        setLoading(true);
        const [probes, suppliers, skus] = await Promise.all([
            universalStateService.getActiveProbes(),
            supplierRepo.findAll(),
            inventoryRepo.findAll()
        ]);
        setActiveProbes(probes);
        setSupplierOptions(suppliers.map(s => ({ label: s.master.name, value: s.id })));
        setSkuOptions(skus.map(i => ({ label: i.master.name, value: i.id })));
        setLoading(false);
    };

    useEffect(() => { refresh(); }, []);

    return (
        <div className="space-y-12 animate-in fade-in pb-20">
            {selectedId && <UniversalProbeOverlay id={selectedId} onClose={() => setSelectedId(null)} />}
            
            {showGenesis && (
                <UniversalFormModal 
                    title="全域因果链铸造"
                    subtitle="⚠️ 高权指令：此操作将越过常规审批流，基于索引在 SRM/PROC/FICO 建立同步事实"
                    fields={[
                        { name: 'supplierId', label: '选择入驻供应商 (真实索引)', type: 'select', required: true, options: supplierOptions },
                        { name: 'skuId', label: '选择物料 SKU (真实索引)', type: 'select', required: true, options: skuOptions },
                        { name: 'amount', label: '财务核定价 (¥)', type: 'number', required: true, defaultValue: 1000 },
                        { name: 'qty', label: '物理入库预期 (Pcs)', type: 'number', defaultValue: 100 },
                        { name: 'reason', label: '铸造理由 (审计存证)', type: 'textarea', required: true, defaultValue: '手动补齐历史因果数据链。' },
                        { name: 'operator', label: '授权执行人', type: 'text', defaultValue: 'CHIEF_ARCHITECT' }
                    ]}
                    onClose={() => setShowGenesis(false)}
                    onSubmit={async (val) => {
                        await simulationService.createUnifiedChain(val);
                        setShowGenesis(false);
                        refresh();
                    }}
                />
            )}

            <header className="bg-slate-950 p-16 rounded-[4rem] text-white relative overflow-hidden shadow-3xl">
                <div className="absolute right-0 top-0 p-12 opacity-5 text-[220px] font-black italic select-none pointer-events-none">PROBE</div>
                <div className="relative z-10 flex justify-between items-end">
                    <div className="max-w-3xl">
                        <div className="flex items-center gap-4 mb-8">
                             <Badge status="CAUSAL_PROBE_ENABLED" />
                             <span className="text-[10px] font-black text-slate-500 uppercase tracking-[0.5em]">Nexus Universal State Explorer</span>
                        </div>
                        <h1 className="text-6xl font-black tracking-tighter uppercase mb-8 leading-tight italic">因果探针 & 创造</h1>
                        <p className="text-slate-400 font-bold text-lg leading-relaxed border-l-4 border-indigo-600 pl-8 italic">
                            探针全域 State 表产生的每一条向量位移。支持在逻辑断层处执行“因果铸造”，原地补齐商务链条。
                        </p>
                    </div>
                    <Button 
                        onClick={() => setShowGenesis(true)}
                        className="h-20 px-12 bg-emerald-600 rounded-3xl font-black uppercase text-sm tracking-widest shadow-[0_0_50px_rgba(16,185,129,0.3)] hover:scale-105 transition-all"
                    >
                        ⚡ 因果铸造 (Genesis)
                    </Button>
                </div>
            </header>

            <section className="space-y-8">
                 <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.4em] px-6">实时活跃探针节点 (Active Probes)</h3>
                 <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {activeProbes.map(p => (
                        <Card key={p.id} className="p-10 bg-white border-slate-100 rounded-[3.5rem] shadow-xl hover:shadow-2xl transition-all cursor-pointer group" onClick={() => setSelectedId(p.id)}>
                            <div className="flex justify-between items-start mb-10">
                                <div className={`w-14 h-14 rounded-[2rem] flex items-center justify-center text-2xl shadow-xl group-hover:rotate-6 transition-transform ${p.type === 'GOVERNANCE' ? 'bg-rose-600' : 'bg-slate-900'}`}>
                                    {p.type === 'GOVERNANCE' ? '⚖️' : p.type === 'FINANCE' ? '💰' : '🚛'}
                                </div>
                                <div className="text-right">
                                     <Badge status={p.type} size="sm" />
                                     <div className="text-[9px] font-mono text-slate-400 mt-2 font-bold uppercase">Surprise: {p.surpriseScore}</div>
                                </div>
                            </div>
                            <h3 className="text-xl font-black text-slate-900 mb-2 uppercase tracking-tight line-clamp-1">{p.name}</h3>
                            <div className="flex items-center justify-between mt-10 pt-8 border-t border-slate-50">
                                <div>
                                    <div className="text-[9px] font-black text-slate-400 uppercase mb-1">{p.metricLabel}</div>
                                    <div className={`text-2xl font-black italic ${p.surpriseScore > 0.7 ? 'text-rose-500' : 'text-slate-900'}`}>{p.metricValue}</div>
                                </div>
                                <span className="text-[9px] font-black text-indigo-600 uppercase tracking-widest group-hover:translate-x-1 transition-transform">探针深挖 →</span>
                            </div>
                        </Card>
                    ))}
                 </div>
            </section>
            
            <AIInsightBadge text="探针自检报告：当前全域共有 3 个活跃探针。[LOGISTICS] 探针检测到高惊奇值，系外部环境扰动导致物理轨迹偏离计划 Business 策略。建议通过 Genesis 指令补全对应的‘异常保险费’凭证以对冲财务风险。" />
        </div>
    );
};

export const identityVaultPlugin: PluginDefinition = {
    id: 'identity_vault',
    name: '因果探针 & 创造 (Probe)',
    version: '2.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>,
    component: IdentityVaultView
};
