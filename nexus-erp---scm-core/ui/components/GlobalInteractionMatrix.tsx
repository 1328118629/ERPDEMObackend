
import React, { useState } from 'react';
import { DomainContextMeta, DomainLink, TableLayer } from '../../application/MetaSchemaService';
import { Badge } from './SharedUI';

const LAYER_SHORT: Record<TableLayer, string> = {
    'MASTER': 'M', 'BUSINESS': 'B', 'STATE': 'S', 'EXTENSION': 'E'
};

const LAYER_COLORS: Record<TableLayer, string> = {
    'MASTER': '#10b981', 'BUSINESS': '#3b82f6', 'STATE': '#f43f5e', 'EXTENSION': '#f59e0b'
};

interface Props {
    mesh: DomainContextMeta[];
}

export const GlobalInteractionMatrix: React.FC<Props> = ({ mesh }) => {
    const [hoverCell, setHoverCell] = useState<{src: string, tgt: string} | null>(null);
    const domainIds = mesh.map(m => m.id);
    const allLinks = mesh.flatMap(m => m.dependencies);

    return (
        <div className="flex flex-col gap-10 animate-in fade-in duration-700">
            {/* 1. 交互热力矩阵 (Interaction Heatmap) */}
            <section>
                <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.4em] mb-8 ml-4 flex items-center gap-4">
                    <span className="w-8 h-px bg-slate-200"></span>
                    全域耦合热力矩阵 (Coupling Heatmap)
                    <span className="w-8 h-px bg-slate-200"></span>
                </h3>
                
                <div className="overflow-x-auto">
                    <table className="border-separate border-spacing-2">
                        <thead>
                            <tr>
                                <th className="p-2"></th>
                                {domainIds.map(id => (
                                    <th key={id} className="p-2 text-[10px] font-black text-slate-400 uppercase rotate-[-45deg] h-20 origin-bottom-left">
                                        {id}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {domainIds.map(srcId => (
                                <tr key={srcId}>
                                    <td className="p-2 text-[10px] font-black text-slate-500 uppercase text-right pr-4">{srcId}</td>
                                    {domainIds.map(tgtId => {
                                        const link = allLinks.find(l => l.source === srcId && l.target === tgtId);
                                        const isSelf = srcId === tgtId;
                                        const isActive = hoverCell?.src === srcId || hoverCell?.tgt === tgtId;

                                        return (
                                            <td 
                                                key={tgtId}
                                                onMouseEnter={() => setHoverCell({src: srcId, tgt: tgtId})}
                                                onMouseLeave={() => setHoverCell(null)}
                                                className={`w-14 h-14 rounded-2xl transition-all duration-300 border-2 flex items-center justify-center cursor-help ${
                                                    isSelf ? 'bg-slate-50 border-slate-100 opacity-20' : 
                                                    link ? 'bg-indigo-600 border-indigo-400 shadow-lg scale-105' : 
                                                    'bg-white border-slate-50 opacity-40'
                                                } ${isActive ? 'ring-4 ring-indigo-100 scale-110 z-10' : ''}`}
                                            >
                                                {link && (
                                                    <div className="flex flex-col items-center">
                                                        <span className="text-[10px] font-black text-white">{LAYER_SHORT[link.sourceLayer]}→{LAYER_SHORT[link.targetLayer]}</span>
                                                        <div className="w-1 h-1 rounded-full bg-white/50 mt-1 animate-pulse"></div>
                                                    </div>
                                                )}
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>

            {/* 2. 交互模式总表 (The Big Registry Table) */}
            <section className="bg-slate-950 rounded-[3.5rem] p-10 shadow-3xl">
                <header className="flex justify-between items-center mb-8">
                    <div>
                        <h3 className="text-xl font-black text-white uppercase tracking-tighter italic">全链路交互注册表 (The Pattern Registry)</h3>
                        <p className="text-slate-500 text-[9px] font-bold uppercase tracking-widest mt-1">Cross-Domain 4-Table Architectural Sync Log</p>
                    </div>
                    <div className="flex gap-4">
                        <Badge status="DDD_COMPLIANT" size="sm" />
                        <Badge status="SCHEMA_SYNCED" size="sm" />
                    </div>
                </header>

                <div className="overflow-hidden border border-white/5 rounded-3xl">
                    <table className="w-full text-left">
                        <thead className="bg-white/5 text-[9px] font-black text-slate-500 uppercase tracking-widest">
                            <tr>
                                <th className="px-8 py-5">输出源域 (Source)</th>
                                <th className="px-8 py-5 text-indigo-400">交互协议 (Protocol)</th>
                                <th className="px-8 py-5">目标消费域 (Target)</th>
                                <th className="px-8 py-5">架构层级同步 (Layer Sync)</th>
                                <th className="px-8 py-5">模式说明与影响 (Pattern Detail)</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                            {allLinks.map((link, i) => (
                                <tr key={i} className="hover:bg-white/5 transition-colors group">
                                    <td className="px-8 py-6">
                                        <div className="font-black text-slate-300 text-xs">{link.source}</div>
                                        <div className="text-[9px] text-slate-600 font-bold uppercase">Emitter</div>
                                    </td>
                                    <td className="px-8 py-6">
                                        <span className="px-3 py-1 bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-[10px] font-mono font-black rounded-lg">
                                            {link.protocol}
                                        </span>
                                    </td>
                                    <td className="px-8 py-6">
                                        <div className="font-black text-slate-300 text-xs">{link.target}</div>
                                        <div className="text-[9px] text-slate-600 font-bold uppercase">Consumer</div>
                                    </td>
                                    <td className="px-8 py-6">
                                        <div className="flex items-center gap-3">
                                            <div className="flex -space-x-1">
                                                <div className="w-5 h-5 rounded-full border-2 border-slate-900 flex items-center justify-center text-[7px] font-black text-white" style={{backgroundColor: LAYER_COLORS[link.sourceLayer]}}>{LAYER_SHORT[link.sourceLayer]}</div>
                                                <div className="w-5 h-5 rounded-full border-2 border-slate-900 flex items-center justify-center text-[7px] font-black text-white" style={{backgroundColor: LAYER_COLORS[link.targetLayer]}}>{LAYER_SHORT[link.targetLayer]}</div>
                                            </div>
                                            <span className="text-[9px] font-mono text-slate-500">{link.sourceLayer} ➔ {link.targetLayer}</span>
                                        </div>
                                    </td>
                                    <td className="px-8 py-6">
                                        <p className="text-[11px] text-slate-400 font-medium leading-relaxed italic group-hover:text-slate-200 transition-colors">
                                            “{link.description}”
                                        </p>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    );
};
