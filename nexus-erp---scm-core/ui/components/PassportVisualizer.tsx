
import React from 'react';
import { Card, Badge } from './SharedUI';
import { TraceToken } from '../../types';

interface PassportProps {
    token: TraceToken;
    ancestry: string; // 溯源：比如来自 SO-992
    status: string;
}

/**
 * 🛂 ID 护照可视化器
 * 展示这个 ID 是在哪个环节被“创造”并“签证”的。
 */
export const PassportVisualizer: React.FC<PassportProps> = ({ token, ancestry, status }) => {
    return (
        <Card className="bg-slate-900 border-none p-10 rounded-[3rem] shadow-3xl relative overflow-hidden text-white group">
            {/* 背景水印 */}
            <div className="absolute -right-10 -bottom-10 opacity-5 text-[150px] font-black italic select-none">PASSPORT</div>
            
            <header className="flex justify-between items-start mb-12 relative z-10">
                <div>
                    <div className="flex items-center gap-4 mb-3">
                        <div className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></div>
                        <span className="text-[10px] font-black text-slate-500 uppercase tracking-[0.4em]">Nexus Verified Identity</span>
                    </div>
                    <h2 className="text-4xl font-black tracking-tighter font-mono">{token.globalId}</h2>
                </div>
                <Badge status={status} size="md" />
            </header>

            <div className="grid grid-cols-2 gap-12 relative z-10">
                <div className="space-y-6">
                    <div>
                        <label className="text-[9px] font-black text-slate-500 uppercase tracking-widest block mb-2">起源域 (Origin)</label>
                        <div className="text-xl font-bold text-indigo-400">{token.originDomain}</div>
                    </div>
                    <div>
                        <label className="text-[9px] font-black text-slate-500 uppercase tracking-widest block mb-2">诞生时间 (Born)</label>
                        <div className="text-sm font-mono text-slate-300">{token.birthDate.toLocaleString()}</div>
                    </div>
                </div>

                <div className="p-6 bg-white/5 rounded-3xl border border-white/5 backdrop-blur-md">
                    <label className="text-[9px] font-black text-indigo-400 uppercase tracking-widest block mb-4 italic">因果锚点 (Ancestry)</label>
                    <div className="flex items-center gap-4">
                        <div className="text-3xl">🧬</div>
                        <div>
                            <div className="text-xs font-black text-white">需求源: {ancestry}</div>
                            <p className="text-[10px] text-slate-500 mt-1 italic">该 ID 由商流域 SO 直接派生</p>
                        </div>
                    </div>
                </div>
            </div>

            <div className="mt-12 pt-8 border-t border-white/5 flex justify-between items-center relative z-10">
                <div className="text-[8px] font-bold text-slate-600 uppercase tracking-[0.3em]">签证记录 (Visa Stamps): 4 Tables Synced</div>
                <div className="flex -space-x-2">
                    {[1,2,3,4].map(i => (
                        <div key={i} className="w-8 h-8 rounded-full bg-slate-800 border-2 border-slate-900 flex items-center justify-center text-[10px] font-black text-slate-500 group-hover:border-indigo-500 transition-all cursor-help" title={`Table Layer ${i}`}>
                            {i}
                        </div>
                    ))}
                </div>
            </div>
        </Card>
    );
};
