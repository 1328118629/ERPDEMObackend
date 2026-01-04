
import React, { useEffect, useState, useMemo } from 'react';
import { PluginDefinition } from '../../types';
import { Button, Card, SearchInput, FormField } from '../../ui/components/SharedUI';
import { SupplierAggregate, SupplierType } from '../../domains/supplier/domain';
import { supplierService, SupplierDashboardStats } from '../../application/SupplierService';
import { rankQuickSearch } from '../../ui/search/quickSearch';
import { useModal } from '../../ui/modal/ModalContext';
import { clearFocusContext, getFocusContext } from '../../ui/interaction/FocusContext';

const UI_TEXT = {
    UPDATE_QUALIFICATION: 'Update qualification',
    QUAL_STATUS: 'Qualification status',
    QUAL_EXPIRES: 'Qualification expires at (ISO)',
    QUAL_NOTE: 'Qualification note',
    UPDATE_TERMS: 'Update terms',
    PAYMENT_TERM: 'Payment term',
    SETTLEMENT_TERM: 'Settlement term code',
    RECON_CYCLE_DAYS: 'Reconciliation cycle (days)',
    TAX_ID: 'Tax ID',
    INVOICE_TYPE: 'Invoice type',
    SEARCH: 'Search',
    SEARCH_PLACEHOLDER: 'Search by name / id / category / contact…',
} as const;

// --- 子组件保持不变 (RiskDetailPanel, PerformanceDeepDive, SupplierCard) ---
const RiskDetailPanel: React.FC<{ supplier: SupplierAggregate; onClear: () => void }> = ({ supplier, onClear }) => (
    <div className="absolute inset-0 bg-white/95 backdrop-blur-sm z-50 p-5 flex flex-col justify-between animate-in slide-in-from-bottom-2">
        <div>
            <div className="flex items-center gap-2 text-rose-600 font-black mb-3">
                <span className="text-xl">⚠️</span>
                <span className="text-sm uppercase tracking-widest">{supplier.riskLabel}预警</span>
            </div>
            <div className="bg-rose-50 border border-rose-100 p-3 rounded-xl mb-4">
                <div className="text-[10px] text-rose-400 font-bold uppercase mb-1">风险诱因 (Root Cause)</div>
                <div className="text-xs text-rose-700 font-bold leading-relaxed">{supplier.status.riskReason}</div>
            </div>
            <div className="bg-blue-50 border border-blue-100 p-3 rounded-xl">
                <div className="text-[10px] text-blue-400 font-bold uppercase mb-1">纠偏对策 (Action Plan)</div>
                <div className="text-xs text-blue-700 font-bold leading-relaxed">{supplier.status.riskSolution}</div>
            </div>
        </div>
        <div className="flex gap-2">
            <button onClick={onClear} className="flex-1 bg-slate-900 text-white py-2 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg">标记为已处理</button>
            <button className="flex-1 border border-slate-200 text-slate-500 py-2 rounded-xl text-[10px] font-bold">查看关联订单</button>
        </div>
    </div>
);

