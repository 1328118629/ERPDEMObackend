
import React, { useState, useMemo } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge } from '../../ui/components/SharedUI';

// ============================================================================
// 🏛️ 数字化业务中枢蓝图 (v8.5 中文演示版)
// ============================================================================

type LayerType = 'INTELLIGENCE' | 'CORE' | 'RESOURCE' | 'GOVERNANCE';

interface EntityDef {
    name: string;
    role: string;
    desc: string;
}

interface DomainNodeData {
    id: string;
    name: string;
    layer: LayerType;
    x: number;
    y: number;
    description: string;
    tables: {
        master: EntityDef;
        business: EntityDef;
        state: EntityDef;
        extension: EntityDef;
    };
    targets: string[]; 
}

// 分层标签中文映射
const LAYER_LABELS: Record<LayerType, string> = {
    'INTELLIGENCE': '智能决策层',
    'CORE': '核心执行层',
    'RESOURCE': '资源流转层',
    'GOVERNANCE': '合规治理层'
};

const ARCH_DATA: Record<string, DomainNodeData> = {
    'scm_brain': {
        id: 'scm_brain', name: '战略指挥塔 (SCM Brain)', layer: 'INTELLIGENCE', x: 450, y: -100,
        description: '全域经营大脑：基于 AI 算法进行“自制 vs 外包”战略分析，是系统的最高决策指挥中心。',
        targets: ['design', 'procurement', 'production'],
        tables: {
            master: { name: '经营看板快照', role: '身份主档', desc: '全域关键指标(KPI)的实时映射。' },
            business: { name: '决策策略矩阵', role: '计算引擎', desc: '存储自制/外包决策算法的参数模型。' },
            state: { name: '决策调整日志', role: '执行痕迹', desc: '记录人工对 AI 策略干预的历史过程。' },
            extension: { name: '算法模型配置', role: '参数扩展', desc: '神经网络学习率与预测置信度配置。' }
        }
    },

    'design': {
        id: 'design', name: '款式研发 (PLM)', layer: 'CORE', x: 150, y: 100,
        description: '创意与工艺源头：支持 CAD 图纸自动解析，通过积木化组件快速构建产品工艺标准 (TechPack)。',
        targets: ['production', 'inventory'],
        tables: {
            master: { name: '款式定义主档', role: '身份主档', desc: '定义款式编号、季节、主设计师等核心属性。' },
            business: { name: '工艺标准包', role: '逻辑核心', desc: '模块化 BOM 结构与标准工序流(SMV)。' },
            state: { name: '样衣迭代流水', role: '版本演进', desc: '记录从初样到大货样的完整修改路径。' },
            extension: { name: '客户感知画像', role: '数据增强', desc: '通过 AI 语义分析捕获的甲方修改意见倾向。' }
        }
    },
    'sales': {
        id: 'sales', name: '销售中心 (OMS)', layer: 'CORE', x: 450, y: 100,
        description: '全渠道履约中枢：实时同步全球各大电商平台订单，并自动驱动下游生产与物流链条。',
        targets: ['production', 'finance'],
        tables: {
            master: { name: '订单生命周期表', role: '流程主档', desc: '全网唯一的订单序列号及全流程状态。' },
            business: { name: '订单交易行项', role: '组合逻辑', desc: '商品明细、渠道优惠、单品利润率快照。' },
            state: { name: '合规审计凭证', role: '风控痕迹', desc: '记录所有针对订单的状态变更与修改行为。' },
            extension: { name: '渠道元数据', role: '数据镜像', desc: '存储外部平台推送到系统内的原始报文。' }
        }
    },
    'production': {
        id: 'production', name: '制造中心 (MOM)', layer: 'CORE', x: 450, y: 350,
        description: '工厂数字化底座：集成 APS 高级排产引擎，通过看板实时反馈产线 OEE、良率与产量。',
        targets: ['inventory', 'quality', 'finance'],
        tables: {
            master: { name: '生产工单主索引', role: '优先级引擎', desc: '定义工单排程优先级与设备指派规则。' },
            business: { name: '排产执行计划', role: '资源调度', desc: '精确到机器位与操作工的动态排期矩阵。' },
            state: { name: '车间实绩流', role: '实时感知', desc: '通过 IoT 设备实时捕捉的产量与设备心跳。' },
            extension: { name: '工艺标准快照', role: '规范对齐', desc: '生产启动瞬间锁定的技术包规范，确保一致性。' }
        }
    },

    'inventory': {
        id: 'inventory', name: '智能仓储 (WMS)', layer: 'RESOURCE', x: 150, y: 350,
        description: '多维库存平衡引擎：管理物理库存、在途库存、锁定库存、可用库存 (ATP) 的四维联动。',
        targets: ['logistics', 'procurement'],
        tables: {
            master: { name: '物料价值台账', role: '价值核算', desc: 'SKU 身份与实时移动平均成本(Moving Avg)。' },
            business: { name: '多模态余量表', role: '管道余量', desc: '物理 vs 逻辑库存的管道平衡实时模型。' },
            state: { name: '仓储异动明细', role: '不可篡改日志', desc: '出/入/转/库内移动的完整审计台账。' },
            extension: { name: '库位分配策略', role: '存储优化', desc: '由 AI 推荐的 ABC 分类库位优化策略。' }
        }
    },
    'procurement': {
        id: 'procurement', name: '供应协同 (SRM)', layer: 'RESOURCE', x: 750, y: 100,
        description: '物料供应闭环：基于 MRP 自动计算需求缺口，并在线完成供应商询价比价与合同签署。',
        targets: ['inventory', 'finance', 'supplier'],
        tables: {
            master: { name: '采购合同主表', role: '契约实体', desc: '法律意义上的采购订单与结算条款定义。' },
            business: { name: '需求对齐池', role: 'PMC 控制', desc: '待转化的采购申请(PR)与物料预留逻辑。' },
            state: { name: '履约事件链', role: '状态追溯', desc: '确认发货、到货通知、品质入库的事件流。' },
            extension: { name: '供应商画像', role: '能力评估', desc: '基于历史交期、质量得分的供应商能力模型。' }
        }
    },

    'quality': {
        id: 'quality', name: '质量控制 (QMS)', layer: 'GOVERNANCE', x: 750, y: 350,
        description: '全流程质量追溯：实现“人-机-料-法-环”的质量责任穿透，直接关联员工绩效分值。',
        targets: ['personnel', 'finance'],
        tables: {
            master: { name: '检验任务工单', role: '事件载体', desc: 'IQC/IPQC/FQC 等不同节点的任务定义。' },
            business: { name: '缺陷追溯矩阵', role: '责任定位', desc: '将不良点精确挂载到具体工序和责任人。' },
            state: { name: '返工与处置流', role: '闭环日志', desc: '记录不良品返修、报废、特采的处理过程。' },
            extension: { name: '抽样标准模型', role: '评分标准', desc: '基于 AQL 的自动判定规则与算法参数。' }
        }
    },
    'finance': {
        id: 'finance', name: '业财一体 (FICO)', layer: 'GOVERNANCE', x: 450, y: 550,
        description: '全生命周期财务穿透：从业务事件自动生成会计分录，实现单品盈利生命周期的“金钱之旅”追溯。',
        tables: {
            master: { name: '单品毛利主看板', role: '经营透视', desc: '实时核算每一个销售订单的利润贡献率。' },
            business: { name: '自动过账引擎', role: '映射规则', desc: '定义业务事件(如收货)与财务凭证的映射逻辑。' },
            state: { name: '标准化双分录', role: '合规账簿', desc: '符合国际审计标准的复式记账明细。' },
            extension: { name: '全生命周期追踪', role: '穿透分析', desc: '存储单项业务在各环节产生的隐形成本支出。' }
        },
        targets: []
    },
    'personnel': {
        id: 'personnel', name: '人力资源 (IAM)', layer: 'GOVERNANCE', x: 150, y: 550,
        description: '技艺驱动型绩效模型：不仅管理权限，更通过技艺标签和计件效率管理人才资本。',
        tables: {
            master: { name: '组织身份主档', role: '身份中心', desc: '工号、组织架构与职权级别的核心定义。' },
            business: { name: '技艺标签矩阵', role: '能力模型', desc: '记录员工掌握的特定缝纫机种或工艺能力。' },
            state: { name: '绩效实绩账单', role: '历史表现', desc: '基于产量的实时工资结算与质量得分历程。' },
            extension: { name: '行为安全策略', role: '合规风控', desc: '基于 RBAC 与 ABAC 的精细化权限访问控制。' }
        },
        targets: []
    }
};

