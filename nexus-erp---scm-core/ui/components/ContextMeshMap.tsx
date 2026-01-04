
import React from 'react';
import { DomainContextMeta, DomainLink, TableLayer } from '../../application/MetaSchemaService';

const LAYER_COLORS: Record<TableLayer, string> = {
    'MASTER': '#10b981',   // Emerald
    'BUSINESS': '#3b82f6', // Blue
    'STATE': '#f43f5e',    // Rose
    'EXTENSION': '#f59e0b' // Amber
};

interface Props {
    activeDomainId: string;
    mesh: DomainContextMeta[];
}

export const ContextMeshMap: React.FC<Props> = ({ activeDomainId, mesh }) => {
    const activeDomain = mesh.find(d => d.id === activeDomainId);
    if (!activeDomain) return null;

    // 筛选出与当前领域相关的连接
    const relatedLinks = mesh.flatMap(d => d.dependencies).filter(l => 
        l.source === activeDomainId || l.target === activeDomainId
    );

    // 计算简单的环形布局位置
    const centerX = 400;
    const centerY = 300;
    const radius = 220;

    // 核心修复：确保 involvedIds 都在 mesh 中定义
    const domainsInvolvedIds = Array.from(new Set([
        activeDomainId,
        ...relatedLinks.map(l => l.source === activeDomainId ? l.target : l.source)
    ])).filter(id => mesh.some(m => m.id === id));

    const positions: Record<string, {x: number, y: number}> = {};
    domainsInvolvedIds.forEach((id, i) => {
        if (id === activeDomainId) {
            positions[id] = { x: centerX, y: centerY };
        } else {
            const angle = (i / (domainsInvolvedIds.length - 1)) * Math.PI * 2;
            positions[id] = {
                x: centerX + Math.cos(angle) * radius,
                y: centerY + Math.sin(angle) * radius
            };
        }
    });

    return (
        <svg viewBox="0 0 800 600" className="w-full h-full animate-in zoom-in-95 duration-500">
            <defs>
                <marker id="arrow" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
                    <polygon points="0 0, 10 3.5, 0 7" fill="#cbd5e1" />
                </marker>
                <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur in="SourceAlpha" stdDeviation="3" />
                    <feOffset dx="2" dy="2" result="offsetblur" />
                    <feComponentTransfer><feFuncA type="linear" slope="0.1"/></feComponentTransfer>
                    <feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge>
                </filter>
            </defs>

            {/* 绘制连线 */}
            {relatedLinks.map((link, i) => {
                const start = positions[link.source];
                const end = positions[link.target];
                if (!start || !end) return null;

                const isOutgoing = link.source === activeDomainId;
                
                return (
                    <g key={i}>
                        <path 
                            d={`M ${start.x} ${start.y} Q ${(start.x+end.x)/2 + 20} ${(start.y+end.y)/2 - 20} ${end.x} ${end.y}`}
                            fill="none" 
                            stroke={isOutgoing ? "#6366f1" : "#e2e8f0"} 
                            strokeWidth={isOutgoing ? "3" : "2"}
                            strokeDasharray={isOutgoing ? "0" : "5,5"}
                            markerEnd="url(#arrow)"
                            className="transition-all duration-1000"
                        />
                        {/* 连线上的协议标签 */}
                        <g transform={`translate(${(start.x + end.x) / 2}, ${(start.y + end.y) / 2})`}>
                            <rect 
                                x="-45" y="-12" width="90" height="24" rx="12" 
                                fill="white" stroke="#f1f5f9" filter="url(#shadow)"
                            />
                            <text 
                                textAnchor="middle" y="4"
                                className="text-[9px] font-black fill-indigo-600 uppercase tracking-tighter"
                            >
                                {link.protocol}
                            </text>
                        </g>
                    </g>
                );
            })}

            {/* 绘制领域节点 */}
            {domainsInvolvedIds.map(id => {
                const pos = positions[id];
                const dMeta = mesh.find(m => m.id === id);
                if (!dMeta) return null; // 防御性检查

                const isActive = id === activeDomainId;

                return (
                    <g key={id} transform={`translate(${pos.x}, ${pos.y})`} className="cursor-pointer">
                        <rect 
                            x="-75" y="-45" width="150" height="90" rx="24" 
                            fill={isActive ? "#0f172a" : "white"} 
                            stroke={isActive ? "#6366f1" : "#f1f5f9"} 
                            strokeWidth={isActive ? "4" : "2"}
                            filter="url(#shadow)"
                            className="transition-all hover:scale-105"
                        />
                        <text 
                            textAnchor="middle" y="-10"
                            className={`text-[13px] font-black ${isActive ? 'fill-white' : 'fill-slate-900'} uppercase`}
                        >
                            {dMeta.name.split(' ')[0]}
                        </text>
                        <text 
                            textAnchor="middle" y="15"
                            className={`text-[9px] font-bold ${isActive ? 'fill-indigo-400' : 'fill-slate-400'} uppercase tracking-widest`}
                        >
                            {dMeta.roles[0]}
                        </text>
                        
                        {/* 4-Table 健康指示灯组 */}
                        <g transform="translate(-45, 30)">
                            {['MASTER', 'BUSINESS', 'STATE', 'EXTENSION'].map((layer, idx) => (
                                <circle 
                                    key={idx} 
                                    cx={idx * 30} 
                                    r="4" 
                                    fill={LAYER_COLORS[layer as TableLayer]} 
                                    className="animate-pulse"
                                    style={{ animationDelay: `${idx * 200}ms` }}
                                />
                            ))}
                        </g>
                    </g>
                );
            })}
        </svg>
    );
};