const PerformanceDeepDive: React.FC<{ metrics: SupplierAggregate['metrics'] }> = ({ metrics }) => (
    <div className="p-6 bg-slate-50/80 border-t border-slate-100 space-y-6 animate-in slide-in-from-top-2 duration-300">
        <div>
            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                <span className="w-1 h-3 bg-blue-500 rounded-full"></span>
                分品类交期达成率 (On-Time Breakdown)
            </h4>
            <div className="space-y-3">
                {metrics.onTimeBreakdown.map((item, idx) => (
                    <div key={idx}>
                        <div className="flex justify-between items-center text-[9px] font-bold mb-1">
                            <span className="text-slate-600">{item.category}</span>
                            <span className={item.rate < 0.9 ? 'text-rose-500' : 'text-emerald-600'}>{(item.rate * 100).toFixed(1)}%</span>
                        </div>
                        <div className="w-full h-1 bg-slate-200 rounded-full overflow-hidden">
                            <div className={`h-full transition-all duration-700 ${item.rate < 0.9 ? 'bg-rose-400' : 'bg-blue-500'}`} style={{ width: `${item.rate * 100}%` }}></div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    </div>
);

const SupplierCard: React.FC<{ supplier: SupplierAggregate }> = ({ supplier }) => {
  const { master, status, metrics } = supplier;
  const [showRiskDetail, setShowRiskDetail] = useState(false);
  const [isResolved, setIsResolved] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showQual, setShowQual] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [qualDraft, setQualDraft] = useState({
      qualificationStatus: status.qualificationStatus || 'APPROVED',
      isQualified: String(status.isQualified ?? true),
      qualificationExpiresAt: status.qualificationExpiresAt || '',
      qualificationNote: status.qualificationNote || '',
  });
  const [termsDraft, setTermsDraft] = useState({
      paymentTerm: master.paymentTerm || '',
      settlementTermCode: master.settlementTermCode || master.paymentTerm || '',
      reconciliationCycleDays: String(master.reconciliationCycleDays || 30),
      taxId: master.taxId || '',
      invoiceType: master.invoiceType || 'VAT_NORMAL',
  });

  const hasActiveRisk = status.isRiskWarning && !isResolved;
  
  return (
    <div className={`bg-white rounded-[2rem] border shadow-sm transition-all duration-300 overflow-hidden group relative h-fit ${
        hasActiveRisk ? 'border-rose-200 ring-4 ring-rose-50' : 'border-slate-100 hover:shadow-2xl hover:-translate-y-2'
    }`}>
      {hasActiveRisk && showRiskDetail && <RiskDetailPanel supplier={supplier} onClear={() => setIsResolved(true)} />}
      {showQual && (
          <div className="px-6 py-4 bg-slate-50 border-b border-slate-100 space-y-4">
              <div className="flex items-center justify-between">
                  <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.UPDATE_QUALIFICATION}</div>
                  <div className="flex gap-2">
                      <Button
                          variant="outline"
                          className="h-8 px-3 rounded-xl text-[10px] font-black uppercase bg-white"
                          onClick={() => {
                              setQualDraft({
                                  qualificationStatus: status.qualificationStatus || 'APPROVED',
                                  isQualified: String(status.isQualified ?? true),
                                  qualificationExpiresAt: status.qualificationExpiresAt || '',
                                  qualificationNote: status.qualificationNote || '',
                              });
                              setShowQual(false);
                          }}
                      >
                          Cancel
                      </Button>
                      <Button
                          className="h-8 px-3 rounded-xl text-[10px] font-black uppercase"
                          onClick={async () => {
                              await supplierService.updateQualification({
                                  supplierId: master.id,
                                  qualificationStatus: qualDraft.qualificationStatus as any,
                                  isQualified: String(qualDraft.isQualified) === 'true',
                                  qualificationExpiresAt: qualDraft.qualificationExpiresAt,
                                  qualificationNote: qualDraft.qualificationNote,
                                  traceToken: `TRC-SUP-${master.id}`,
                              });
                              setShowQual(false);
                          }}
                      >
                          Save
                      </Button>
                  </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                  <div>
                      <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.QUAL_STATUS}</div>
                      <select
                          value={qualDraft.qualificationStatus}
                          onChange={(e) => setQualDraft(d => ({ ...d, qualificationStatus: e.target.value as 'PENDING' | 'APPROVED' | 'SUSPENDED' }))}
                          className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                      >
                          <option value="APPROVED">APPROVED</option>
                          <option value="PENDING">PENDING</option>
                          <option value="SUSPENDED">SUSPENDED</option>
                      </select>
                  </div>
                  <div>
                      <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Is qualified</div>
                      <select
                          value={qualDraft.isQualified}
                          onChange={(e) => setQualDraft(d => ({ ...d, isQualified: e.target.value }))}
                          className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                      >
                          <option value="true">true</option>
                          <option value="false">false</option>
                      </select>
                  </div>
              </div>

              <div>
                  <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.QUAL_EXPIRES}</div>
                  <input
                      value={qualDraft.qualificationExpiresAt}
                      onChange={(e) => setQualDraft(d => ({ ...d, qualificationExpiresAt: e.target.value }))}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono text-slate-700 outline-none focus:border-indigo-500"
                      placeholder="2026-12-31T00:00:00.000Z"
                  />
              </div>
              <div>
                  <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.QUAL_NOTE}</div>
                  <textarea
                      value={qualDraft.qualificationNote}
                      onChange={(e) => setQualDraft(d => ({ ...d, qualificationNote: e.target.value }))}
                      className="w-full min-h-[90px] rounded-2xl border border-slate-200 bg-white px-3 py-3 text-[10px] font-mono text-slate-700 outline-none focus:border-indigo-500"
                  />
              </div>
          </div>
      )}
      <div className="p-6 flex justify-between items-start border-b border-slate-50 relative">
        <div className="flex gap-4">
           <div className="w-14 h-14 rounded-2xl bg-slate-900 text-white flex items-center justify-center font-black text-xl shadow-xl">
              {master.logoInitials}
           </div>
           <div>
              <h3 className="font-black text-slate-900 text-lg leading-tight group-hover:text-blue-600 transition-colors">{master.name}</h3>
              <p className="text-[10px] text-slate-400 mt-1.5 flex items-center gap-2 font-bold">
                 <span className="bg-slate-100 px-2 py-0.5 rounded text-slate-500">{master.category}</span>
                 <span className="font-mono">{master.id}</span>
              </p>
           </div>
        </div>
        <div className="px-3 py-1 text-white text-[10px] font-black rounded-bl-xl shadow-lg absolute top-0 right-0" style={{ backgroundColor: supplier.tierColor }}>
          {status.tier.replace('Tier ', '')} 级
        </div>
      </div>
      <div className="px-6 py-3 flex items-center justify-between bg-white border-b border-slate-50">
          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Qualification</div>
          <div className="flex items-center gap-3">
              <span className={`text-[10px] font-black ${status.isQualified ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {status.qualificationStatus || 'APPROVED'}
              </span>
              <Button variant="outline" className="h-8 px-3 rounded-xl text-[10px] font-black uppercase bg-white" onClick={() => setShowQual(true)}>
                  {UI_TEXT.UPDATE_QUALIFICATION}
              </Button>
              <Button variant="outline" className="h-8 px-3 rounded-xl text-[10px] font-black uppercase bg-white" onClick={() => setShowTerms(true)}>
                  {UI_TEXT.UPDATE_TERMS}
              </Button>
          </div>
      </div>
      {showTerms && (
          <div className="px-6 py-4 bg-slate-50 border-b border-slate-100 space-y-4">
              <div className="flex items-center justify-between">
                  <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.UPDATE_TERMS}</div>
                  <div className="flex gap-2">
                      <Button
                          variant="outline"
                          className="h-8 px-3 rounded-xl text-[10px] font-black uppercase bg-white"
                          onClick={() => {
                              setTermsDraft({
                                  paymentTerm: master.paymentTerm || '',
                                  settlementTermCode: master.settlementTermCode || master.paymentTerm || '',
                                  reconciliationCycleDays: String(master.reconciliationCycleDays || 30),
                                  taxId: master.taxId || '',
                                  invoiceType: master.invoiceType || 'VAT_NORMAL',
                              });
                              setShowTerms(false);
                          }}
                      >
                          Cancel
                      </Button>
                      <Button
                          className="h-8 px-3 rounded-xl text-[10px] font-black uppercase"
                          onClick={async () => {
                              await supplierService.updateCommercialTerms({
                                  supplierId: master.id,
                                  paymentTerm: termsDraft.paymentTerm,
                                  settlementTermCode: termsDraft.settlementTermCode,
                                  reconciliationCycleDays: Number(termsDraft.reconciliationCycleDays),
                                  taxId: termsDraft.taxId,
                                  invoiceType: termsDraft.invoiceType,
                                  traceToken: `TRC-SUP-${master.id}`,
                              });
                              setShowTerms(false);
                          }}
                      >
                          Save
                      </Button>
                  </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                  <div>
                      <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.PAYMENT_TERM}</div>
                      <input
                          value={termsDraft.paymentTerm}
                          onChange={(e) => setTermsDraft(d => ({ ...d, paymentTerm: e.target.value }))}
                          className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono text-slate-700 outline-none focus:border-indigo-500"
                      />
                  </div>
                  <div>
                      <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.SETTLEMENT_TERM}</div>
                      <input
                          value={termsDraft.settlementTermCode}
                          onChange={(e) => setTermsDraft(d => ({ ...d, settlementTermCode: e.target.value }))}
                          className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono text-slate-700 outline-none focus:border-indigo-500"
                      />
                  </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                  <div>
                      <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.RECON_CYCLE_DAYS}</div>
                      <input
                          value={termsDraft.reconciliationCycleDays}
                          onChange={(e) => setTermsDraft(d => ({ ...d, reconciliationCycleDays: e.target.value }))}
                          className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono text-slate-700 outline-none focus:border-indigo-500"
                      />
                  </div>
                  <div>
                      <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.INVOICE_TYPE}</div>
                      <select
                          value={termsDraft.invoiceType}
                          onChange={(e) => setTermsDraft(d => ({ ...d, invoiceType: e.target.value }))}
                          className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                      >
                          <option value="VAT_NORMAL">VAT_NORMAL</option>
                          <option value="VAT_SPECIAL">VAT_SPECIAL</option>
                          <option value="NONE">NONE</option>
                      </select>
                  </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                  <div>
                      <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.TAX_ID}</div>
                      <input
                          value={termsDraft.taxId}
                          onChange={(e) => setTermsDraft(d => ({ ...d, taxId: e.target.value }))}
                          className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-mono text-slate-700 outline-none focus:border-indigo-500"
                      />
                  </div>
                  <div />
              </div>
          </div>
      )}
      <div className="px-6 py-2 flex items-center justify-between bg-slate-50/50 cursor-pointer hover:bg-indigo-50/50 transition-colors" onClick={() => setIsExpanded(!isExpanded)}>
        <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">综合评估分 {isExpanded ? '▲' : '▼'}</span>
        <span className="text-2xl font-black text-emerald-500 italic">{metrics.totalScore}</span>
      </div>
      {isExpanded && <PerformanceDeepDive metrics={metrics} />}
      <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100 bg-white">
          <div className="p-4 text-center">
             <div className="text-[10px] text-slate-400 uppercase font-black mb-1">质量率</div>
             <div className="font-black text-slate-800">{(metrics.qualityRate * 100).toFixed(1)}%</div>
          </div>
          <div className="p-4 text-center">
             <div className="text-[10px] text-slate-400 uppercase font-black mb-1">交期率</div>
             <div className="font-black text-slate-800">{(metrics.onTimeRate * 100).toFixed(0)}%</div>
          </div>
          <div className="p-4 text-center">
             <div className="text-[10px] text-slate-400 uppercase font-black mb-1">风险敞口</div>
             <div className={`font-black ${metrics.costExposure > 0 ? 'text-rose-600' : 'text-slate-800'}`}>¥{(metrics.costExposure/1000).toFixed(1)}k</div>
          </div>
      </div>
    </div>
  );
};

export const SupplierView: React.FC = () => {
  const { openFormModal } = useModal();
  const [activeTab, setActiveTab] = useState<SupplierType | 'ALL'>('SRM');
  const [suppliers, setSuppliers] = useState<SupplierAggregate[]>([]);
  const [stats, setStats] = useState<SupplierDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [supplierQuery, setSupplierQuery] = useState('');

  const fetchData = async () => {
    setLoading(true);
    const [list, dashboardStats] = await Promise.all([
      supplierService.getSuppliers(activeTab),
      supplierService.getDashboardStats()
    ]);
    setSuppliers(list);
    setStats(dashboardStats);
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, [activeTab]);

  useEffect(() => {
      const ctx = getFocusContext();
      const sid = String((ctx as any).focusSupplierId || '').trim();
      if (!sid) return;
      setSupplierQuery(sid);
      clearFocusContext(['focusSupplierId']);
  }, []);

  const visibleSuppliers = useMemo(() => {
      const q = supplierQuery.trim();
      if (!q) return suppliers;
      return rankQuickSearch(
          suppliers,
          q,
          (s) => {
              const m = (s as any)?.master || {};
              const contact = String(m?.contact || '');
              const phone = String(m?.phone || '');
              return `${m?.name || ''} ${m?.id || ''} ${m?.category || ''} ${m?.type || ''} ${contact} ${phone}`;
          },
          { limit: suppliers.length }
      ).map((h) => h.item);
  }, [suppliers, supplierQuery]);

  const createFields: FormField[] = [
    { name: 'name', label: '企业名称', type: 'text', placeholder: '输入企业法定全称', required: true },
    { name: 'type', label: '伙伴类型', type: 'select', options: [
        { label: 'SRM 核心伙伴', value: 'SRM' },
        { label: '普通供应商', value: 'PROCUREMENT' },
        { label: '外包加工厂', value: 'OUTSOURCING' }
    ], required: true },
    { name: 'category', label: '主营品类', type: 'text', placeholder: '如: 面料/辅料/包装' },
    { name: 'contact', label: '业务联系人', type: 'text', required: true },
    { name: 'phone', label: '联系电话', type: 'text', required: true },
    { name: 'expectedVolume', label: '预估年度额度 (¥)', type: 'number', placeholder: '用于资信审核' }
  ];

  const tabs: { id: SupplierType | 'ALL', label: string }[] = [
      { id: 'SRM', label: 'SRM 核心伙伴' },
      { id: 'PROCUREMENT', label: '采购供应商' },
      { id: 'OUTSOURCING', label: '外包工厂' }
  ];

  return (
    <div className="space-y-8 animate-in fade-in duration-500 pb-20">
      {/* Note: supplier form dialogs are opened via global ModalProvider (single instance). */}

      <header className="flex justify-between items-end">
          <div>
              <h1 className="text-4xl font-black text-slate-900 tracking-tighter uppercase">供应商全景看板</h1>
              <p className="text-slate-500 mt-2 font-medium italic border-l-4 border-indigo-500 pl-4">合作伙伴生命周期管理与资信风控</p>
          </div>
          <div className="flex gap-1 p-1.5 bg-slate-100 rounded-2xl shadow-inner">
            {tabs.map(tab => (
                <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                    className={`px-8 py-2.5 text-xs font-black rounded-xl transition-all ${activeTab === tab.id ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'}`}>
                    {tab.label}
                </button>
            ))}
          </div>
      </header>

      {/* KPI 卡片 */}
      {stats && (
          <div className="grid grid-cols-3 gap-6">
              <Card className="p-8 bg-indigo-600 text-white rounded-[2.5rem] flex flex-col justify-between h-44 border-none">
                  <div className="text-[10px] font-black uppercase tracking-[0.3em] opacity-60">全网平均质量分</div>
                  <div className="text-5xl font-black italic">{stats.avgScore} <span className="text-lg opacity-40">pts</span></div>
                  <div className="text-[10px] font-bold">稳定运行中</div>
              </Card>
              <Card className="p-8 bg-white rounded-[2.5rem] flex flex-col justify-between h-44 shadow-xl">
                  <div className="text-[10px] font-black uppercase text-slate-400 tracking-[0.3em]">待办风险数</div>
                  <div className={`text-5xl font-black italic ${stats.riskCount > 0 ? 'text-rose-500' : 'text-slate-900'}`}>{stats.riskCount}</div>
                  <div className="text-[10px] font-bold text-slate-400 tracking-widest uppercase">Risk Entities</div>
              </Card>
              <Card className="p-8 bg-slate-900 text-white rounded-[2.5rem] flex flex-col justify-between h-44 border-none shadow-3xl">
                  <div className="text-[10px] font-black uppercase text-indigo-400 tracking-[0.3em]">S级伙伴占比</div>
                  <div className="text-5xl font-black italic">{((stats.strategicCount / (suppliers.length || 1)) * 100).toFixed(0)}%</div>
                  <div className="text-[10px] font-bold text-emerald-400">核心竞争力稳固</div>
              </Card>
          </div>
      )}

      <div>
         <div className="flex justify-between items-center mb-8 px-2">
             <h3 className="text-xl font-black text-slate-900 flex items-center gap-3 uppercase tracking-tighter italic">实体全景映射 (Entity Landscape)</h3>
             <Button
                variant="primary"
                className="bg-slate-900 rounded-2xl px-10 h-14 font-black text-xs uppercase shadow-2xl hover:scale-105 transition-all"
                onClick={() => {
                    openFormModal({
                        title: '引入新合作伙伴',
                        subtitle: '提交后将推送至财务审计中心进行资信评估',
                        fields: createFields,
                        submitLabel: '提交',
                        onSubmit: async (val) => {
                            await supplierService.registerNewSupplier(val);
                            await fetchData();
                        },
                    });
                }}
             >
                + 引入新供应商/工厂
             </Button>
         </div>

         <Card className="mx-2 p-6 rounded-[2.5rem] bg-white border border-slate-100 shadow-sm">
             <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.SEARCH}</div>
             <SearchInput
                 value={supplierQuery}
                 onChange={(e) => setSupplierQuery(String((e.target as any).value || ''))}
                 className="mt-2"
                 placeholder={UI_TEXT.SEARCH_PLACEHOLDER}
             />
             <div className="mt-3 text-[10px] font-mono text-slate-500">Showing {visibleSuppliers.length}/{suppliers.length}</div>
         </Card>
         
         {loading ? <div className="p-40 text-center text-slate-300 font-black animate-pulse uppercase">同步状态矩阵中...</div> : (
           <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
              {visibleSuppliers.map(s => <SupplierCard key={s.id} supplier={s} />)}
           </div>
         )}
      </div>
    </div>
  );
};

export const supplierPlugin: PluginDefinition = {
    id: 'supplier',
    name: '供应商中心 (SRM)',
    version: '2.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>,
    component: SupplierView 
};
