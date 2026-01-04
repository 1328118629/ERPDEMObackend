
import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Button, Badge, UniversalFormModal, FormField } from '../../ui/components/SharedUI';
import { supplyChainService, ScmKpi, DefenseLineData, MakeOrBuyAnalysis, ScmExecutionRow } from '../../application/SupplyChainService';
import { supplierService } from '../../application/SupplierService'; 
import { ProcurementView } from '../procurement/ProcurementPlugin';
import { SupplierView } from '../supplier/SupplierPlugin';
import { QualityView } from '../quality/QualityPlugin';
import { LogisticsView } from '../logistics/LogisticsPlugin';
import { InventoryView } from '../inventory/InventoryPlugin';
import { ProductionView } from '../production/ProductionPlugin';
import { InboundReceivingView } from '../inbound/InboundAiPlugin';
import { AssetView } from '../asset/AssetPlugin';
import { GoLiveMvpView, GoLiveCompanySize, ScmTabId } from './GoLiveMvpView';

// 注入外部组件，DashboardPlugin 中已定义，这里用于 SCM 内的探针
import { dashboardPlugin } from '../dashboard/DashboardPlugin';

const STORAGE_KEYS = {
    scmActiveTab: 'nexus:scm:activeTab',
} as const;

function safeGetStorage(key: string): string {
    try {
        return typeof window !== 'undefined' ? String(window.localStorage.getItem(key) || '') : '';
    } catch {
        return '';
    }
}

function safeRemoveStorage(key: string): void {
    try {
        if (typeof window !== 'undefined') window.localStorage.removeItem(key);
    } catch {
        // ignore
    }
}

const DefenseShield: React.FC<{ data: DefenseLineData }> = ({ data }) => {
    return (
        <div className="grid grid-cols-3 gap-4 mb-6">
            <div className="bg-gradient-to-br from-blue-50 to-white p-4 rounded-xl border border-blue-100 relative overflow-hidden group hover:shadow-md transition-all">
                <div className="absolute right-0 top-0 opacity-10 text-6xl">🔭</div>
                <h4 className="text-xs font-bold text-blue-500 uppercase tracking-wider mb-1">第一道防线 (Line 1)</h4>
                <div className="text-lg font-bold text-slate-800">需求预测与规划</div>
                <div className="mt-3 flex items-end gap-2">
                    <span className="text-3xl font-black text-blue-600">{data.line1_forecastAccuracy}%</span>
                    <span className="text-xs text-slate-500 mb-1">预测准确率</span>
                </div>
                <div className="w-full bg-blue-100 h-1.5 rounded-full mt-2"><div className="bg-blue-600 h-1.5 rounded-full" style={{ width: `${data.line1_forecastAccuracy}%` }}></div></div>
            </div>

            <div className="bg-gradient-to-br from-emerald-50 to-white p-4 rounded-xl border border-emerald-100 relative overflow-hidden group hover:shadow-md transition-all">
                <div className="absolute right-0 top-0 opacity-10 text-6xl">🏰</div>
                <h4 className="text-xs font-bold text-emerald-500 uppercase tracking-wider mb-1">第二道防线 (Line 2)</h4>
                <div className="text-lg font-bold text-slate-800">库存缓冲机制</div>
                <div className="mt-3 flex items-end gap-2">
                    <span className="text-3xl font-black text-emerald-600">{data.line2_safetyStockCoverage}%</span>
                    <span className="text-xs text-slate-500 mb-1">安全库存覆盖</span>
                </div>
                <div className="w-full bg-emerald-100 h-1.5 rounded-full mt-2"><div className="bg-emerald-600 h-1.5 rounded-full" style={{ width: `${data.line2_safetyStockCoverage}%` }}></div></div>
            </div>

            <div className="bg-gradient-to-br from-amber-50 to-white p-4 rounded-xl border border-amber-100 relative overflow-hidden group hover:shadow-md transition-all">
                <div className="absolute right-0 top-0 opacity-10 text-6xl">🔥</div>
                <h4 className="text-xs font-bold text-amber-600 uppercase tracking-wider mb-1">第三道防线 (Line 3)</h4>
                <div className="text-lg font-bold text-slate-800">交付敏捷度</div>
                <div className="mt-3 flex items-end gap-2">
                    <span className={`text-3xl font-black ${data.line3_expediteRatio > 10 ? 'text-rose-600' : 'text-amber-600'}`}>{data.line3_expediteRatio}%</span>
                    <span className="text-xs text-slate-500 mb-1">紧急插单比</span>
                </div>
                <div className="w-full bg-amber-100 h-1.5 rounded-full mt-2"><div className={`h-1.5 rounded-full ${data.line3_expediteRatio > 10 ? 'bg-rose-500' : 'bg-amber-500'}`} style={{ width: `${data.line3_expediteRatio * 2}%` }}></div></div>
            </div>
        </div>
    );
};