const Connection: React.FC<{ start: {x:number, y:number}, end: {x:number, y:number} }> = ({ start, end }) => {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const path = `M ${start.x} ${start.y} C ${start.x + dx/2} ${start.y}, ${end.x - dx/2} ${end.y}, ${end.x} ${end.y}`;
    return (
        <g className="pointer-events-none">
            <path d={path} stroke="white" strokeWidth="8" fill="none" opacity="0.4" />
            <path d={path} stroke="#cbd5e1" strokeWidth="2" fill="none" strokeDasharray="5,5" markerEnd="url(#arrowhead)" />
        </g>
    );
};

const DomainNode: React.FC<{ data: DomainNodeData; selected: boolean; onClick: () => void }> = ({ data, selected, onClick }) => {
    const colors = { 'INTELLIGENCE': '#6366f1', 'CORE': '#2563eb', 'RESOURCE': '#0891b2', 'GOVERNANCE': '#475569' };
    return (
        <g transform={`translate(${data.x}, ${data.y})`} onClick={(e) => { e.stopPropagation(); onClick(); }} className="cursor-pointer group">
            {selected && <rect x="-90" y="-45" width="180" height="90" rx="20" fill="none" stroke={colors[data.layer]} strokeWidth="3" className="animate-pulse" />}
            <rect x="-85" y="-35" width="170" height="70" rx="16" fill="white" stroke={selected ? colors[data.layer] : '#f1f5f9'} strokeWidth={2} className="shadow-lg transition-all group-hover:-translate-y-1" />
            
            <g transform="translate(50, -25)">
                <circle r="3" fill="#10b981" /><circle cx="10" r="3" fill="#3b82f6" />
                <circle cy="10" r="3" fill="#f43f5e" /><circle cx="10" cy="10" r="3" fill="#f59e0b" />
            </g>

            <text y="-5" className="text-[12px] font-black fill-slate-800 text-center" textAnchor="middle">{data.name}</text>
            <text y="15" className="text-[9px] font-bold fill-slate-400 uppercase tracking-widest" textAnchor="middle">
                {LAYER_LABELS[data.layer]}
            </text>
        </g>
    );
};

