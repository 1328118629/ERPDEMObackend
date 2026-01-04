
import React from 'react';
import { Card, Badge, AIInsightBadge } from './SharedUI';
import { metaSchemaService, AlignmentNode } from '../../application/MetaSchemaService';

const StatusChip: React.FC<{ status: AlignmentNode['status'] }> = ({ status }) => {
    const config = {
        'IMPLEMENTED': { label: '已对齐 (SYNC)', color: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20' },
        'WIP': { label: '同步中 (WIP)', color: 'bg-amber-500/10 text-amber-500 border-amber-500/20' },
        'GAP': { label: '架构缺口 (GAP)', color: 'bg-rose-500/10 text-rose-500 border-rose-500/20' }
    };
    const c = config[status];
    return (
        <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest border ${c.color}`}>
            {c.label}
        </span>
    );
};

export const GapAnalysisDashboard: React.FC = () => {
    const nodes = metaSchemaService.getDetailedAlignmentMap();

    return (
        <div className="space-y-12 animate-in fade-in duration-1000">
            {/* 📊 对账矩阵 */}
            <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[3.5rem] bg-white">
                <header className="bg-slate-900 px-12 py-10 flex justify-between items-end">
                    <div>
                        <h3 className="text-3xl font-black text-white uppercase tracking-tighter italic leading-none mb-3">全景对账矩阵</h3>
                        <p className="text-slate-500 text-[10px] font-black uppercase tracking-[0.4em]">Integrated Business Alignment Matrix (V2)</p>
                    </div>
                    <div className="flex gap-6">
                        <div className="text-right">
                            <div className="text-[10px] font-black text-slate-500 uppercase mb-1">对齐完整度</div>
                            <div className="text-2xl font-black text-emerald-400 italic">65%</div>
                        </div>
                        <div className="text-right">
                            <div className="text-[10px] font-black text-slate-500 uppercase mb-1">关键缺口</div>
                            <div className="text-2xl font-black text-rose-400 italic">02</div>
                        </div>
                    </div>
                </header>

                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead className="bg-slate-50 border-b border-slate-100 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                            <tr>
                                <th className="px-12 py-6">全景功能板块 (图2)</th>
                                <th className="px-8 py-6">细分功能项</th>
                                <th className="px-8 py-6">对齐状态</th>
                                <th className="px-8 py-6">4-Table 物理映射</th>
                                <th className="px-12 py-6">演进备注</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {nodes.map(node => (
                                <tr key={node.id} className="hover:bg-slate-50/50 transition-colors group">
                                    <td className="px-12 py-10">
                                        <div className="flex items-center gap-4">
                                            <div className={`w-2 h-8 rounded-full ${node.status === 'IMPLEMENTED' ? 'bg-emerald-500' : node.status === 'WIP' ? 'bg-amber-500' : 'bg-rose-500'}`}></div>
                                            <div>
                                                <div className="font-black text-slate-900 text-lg uppercase tracking-tight">{node.label}</div>
                                                <div className="text-[9px] text-slate-400 font-bold uppercase mt-1">Domain: {node.section}</div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-8 py-10">
                                        <div className="flex flex-wrap gap-2 max-w-xs">
                                            {node.subFeatures.map((f, i) => (
                                                <span key={i} className="px-2 py-0.5 bg-slate-100 text-slate-500 text-[9px] font-bold rounded-md border border-slate-200 uppercase">
                                                    {f}
                                                </span>
                                            ))}
                                        </div>
                                    </td>
                                    <td className="px-8 py-10">
                                        <StatusChip status={node.status} />
                                    </td>
                                    <td className="px-8 py-10">
                                        {node.mapping ? (
                                            <div className="space-y-1.5">
                                                {node.mapping.master && <div className="text-[10px] font-mono"><span className="text-emerald-500 font-black">M:</span> {node.mapping.master}</div>}
                                                {node.mapping.business && <div className="text-[10px] font-mono"><span className="text-blue-500 font-black">B:</span> {node.mapping.business}</div>}
                                                {node.mapping.state && <div className="text-[10px] font-mono"><span className="text-rose-500 font-black">S:</span> {node.mapping.state}</div>}
                                            </div>
                                        ) : (
                                            <span className="text-[10px] text-slate-300 italic">未建立物理映射</span>
                                        )}
                                    </td>
                                    <td className="px-12 py-10">
                                        <p className="text-xs text-slate-500 leading-relaxed font-medium italic border-l-2 border-slate-100 pl-4 group-hover:border-indigo-400 transition-colors">
                                            “{node.description}”
                                        </p>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </Card>

            {/* 🛡️ 治理洞察卡片 */}
            <div className="grid grid-cols-12 gap-10">
                <div className="col-span-8">
                    <AIInsightBadge text="Titans 演进建议：全景图对比显示，系统目前最严重的‘逻辑断层’在于 [商品企划] 段。由于缺乏波段规划数据，生产排产目前完全被动响应 [订单需求]，无法实现战略性的 [产能预占]。建议下阶段优先补齐 PlanningMaster 及其对应的 Business 算法层。" />
                </div>
                <div className="col-span-4">
                    <Card className="p-8 bg-indigo-600 text-white rounded-[2.5rem] shadow-2xl relative overflow-hidden h-full">
                        <div className="absolute right-0 top-0 p-8 opacity-10 text-6xl">🛠️</div>
                        <h4 className="text-[11px] font-black uppercase tracking-[0.3em] mb-6">下阶段对齐指令 (Roadmap)</h4>
                        <ul className="space-y-4 relative z-10">
                            <li className="flex items-start gap-3">
                                <span className="text-xs">1.</span>
                                <p className="text-xs font-bold leading-relaxed">建立 [样衣评审] 状态机：将 ReviewLog 与 StyleMaster 互锁。</p>
                            </li>
                            <li className="flex items-start gap-3">
                                <span className="text-xs">2.</span>
                                <p className="text-xs font-bold leading-relaxed">实装 [QC 质检] 强制扣款逻辑：State 表坏点自动发送 FICO 结算请求。</p>
                            </li>
                        </ul>
                    </Card>
                </div>
            </div>
        </div>
    );
};
