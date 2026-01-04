
import React, { useMemo } from 'react';
import { DomainContextMeta, TableLayer } from '../../application/MetaSchemaService';

const LAYER_COLORS: Record<TableLayer, string> = {
    'MASTER': '#10b981', 'BUSINESS': '#3b82f6', 'STATE': '#f43f5e', 'EXTENSION': '#f59e0b'
};

const TIER_Y: Record<string, number> = {
    'STRATEGY': 80,      // 战略
    'COMMERCIAL': 220,    // 商流
    'EXECUTION': 420,     // 物流与执行
    'GOVERNANCE': 650     // 财务与资源治理
};

interface NodePos {
    id: string;
    x: number;
    y: number;
}

interface Props {
    mesh: DomainContextMeta[];
}

export const GlobalTopologyGraph: React.FC<Props> = ({ mesh }) => {
    // 🎨 优化后的节点坐标分布
    const nodePositions: NodePos[] = useMemo(() => [
        // STRATEGY
        { id: 'SCM_BRAIN', x: 450, y: TIER_Y.STRATEGY },
        
        // COMMERCIAL
        { id: 'SALES', x: 250, y: TIER_Y.COMMERCIAL },
        { id: 'PARTNER_NETWORK', x: 650, y: TIER_Y.COMMERCIAL },
        
        // EXECUTION
        { id: 'PRODUCTION', x: 450, y: TIER_Y.EXECUTION }, // 生产移至中心作为枢纽
        { id: 'QUALITY', x: 200, y: TIER_Y.EXECUTION },
        { id: 'INVENTORY', x: 700, y: TIER_Y.EXECUTION },
        { id: 'LOGISTICS', x: 800, y: TIER_Y.COMMERCIAL + 100 },
        
        // GOVERNANCE
        { id: 'FINANCE', x: 450, y: TIER_Y.GOVERNANCE },
        { id: 'PERSONNEL', x: 150, y: TIER_Y.GOVERNANCE },
        { id: 'ASSETS', x: 750, y: TIER_Y.GOVERNANCE }
    ], []);

    const allLinks = mesh.flatMap(m => m.dependencies);

    return (
        <div className="w-full h-[800px] bg-[#020617] rounded-[4rem] border-[12px] border-[#0f172a] shadow-3xl relative overflow-hidden flex items-center justify-center">
            {/* 🏷️ 分层标注 */}
            <div className="absolute inset-0 flex flex-col justify-between py-12 px-10 pointer-events-none opacity-40">
                {Object.keys(TIER_Y).map(tier => (
                    <div key={tier} className="border-b border-white/5 pb-2">
                        <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest">{tier} LAYER</span>
                    </div>
                ))}
            </div>

            <svg viewBox="0 0 950 800" className="w-full h-full">
                <defs>
                    <marker id="topo-arrow" markerWidth="5" markerHeight="5" refX="25" refY="2.5" orient="auto">
                        <path d="M0,0 L5,2.5 L0,5" fill="#6366f1" />
                    </marker>
                    <filter id="glow">
                        <feGaussianBlur stdDeviation="2.5" result="coloredBlur"/>
                        <feMerge><feMergeNode in="coloredBlur"/><feMergeNode in="SourceGraphic"/></feMerge>
                    </filter>
                    <filter id="resource-glow">
                        <feGaussianBlur stdDeviation="1.5" result="blur"/>
                        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
                    </filter>
                </defs>

                {/* 🔗 链路渲染 (增强资源与生产连接) */}
                {allLinks.map((link, i) => {
                    const start = nodePositions.find(p => p.id === link.source);
                    const end = nodePositions.find(p => p.id === link.target);
                    if (!start || !end) return null;

                    const isResourceInput = (link.source === 'PERSONNEL' || link.source === 'ASSETS') && link.target === 'PRODUCTION';
                    const isFinancial = link.source === 'FINANCE' || link.target === 'FINANCE';
                    const isOutput = link.source === 'PRODUCTION' && link.target === 'INVENTORY';
                    
                    const dx = end.x - start.x;
                    const dy = end.y - start.y;
                    const path = `M ${start.x} ${start.y} C ${start.x + dx/4} ${start.y + dy/2}, ${end.x - dx/4} ${end.y - dy/2}, ${end.x} ${end.y}`;

                    return (
                        <g key={i} className="group/link">
                            <path 
                                d={path} 
                                fill="none" 
                                stroke={isResourceInput ? "#f59e0b" : isOutput ? "#10b981" : isFinancial ? "#818cf8" : "#1e293b"} 
                                strokeWidth={isResourceInput || isOutput ? "3" : "1.2"}
                                strokeDasharray={isResourceInput ? "4,2" : isFinancial ? "4,4" : "0"}
                                className="opacity-40 transition-all group-hover/link:opacity-100"
                                markerEnd="url(#topo-arrow)"
                            />
                            {/* 标签 */}
                            <g transform={`translate(${(start.x + end.x)/2}, ${(start.y + end.y)/2}) scale(0.75)`}>
                                <rect x="-35" y="-8" width="70" height="16" rx="8" fill="#0f172a" stroke="#1e293b" />
                                <text textAnchor="middle" y="3" className="text-[7px] font-black fill-slate-400 uppercase tracking-tighter">{link.protocol}</text>
                            </g>
                        </g>
                    );
                })}

                {/* 🧠 节点渲染 */}
                {nodePositions.map(node => {
                    const meta = mesh.find(m => m.id === node.id);
                    if (!meta) return null;

                    const isCore = node.id === 'PRODUCTION' || node.id === 'FINANCE';
                    const isResource = node.id === 'PERSONNEL' || node.id === 'ASSETS';

                    return (
                        <g key={node.id} transform={`translate(${node.x}, ${node.y})`} className="cursor-pointer group">
                            <rect 
                                x="-65" y="-35" width="130" height="70" rx="20" 
                                fill="#0f172a" stroke={isCore ? "#6366f1" : isResource ? "#f59e0b" : "#334155"} strokeWidth="2"
                                className="transition-all group-hover:stroke-indigo-400"
                                filter={isCore ? "url(#glow)" : isResource ? "url(#resource-glow)" : ""}
                            />
                            
                            {/* 4-Table 状态指示灯 */}
                            <g transform="translate(-40, 22)">
                                {(['MASTER', 'BUSINESS', 'STATE', 'EXTENSION'] as TableLayer[]).map((layer, idx) => (
                                    <circle key={idx} cx={idx * 26} r="2.5" fill={LAYER_COLORS[layer]} />
                                ))}
                            </g>

                            <text textAnchor="middle" y="-5" className="text-[11px] font-black fill-white tracking-tighter uppercase">{meta.name.split(' ')[0]}</text>
                            <text textAnchor="middle" y="7" className="text-[6px] font-bold fill-slate-500 tracking-[0.2em]">{node.id}</text>
                        </g>
                    );
                })}
            </svg>

            {/* 🧭 图例 */}
            <div className="absolute bottom-10 right-10 space-y-4">
                <div className="bg-slate-900/90 border border-white/5 p-6 rounded-[2.5rem] backdrop-blur-xl shadow-2xl">
                    <h5 className="text-[9px] font-black text-indigo-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse"></span>
                        制造资源协同模型
                    </h5>
                    <div className="space-y-3">
                        <div className="flex items-center gap-3"><div className="w-4 h-0.5 bg-amber-500 border-t border-dashed border-amber-300"></div><span className="text-[8px] font-bold text-slate-300">资源输入: 人力/设备分配</span></div>
                        <div className="flex items-center gap-3"><div className="w-4 h-0.5 bg-emerald-500"></div><span className="text-[8px] font-bold text-slate-300">执行输出: 完工入库</span></div>
                        <div className="flex items-center gap-3"><div className="w-4 h-0.5 bg-indigo-400 border-t border-dashed border-indigo-200"></div><span className="text-[8px] font-bold text-slate-300">价值反馈: 成本与薪酬</span></div>
                    </div>
                </div>
            </div>
        </div>
    );
};