const ScmControlTower: React.FC<{ onNavigate: (m: string) => void }> = ({ onNavigate }) => {
    const tabs: Array<{ id: ScmTabId; label: string }> = [
        { id: 'STRATEGY', label: '🧠 战略控制塔' },
        { id: 'GOLIVE', label: '🚀 Go-Live MVP' },
        { id: 'INVENTORY', label: '📦 库存中心 (WMS)' },
        { id: 'PRODUCTION', label: '🧵 生产排产 (MOM)' },
        { id: 'PROCUREMENT', label: '🛒 采购执行' },
        { id: 'SUPPLIER', label: '🤝 供应商 (SRM)' },
        { id: 'QUALITY', label: '🛡️ 质量管理 (QMS)' },
        { id: 'LOGISTICS', label: '🚚 物流履约 (TMS)' },
        { id: 'INBOUND', label: '📥 入库工作站 (GR)' },
        { id: 'ASSETS', label: '🏭 设备资产 (EAM)' }
    ];
    
    const [activeTab, setActiveTab] = useState<ScmTabId>('STRATEGY');
    const [companySize, setCompanySize] = useState<GoLiveCompanySize>(5);
    const [executionRows, setExecutionRows] = useState<ScmExecutionRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [kpi, setKpi] = useState<ScmKpi | null>(null);
    const [defenseData, setDefenseData] = useState<DefenseLineData | null>(null);
    const [strategyAnalysis, setStrategyAnalysis] = useState<MakeOrBuyAnalysis[]>([]);
    const [showSupplierModal, setShowSupplierModal] = useState(false);
    
    // 探针状态注入
    const [probingId, setProbingId] = useState<string | null>(null);

    const refreshStrategy = async () => {
        setLoading(true);
        const [k, def, strat, exec] = await Promise.all([
            supplyChainService.getKPIs(),
            supplyChainService.getDefenseMetrics(),
            supplyChainService.getMakeVsBuyAnalysis(),
            supplyChainService.getExecutionView()
        ]);
        setKpi(k); setDefenseData(def); setStrategyAnalysis(strat); setExecutionRows(exec);
        setLoading(false);
    };

    useEffect(() => { if (activeTab === 'STRATEGY') refreshStrategy(); }, [activeTab]);

    useEffect(() => {
        const raw = safeGetStorage(STORAGE_KEYS.scmActiveTab).trim();
        if (!raw) return;
        const wanted = raw as ScmTabId;
        if (tabs.some(t => t.id === wanted)) {
            setActiveTab(wanted);
        }
        safeRemoveStorage(STORAGE_KEYS.scmActiveTab);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <div className="space-y-6 animate-in fade-in pb-12 h-full flex flex-col relative">
            
            {/* 注入 Dashboard 的探针组件 */}
            {probingId && <dashboardPlugin.component id={probingId} onNavigate={onNavigate} onClose={() => setProbingId(null)} isProbeMode={true} />}

            <div className="flex flex-col gap-4">
                <div className="flex justify-between items-center flex-shrink-0">
                    <div>
                        <h1 className="text-3xl font-bold text-slate-900">供应链大脑 (SCM Brain)</h1>
                        <p className="text-slate-500 mt-1 text-sm font-medium italic border-l-4 border-indigo-500 pl-4 uppercase tracking-widest text-[10px]">Strategic Command & Integration Center</p>
                    </div>
                </div>

                <div className="flex gap-1 bg-slate-100 p-1 rounded-xl w-full overflow-x-auto select-none">
                    {tabs.map((tab) => (
                        <button 
                            key={tab.id} 
                            onClick={() => setActiveTab(tab.id)}
                            className={`flex-1 px-4 py-3 text-sm font-bold rounded-lg transition-all whitespace-nowrap relative group active:scale-95 ${
                                activeTab === tab.id ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-black/5' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/50'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="flex-1 min-h-0 animate-in slide-in-from-bottom-2 fade-in duration-300">
                {activeTab === 'GOLIVE' && (
                    <GoLiveMvpView
                        companySize={companySize}
                        onChangeCompanySize={setCompanySize}
                        onNavigate={onNavigate}
                        onOpenScmTab={setActiveTab}
                    />
                )}
                {activeTab === 'STRATEGY' && (
                    loading ? <div className="p-20 text-center text-slate-400 font-black animate-pulse uppercase tracking-widest">Calculating Scenarios...</div> : (
                    <div className="space-y-8">
                        <div className="grid grid-cols-4 gap-6">
                            <Card className="p-6 border-l-4 border-indigo-500 bg-white">
                                <div className="text-[10px] text-slate-400 font-bold uppercase mb-2">资产周转率 (Turnover)</div>
                                <div className="text-3xl font-black text-slate-800 italic">{kpi?.assetTurnover.toFixed(1)}x</div>
                            </Card>
                            <Card className="p-6 border-l-4 border-emerald-500 bg-white">
                                <div className="text-[10px] text-slate-400 font-bold uppercase mb-2">在途执行单据</div>
                                <div className="text-3xl font-black text-slate-800 italic">{kpi?.inTransit} <span className="text-xs">Waybills</span></div>
                            </Card>
                            <Card className="p-6 border-l-4 border-rose-500 bg-white">
                                <div className="text-[10px] text-rose-400 font-bold uppercase mb-2 animate-pulse">网络惊奇节点</div>
                                <div className="text-3xl font-black text-rose-600 italic">03 <span className="text-xs">Alerts</span></div>
                            </Card>
                            <Card className="p-6 border-l-4 border-blue-500 bg-white">
                                <div className="text-[10px] text-slate-400 font-bold uppercase mb-2">战略外包比</div>
                                <div className="text-3xl font-black text-slate-800 italic">{(kpi?.outsourcingRatio || 0 * 100).toFixed(0)}%</div>
                            </Card>
                        </div>
                        
                        {defenseData && <DefenseShield data={defenseData} />}

                        <Card className="p-0 overflow-hidden rounded-[3rem] border-none shadow-2xl">
                             <div className="bg-slate-900 px-10 py-6 flex justify-between items-center">
                                 <h3 className="text-white font-black uppercase tracking-tighter italic">联动执行透析 (Integrated Execution)</h3>
                                 <Badge status="LIVE SYNC" size="sm" />
                             </div>
                             <div className="overflow-x-auto">
                                 <table className="w-full text-left">
                                     <thead className="bg-slate-50 border-b border-slate-100 text-[9px] font-black text-slate-400 uppercase tracking-widest">
                                         <tr>
                                             <th className="px-10 py-4">采购合同 / 伙伴</th>
                                             <th className="px-10 py-4">物流状态 (TMS)</th>
                                             <th className="px-10 py-4 text-center">惊奇值归因</th>
                                             <th className="px-10 py-4 text-right">操作</th>
                                         </tr>
                                     </thead>
                                     <tbody className="divide-y divide-slate-50">
                                         {executionRows.map(row => (
                                             <tr key={row.poId} className="hover:bg-slate-50/50 transition-colors group">
                                                 <td className="px-10 py-6">
                                                     <div className="font-black text-slate-900 text-sm">{row.poId}</div>
                                                     <div className="text-[10px] text-slate-400 font-bold uppercase mt-1">{row.supplierName}</div>
                                                 </td>
                                                 <td className="px-10 py-6">
                                                     {row.hasShipment ? (
                                                         <div className="flex items-center gap-3">
                                                             <Badge status={row.logisticsStatus || 'PENDING'} size="sm" />
                                                             <span className="text-[10px] font-mono text-indigo-600 font-bold">{row.trackingId}</span>
                                                         </div>
                                                     ) : <span className="text-[10px] text-slate-300 italic font-bold">尚未发布物流单</span>}
                                                 </td>
                                                 <td className="px-10 py-6 text-center">
                                                     {row.isException ? (
                                                         <button 
                                                            onClick={() => setProbingId('SF-SIM-SURPRISE')}
                                                            className="px-4 py-1.5 bg-rose-50 border border-rose-100 text-rose-600 rounded-lg text-[9px] font-black uppercase tracking-widest animate-pulse hover:bg-rose-600 hover:text-white transition-all shadow-sm"
                                                         >
                                                             检测到惊奇偏移! 诊断
                                                         </button>
                                                     ) : <div className="w-2 h-2 rounded-full bg-emerald-500 mx-auto opacity-40"></div>}
                                                 </td>
                                                 <td className="px-10 py-6 text-right">
                                                     <Button variant="outline" className="rounded-xl px-6 h-10 text-[9px] font-black uppercase tracking-widest bg-white" onClick={() => onNavigate('scm')}>{row.actionLabel}</Button>
                                                 </td>
                                             </tr>
                                         ))}
                                     </tbody>
                                 </table>
                             </div>
                        </Card>
                    </div>
                ))}
                {activeTab === 'INVENTORY' && <InventoryView />}
                {activeTab === 'PRODUCTION' && <ProductionView onNavigate={onNavigate} />}
                {activeTab === 'PROCUREMENT' && <ProcurementView />}
                {activeTab === 'SUPPLIER' && <SupplierView />}
                {activeTab === 'QUALITY' && <QualityView />}
                {activeTab === 'LOGISTICS' && <LogisticsView />}
                {activeTab === 'INBOUND' && <InboundReceivingView />}
                {activeTab === 'ASSETS' && <AssetView />}
            </div>
        </div>
    );
};

export const supplyChainPlugin: PluginDefinition = {
    id: 'scm',
    name: '供应链大脑 (SCM)',
    version: '8.6.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>,
    component: ScmControlTower
};
