
import React from 'react';
import { Badge, AIInsightBadge } from './SharedUI';
import { metaSchemaService } from '../../application/MetaSchemaService';

export const DirectedPanoramaGraph: React.FC = () => {
    const { nodes, links } = metaSchemaService.getDirectedPanorama();

    return (
        <div className="w-full bg-slate-950 rounded-[4rem] p-12 border-[12px] border-slate-900 shadow-3xl relative overflow-hidden flex flex-col">
            <header className="mb-10 flex justify-between items-start">
                <div>
                    <h3 className="text-2xl font-black text-white uppercase tracking-tighter italic">业务全景对账图 (Panorama Alignment)</h3>
                    <p className="text-[10px] text-slate-500 font-bold uppercase mt-2 border-l-4 border-indigo-500 pl-4">
                        红色虚线：全景图定义的理想业务闭环在当前代码中尚未建立调用 (Logic Gaps)
                    </p>
                </div>
            </header>

            <div className="relative h-[450px] mt-10">
                <svg viewBox="0 0 1000 400" className="w-full h-full">
                    <defs>
                        <marker id="arrow-gray" markerWidth="10" markerHeight="7" refX="28" refY="3.5" orient="auto">
                            <polygon points="0 0, 10 3.5, 0 7" fill="#334155" />
                        </marker>
                        <marker id="arrow-broken" markerWidth="10" markerHeight="7" refX="28" refY="3.5" orient="auto">
                            <polygon points="0 0, 10 3.5, 0 7" fill="#f43f5e" />
                        </marker>
                    </defs>

                    {links.map((link, i) => {
                        const fromIdx = nodes.findIndex(n => n.id === link.from);
                        const toIdx = nodes.findIndex(n => n.id === link.to);
                        if (fromIdx === -1 || toIdx === -1) return null;

                        const x1 = 100 + fromIdx * 80;
                        const y1 = 200 + (fromIdx % 2 === 0 ? -40 : 40);
                        const x2 = 100 + toIdx * 80;
                        const y2 = 200 + (toIdx % 2 === 0 ? -40 : 40);

                        return (
                            <path 
                                key={i}
                                d={`M ${x1} ${y1} L ${x2} ${y2}`}
                                fill="none"
                                stroke={link.isLogicBroken ? "#f43f5e" : "#334155"}
                                strokeWidth="2"
                                strokeDasharray={link.isLogicBroken ? "5,5" : "0"}
                                markerEnd={`url(#${link.isLogicBroken ? 'arrow-broken' : 'arrow-gray'})`}
                                className={link.isLogicBroken ? "animate-pulse" : ""}
                            />
                        );
                    })}

                    {nodes.map((node, i) => {
                        const x = 100 + i * 80;
                        const y = 200 + (i % 2 === 0 ? -40 : 40);
                        const isDone = node.status === 'IMPLEMENTED';
                        const isGap = node.status === 'GAP';

                        return (
                            <g key={node.id} transform={`translate(${x}, ${y})`} className="group cursor-help">
                                <circle 
                                    r="30" 
                                    fill={isDone ? "#6366f1" : isGap ? "#0f172a" : "#fbbf24"} 
                                    stroke={isGap ? "#1e293b" : "none"}
                                    strokeWidth="2"
                                    className="transition-transform group-hover:scale-110"
                                />
                                <text 
                                    textAnchor="middle" y="4" 
                                    className="text-[8px] font-black fill-white pointer-events-none uppercase tracking-tighter"
                                >
                                    {node.label}
                                </text>
                            </g>
                        );
                    })}
                </svg>
            </div>

            <footer className="mt-12 grid grid-cols-3 gap-8 border-t border-white/5 pt-10">
                <div className="space-y-2">
                    <div className="text-[10px] font-black text-indigo-400 uppercase">实装进度</div>
                    <div className="text-2xl font-black text-white italic">{(nodes.filter(n => n.status === 'IMPLEMENTED').length / nodes.length * 100).toFixed(0)}%</div>
                </div>
                <div className="col-span-2">
                    <AIInsightBadge text="架构对账结论：代码审计显示目前的 4-Table 结构在‘生产’与‘质检’环节存在逻辑断层。图 2 要求的‘质量互锁’尚未在 Service 层建立强制依赖。" />
                </div>
            </footer>
        </div>
    );
};
