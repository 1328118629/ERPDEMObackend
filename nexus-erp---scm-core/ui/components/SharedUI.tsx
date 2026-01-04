
import React, { useState } from 'react';

// --- Types ---
export interface FormField {
  name: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'textarea' | 'date' | 'currency';
  placeholder?: string;
  defaultValue?: any;
  required?: boolean;
  options?: { label: string; value: string }[];
}

/**
 * 🧱 UniversalFormModal (深度修复版)
 */
export const UniversalFormModal: React.FC<{
  title: string;
  subtitle?: string;
  fields: FormField[];
  onClose: () => void;
  onSubmit: (data: any) => Promise<void> | void;
  submitLabel?: string;
}> = ({ title, subtitle, fields, onClose, onSubmit, submitLabel = "确认执行并提交" }) => {
  const [formData, setFormData] = useState(() => {
    const init: any = {};
    fields.forEach(f => { init[f.name] = f.defaultValue || ''; });
    return init;
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
        await onSubmit(formData);
    } catch (error) {
        console.error("Form Submission Error:", error);
    } finally {
        setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[250] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-white rounded-[3.5rem] w-full max-w-xl shadow-3xl overflow-hidden animate-in zoom-in-95 duration-300 border border-slate-100">
        <header className="px-10 py-10 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
          <div>
            <h2 className="text-3xl font-black text-slate-900 tracking-tighter uppercase">{title}</h2>
            {subtitle && <p className="text-[10px] font-black text-slate-400 mt-2 uppercase tracking-[0.2em] italic">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="w-12 h-12 rounded-full hover:bg-slate-200 flex items-center justify-center text-slate-300 text-2xl transition-all">✕</button>
        </header>
        
        <form onSubmit={handleSubmit}>
          <div className="p-10 space-y-8 max-h-[50vh] overflow-y-auto custom-scrollbar">
            {fields.map(field => (
              <div key={field.name} className="relative group">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 ml-2 group-focus-within:text-indigo-600 transition-colors">
                  {field.label} {field.required && <span className="text-rose-500">*</span>}
                </label>
                {field.type === 'select' ? (
                  <select 
                    required={field.required}
                    value={formData[field.name]} 
                    onChange={e => setFormData({ ...formData, [field.name]: e.target.value })}
                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all appearance-none cursor-pointer"
                  >
                    <option value="">点击选择...</option>
                    {field.options?.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                  </select>
                ) : field.type === 'textarea' ? (
                  <textarea
                    required={field.required}
                    placeholder={field.placeholder}
                    value={formData[field.name]}
                    onChange={e => setFormData({ ...formData, [field.name]: e.target.value })}
                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all min-h-[120px]"
                  />
                ) : (
                  <input
                    type={field.type}
                    required={field.required}
                    placeholder={field.placeholder}
                    value={formData[field.name]}
                    onChange={e => setFormData({ ...formData, [field.name]: e.target.value })}
                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                  />
                )}
              </div>
            ))}
          </div>

          <footer className="p-10 bg-slate-50 border-t border-slate-100 flex gap-4">
              <button type="button" onClick={onClose} className="flex-1 h-16 rounded-2xl font-black uppercase text-xs tracking-widest bg-white border border-slate-200 text-slate-400 hover:bg-slate-50 transition-colors">取消</button>
              <button type="submit" disabled={isSubmitting} className="flex-[2] h-16 bg-slate-900 text-white rounded-2xl font-black uppercase text-xs tracking-[0.3em] shadow-2xl hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-50">
                  {isSubmitting ? '正在处理...' : submitLabel}
              </button>
          </footer>
        </form>
      </div>
    </div>
  );
};

export const Button: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'icon' | 'danger' }> = ({ 
  children, variant = 'primary', className = '', ...props 
}) => {
  const baseStyles = "inline-flex items-center justify-center px-4 py-2 text-sm font-bold rounded-xl transition-all duration-200 active:scale-95 disabled:opacity-50";
  const variants = {
    primary: "bg-slate-900 text-slate-50 hover:bg-slate-850 shadow-md border border-slate-800",
    secondary: "bg-white text-slate-900 border border-slate-200 hover:bg-slate-50 shadow-sm",
    outline: "bg-transparent border-2 border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-900",
    ghost: "bg-transparent text-slate-500 hover:bg-slate-100 hover:text-slate-900",
    danger: "bg-rose-50 text-rose-600 border border-rose-100 hover:bg-rose-100",
    icon: "p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
  };
  return (<button className={`${baseStyles} ${variants[variant]} ${className}`} {...props}>{children}</button>);
};

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement> & { noPadding?: boolean }> = ({ 
    children, className = '', noPadding = false, ...props 
}) => (<div className={`bg-white rounded-3xl border border-slate-200 shadow-[0_4px_12px_rgba(0,0,0,0.03)] ring-1 ring-slate-100 ${noPadding ? '' : 'p-6'} ${className}`} {...props}>{children}</div>);

export const Badge: React.FC<{ status: string; size?: 'sm' | 'md' }> = ({ status, size = 'md' }) => {
  let style = 'bg-slate-100 text-slate-700 border-slate-200';
  const s = (status || 'UNKNOWN').toUpperCase().replace(/_/g, ' ');
  
  // 映射中文字符
  const labelMap: Record<string, string> = {
      'APPROVED': '已核准',
      'WAITING PAYMENT': '待核准',
      'SUBMITTED': 'SUBMITTED',
      'REJECTED': 'REJECTED',
      'DRAFT': 'DRAFT',
      'COMPLETED': '已完成',
      'PAID': '已付款',
      'WIP': '执行中',
      'SHIPPING': '发运中',
      'EXCEPTION': '异常'
  };

  if (['APPROVED', 'COMPLETED', 'PAID', 'PASS', 'ACTIVE', 'RELEASED', 'FULL', 'READY'].includes(s)) style = 'bg-emerald-100 text-emerald-900 border-emerald-200';
  else if (['PENDING', 'WIP', 'WARNING', 'WAITING_PAYMENT', 'SUBMITTED', 'PARTIAL', 'SHORTAGE', 'ADVISE ONLY', 'ADVISORY'].includes(s)) style = 'bg-amber-100 text-amber-900 border-amber-200';
  else if (['REJECTED', 'FAIL', 'EXCEPTION', 'CRITICAL', 'SHORTAGE', 'OOS', 'DELAYED', 'ERROR', 'BLOCK', 'BLOCKED'].includes(s)) style = 'bg-rose-100 text-rose-900 border-rose-200';
  else if (['RUNNING', 'ANALYZED', 'PROCESSING', 'AUDITING', 'SCHEDULED', 'MASS_PROD'].includes(s)) style = 'bg-blue-100 text-blue-900 border-blue-200';
  
  const sizeClass = size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-3 py-1 text-[11px]';
  return (<span className={`inline-flex items-center justify-center ${sizeClass} font-black rounded-full border ${style} whitespace-nowrap uppercase tracking-widest`}>{labelMap[s] || s}</span>);
};

export const AIInsightBadge: React.FC<{ text: string }> = ({ text }) => (
  <div className="flex items-start gap-3 bg-slate-950 text-slate-50 p-5 rounded-2xl border border-slate-800 shadow-2xl animate-in slide-in-from-bottom-2">
    <span className="text-indigo-400 text-xl shrink-0 animate-pulse">✨</span>
    <span className="text-[12px] text-slate-300 leading-relaxed font-semibold italic">“{text}”</span>
  </div>
);

export const BatchActionDock: React.FC<{
  selectedCount: number;
  onAction: (type: string) => void;
}> = ({ selectedCount, onAction }) => {
  if (selectedCount === 0) return null;
  return (
    <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-8 py-4 rounded-3xl shadow-2xl flex items-center gap-8 animate-in slide-in-from-bottom-4">
      <div className="flex items-center gap-3 pr-8 border-r border-white/10">
        <span className="w-8 h-8 rounded-full bg-indigo-500 flex items-center justify-center text-xs font-black">{selectedCount}</span>
        <span className="text-xs font-black uppercase tracking-widest">已选中项目</span>
      </div>
      <div className="flex gap-2">
        <button onClick={() => onAction('delete')} className="px-4 py-2 text-[10px] font-black uppercase text-rose-400 hover:bg-rose-500/10 rounded-xl transition-colors">物理删除</button>
        <button onClick={() => onAction('withdraw')} className="px-4 py-2 text-[10px] font-black uppercase text-slate-400 hover:bg-white/10 rounded-xl transition-colors">取消选中</button>
      </div>
    </div>
  );
};

/**
 * 🛰️ ReasoningBadge (因果归因小组件)
 */
export const ReasoningBadge: React.FC<{ surprise: number; reasoning: string; onClick?: () => void }> = ({ surprise, reasoning, onClick }) => (
  <div 
    onClick={onClick}
    className={`p-3 rounded-xl border flex flex-col gap-1 transition-all cursor-pointer hover:shadow-md ${
      surprise > 0.5 ? 'bg-rose-50 border-rose-100' : 'bg-indigo-50 border-indigo-100'
    }`}
  >
    <div className="flex justify-between items-center">
      <span className={`text-[8px] font-black uppercase tracking-widest ${surprise > 0.5 ? 'text-rose-500' : 'text-indigo-500'}`}>
        Reasoning Bias
      </span>
      <span className={`text-[10px] font-black ${surprise > 0.5 ? 'text-rose-600' : 'text-indigo-600'}`}>
        {(surprise * 100).toFixed(0)}%
      </span>
    </div>
    <div className="text-[10px] font-bold text-slate-700 leading-tight truncate">
      {reasoning}
    </div>
  </div>
);

/**
 * 🔍 SearchInput
 */
export const SearchInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className = '', ...props }, ref) => (
    <div className={`relative ${className}`}>
      <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
        <svg className="h-4 w-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </div>
      <input
        ref={ref}
        type="text"
        className="block w-full pl-11 pr-4 py-2 bg-slate-50 border-2 border-slate-100 rounded-xl text-sm font-bold placeholder:text-slate-400 outline-none focus:bg-white focus:border-indigo-500 transition-all"
        {...props}
      />
    </div>
  )
);
SearchInput.displayName = 'SearchInput';