const TableDetail: React.FC<{ title: string; subtitle: string; def: EntityDef; color: string }> = ({ title, subtitle, def, color }) => (
    <div className={`p-4 rounded-2xl border-l-4 ${color} bg-white shadow-sm mb-3 transition-all hover:scale-[1.02]`}>
        <div className="flex justify-between items-start mb-2">
            <span className="text-[9px] font-black text-slate-400 uppercase tracking-[0.2em]">{subtitle} 层级</span>
            <span className="text-[10px] font-mono font-bold bg-slate-900 text-white px-2 py-0.5 rounded-full">{def.name}</span>
        </div>
        <div className="text-[10px] font-black text-slate-700 bg-slate-100 inline-block px-1.5 py-0.5 rounded mb-2 underline decoration-blue-400 underline-offset-2">架构定位: {def.role}</div>
        <div className="text-xs text-slate-500 leading-relaxed font-medium">{def.desc}</div>
    </div>
);

const ArchitectureView: React.FC = () => {
    const [view, setView] = useState({ x: 350, y: 250, k: 0.75 });
    const [selectedId, setSelectedId] = useState<string>('scm_brain');
    const [isDragging, setIsDragging] = useState(false);
    const [lastPos, setLastPos] = useState({ x: 0, y: 0 });

    const nodes = Object.values(ARCH_DATA);
    const lines = useMemo(() => {
        const result: any[] = [];
        nodes.forEach(src => {
            src.targets?.forEach(tid => {
                const tgt = ARCH_DATA[tid];
                if (tgt) result.push({ key: `${src.id}-${tgt.id}`, start: {x: src.x + 80, y: src.y}, end: {x: tgt.x - 80, y: tgt.y} });
            });
        });
        return result;
    }, []);

    const handleMouseMove = (e: React.MouseEvent) => {
        if (!isDragging) return;
        const dx = e.clientX - lastPos.x;
        const dy = e.clientY - lastPos.y;
        setView(p => ({ ...p, x: p.x + dx, y: p.y + dy }));
        setLastPos({ x: e.clientX, y: e.clientY });
    };

    return (
        <div className="flex h-[calc(100vh-100px)] gap-6 animate-in fade-in select-none">
            <div className="flex-1 bg-[#F8FAFC] rounded-[2.5rem] border border-slate-200 shadow-inner relative overflow-hidden cursor-grab active:cursor-grabbing"
                 onWheel={(e) => setView(p => ({ ...p, k: Math.max(0.3, Math.min(2, p.k - e.deltaY * 0.001)) }))}
                 onMouseDown={(e) => { setIsDragging(true); setLastPos({ x: e.clientX, y: e.clientY }); }}
                 onMouseMove={handleMouseMove}
                 onMouseUp={() => setIsDragging(false)}
                 onMouseLeave={() => setIsDragging(false)}
            >
                <div className="absolute top-8 left-8 z-10 flex flex-col gap-2">
                    <h2 className="text-2xl font-black text-slate-900 tracking-tighter uppercase">全域业务感知神经网络 (Nexus Neural Network)</h2>
                    <div className="flex gap-2">
                        <Badge status="DDD 领域驱动使能" size="sm" />
                        <Badge status="QUAD_MODEL V8.5 架构标准" size="sm" />
                    </div>
                </div>

                <svg className="w-full h-full">
                    <defs>
                        <pattern id="dotGrid" width="40" height="40" patternUnits="userSpaceOnUse">
                            <circle cx="2" cy="2" r="1.5" fill="#e2e8f0" />
                        </pattern>
                        <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
                            <polygon points="0 0, 8 3.5, 0 7" fill="#cbd5e1" />
                        </marker>
                    </defs>
                    <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
                        <rect x="-5000" y="-5000" width="10000" height="10000" fill="url(#dotGrid)" />
                        {lines.map(l => <Connection key={l.key} start={l.start} end={l.end} />)}
                        {nodes.map(n => <DomainNode key={n.id} data={n} selected={selectedId === n.id} onClick={() => setSelectedId(n.id)} />)}
                    </g>
                </svg>

                <div className="absolute bottom-8 left-8 bg-white/80 backdrop-blur p-4 rounded-2xl border border-slate-200 text-[10px] font-bold text-slate-400 space-y-1">
                    <p>💡 提示：使用鼠标滚轮缩放，拖拽画布移动视图。</p>
                    <p>💡 提示：点击业务节点可探针底层 4-表 数据结构。</p>
                </div>
            </div>

            <aside className="w-[440px] flex-shrink-0 bg-white border border-slate-100 rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col p-8">
                {selectedId && ARCH_DATA[selectedId] ? (
                    <div className="flex flex-col h-full animate-in slide-in-from-right-4">
                        <div className="mb-8">
                            <div className="flex justify-between items-center mb-2">
                                <span className="text-[10px] font-black text-indigo-600 uppercase tracking-widest">核心业务域 (Bounded Context)</span>
                                <span className="text-[10px] font-mono font-bold text-slate-300">#{selectedId}</span>
                            </div>
                            <h2 className="text-3xl font-black text-slate-900 tracking-tighter uppercase">{ARCH_DATA[selectedId].name}</h2>
                            <p className="text-sm text-slate-500 mt-2 font-bold leading-relaxed">{ARCH_DATA[selectedId].description}</p>
                        </div>
                        
                        <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
                            <TableDetail title="Master" subtitle="核心主档 (Identity)" def={ARCH_DATA[selectedId].tables.master} color="border-emerald-500" />
                            <TableDetail title="Business" subtitle="业务策略 (Strategy)" def={ARCH_DATA[selectedId].tables.business} color="border-blue-500" />
                            <TableDetail title="State" subtitle="状态日志 (Journal)" def={ARCH_DATA[selectedId].tables.state} color="border-rose-500" />
                            <TableDetail title="Extension" subtitle="配置增强 (Context)" def={ARCH_DATA[selectedId].tables.extension} color="border-amber-500" />
                        </div>

                        <div className="mt-6 pt-6 border-t border-slate-100 flex items-center justify-between">
                            <div className="flex gap-1">
                                {[1,2,3,4].map(i => <div key={i} className="w-1.5 h-1.5 rounded-full bg-slate-200"></div>)}
                            </div>
                            <span className="text-[10px] font-black text-slate-400 uppercase">数据架构完整性 (Data Integrity): 100%</span>
                        </div>
                    </div>
                ) : <div className="h-full flex items-center justify-center text-slate-300 font-black italic">请在左侧选择业务节点以启动深度探测</div>}
            </aside>
        </div>
    );
};

export const topologyPlugin: PluginDefinition = {
    id: 'topology',
    name: '核心架构 (Graph)',
    version: '8.5.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z" /></svg>,
    component: ArchitectureView
};
