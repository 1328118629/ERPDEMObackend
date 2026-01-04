
import React from 'react';
import { Card, Badge } from './SharedUI';

interface Props {
    operatorName: string;
    assetName: string;
    partnerName: string;
    skillLevel: number;
    healthScore: number;
}

export const MultidimensionalResonance: React.FC<Props> = ({ 
    operatorName, assetName, partnerName, skillLevel, healthScore 
}) => {
    return (
        <div className="relative w-full h-[500px] bg-slate-950 rounded-[3.5rem] border-[12px] border-slate-900 shadow-3xl flex items-center justify-center overflow-hidden">
            {/* 背景动态网格 */}
            <div className="absolute inset-0 opacity-20" style={{backgroundImage: 'radial-gradient(circle, #4f46e5 1px, transparent 1px)', backgroundSize: '40px 40px'}}></div>

            <div className="relative w-[400px] h-[400px]" style={{ transform: 'rotateX(55deg) rotateZ(-35deg)', transformStyle: 'preserve-3d' }}>
                
                {/* 🛡️ 顶层：技艺与绩效 (Identity Layer) */}
                <div 
                    className="absolute inset-x-0 top-0 h-40 bg-indigo-500/10 border-2 border-indigo-500/50 rounded-3xl backdrop-blur-md shadow-[0_0_50px_rgba(79,70,229,0.2)] flex flex-col items-center justify-center transition-all hover:translate-z-20 cursor-pointer group"
                    style={{ transform: 'translateZ(180px)' }}
                >
                    <div className="text-[10px] font-black text-indigo-400 uppercase tracking-[0.4em] mb-2">技艺成长层 (Skills)</div>
                    <div className="text-2xl font-black text-white">{operatorName}</div>
                    <div className="mt-4 flex gap-2">
                        {Array.from({length: 5}).map((_, i) => (
                            <div key={i} className={`w-3 h-3 rounded-full ${i < skillLevel/2 ? 'bg-indigo-400' : 'bg-white/10'}`}></div>
                        ))}
                    </div>
                    <div className="absolute -right-4 -top-4 opacity-0 group-hover:opacity-100 transition-opacity bg-indigo-600 px-3 py-1 rounded-lg text-[8px] font-black text-white">LTT 学习中</div>
                </div>

                {/* 🏭 中层：生产执行与物理实体 (Execution Layer) */}
                <div 
                    className="absolute inset-x-0 top-1/4 h-40 bg-emerald-500/10 border-2 border-emerald-500/50 rounded-3xl backdrop-blur-md shadow-[0_0_50px_rgba(16,185,129,0.2)] flex flex-col items-center justify-center transition-all hover:translate-z-10 cursor-pointer"
                    style={{ transform: 'translateZ(90px)' }}
                >
                    <div className="text-[10px] font-black text-emerald-400 uppercase tracking-[0.4em] mb-2">生产作业层 (Ops)</div>
                    <div className="text-xl font-black text-white italic">{assetName}</div>
                    <div className="text-[10px] text-emerald-300/60 font-bold mt-2 font-mono tracking-tighter">OEE: {(healthScore * 0.9).toFixed(1)}% | REALTIME</div>
                </div>

                {/* 🤝 底层：资产与外部契约 (Resource Layer) */}
                <div 
                    className="absolute inset-x-0 top-1/2 h-40 bg-slate-800/80 border-2 border-slate-700 rounded-3xl shadow-2xl flex flex-col items-center justify-center transition-all cursor-pointer"
                    style={{ transform: 'translateZ(0px)' }}
                >
                    <div className="text-[10px] font-black text-slate-500 uppercase tracking-[0.4em] mb-2">资产契约层 (Entity)</div>
                    <div className="text-sm font-bold text-slate-400 uppercase tracking-widest">{partnerName}</div>
                    <Badge status="SLA_ACTIVE" size="sm" />
                </div>

                {/* ⚡ 共振穿透轴 (The Causal Axis) */}
                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1 bg-gradient-to-b from-indigo-500 via-emerald-500 to-slate-700 h-[220px]" style={{ transform: 'rotateX(-90deg) translateZ(100px)' }}>
                    <div className="absolute top-0 w-4 h-4 bg-white rounded-full -left-[6px] blur-sm animate-pulse"></div>
                    <div className="absolute bottom-0 w-4 h-4 bg-white rounded-full -left-[6px] blur-sm animate-pulse"></div>
                </div>
            </div>

            {/* 图例说明 */}
            <div className="absolute bottom-10 left-10 space-y-4">
                <div className="bg-slate-900/80 p-6 rounded-[2rem] border border-white/5 backdrop-blur-xl">
                    <h5 className="text-[10px] font-black text-indigo-400 uppercase mb-4 tracking-widest">三维多维共振定义</h5>
                    <p className="text-[10px] text-slate-400 leading-relaxed font-medium">
                        系统不再视“工人”与“机器”为孤立节点，而是通过 <span className="text-white">Causal Axis (因果轴)</span> 穿透。<br/>
                        当底层的“维保契约”发生偏离时，会直接共振导致中层的“OEE 波动”，<br/>
                        最终在顶层形成“技艺成长”的负向惊奇值。
                    </p>
                </div>
            </div>
        </div>
    );
};