/**
 * ⛓️ CausalFlowTooltip
 */
export const CausalFlowTooltip: React.FC<{ 
  targetId: string; 
  summary: string; 
  path: { domain: string; desc: string }[]; 
  onClose: () => void 
}> = ({ targetId, summary, path, onClose }) => (
  <div className="fixed inset-0 z-[300] bg-slate-950/40 backdrop-blur-sm flex items-center justify-center p-6 animate-in fade-in">
    <Card className="max-w-lg w-full bg-white rounded-[3rem] shadow-3xl p-10 relative border-none">
      <button onClick={onClose} className="absolute top-8 right-8 text-slate-300 hover:text-slate-900 text-xl transition-all">✕</button>
      <div className="mb-8">
        <div className="text-[10px] font-black text-indigo-500 uppercase tracking-widest mb-2">因果归因溯源 (Causal Trace)</div>
        <h3 className="text-2xl font-black text-slate-900 tracking-tighter uppercase">{targetId}</h3>
      </div>
      <div className="p-6 bg-slate-50 rounded-2xl border border-slate-100 mb-8">
        <p className="text-sm font-bold text-slate-800 leading-relaxed italic">“{summary}”</p>
      </div>
      <div className="space-y-6">
        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">决策演进路径 (Causal Path)</div>
        {path.map((p, i) => (
          <div key={i} className="flex gap-4 relative">
            {i < path.length - 1 && <div className="absolute left-[7px] top-6 bottom-[-24px] w-0.5 bg-slate-100"></div>}
            <div className="w-4 h-4 rounded-full bg-indigo-500 border-4 border-white shadow-sm shrink-0 z-10"></div>
            <div>
              <div className="text-[9px] font-black text-indigo-600 uppercase mb-1">{p.domain}</div>
              <div className="text-xs font-bold text-slate-600">{p.desc}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-10 pt-8 border-t border-slate-50">
        <Button className="w-full h-12 rounded-xl" onClick={onClose}>确认理解</Button>
      </div>
    </Card>
  </div>
);
