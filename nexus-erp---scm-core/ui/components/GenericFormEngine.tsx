
import React, { useState } from 'react';
import { ViewSchema, ViewField, IntentDescriptor } from '../../types';
import { Card, Button, Badge } from './SharedUI';
import { causalEngine } from '../../core/CausalEngine';

interface Props {
    schema: ViewSchema;
    onClose: () => void;
    onSuccess?: () => void;
}

/**
 * 🧱 GenericFormEngine
 * 这是一个“无意识”的渲染引擎。它只根据 Schema 办事。
 */
export const GenericFormEngine: React.FC<Props> = ({ schema, onClose, onSuccess }) => {
    const [formData, setFormData] = useState(() => {
        const init: any = {};
        schema.sections.forEach(s => s.fields.forEach(f => { init[f.key] = f.value; }));
        return init;
    });

    const [isPulsing, setIsPulsing] = useState(false);

    const handleIntent = async (intent: IntentDescriptor) => {
        if (intent.confirmText && !window.confirm(intent.confirmText)) return;

        setIsPulsing(true);
        console.log(`[UI Engine] Dispatching Intent: ${intent.type} for ${schema.subjectId}`);

        // 🚀 将 UI 的 Intent 直接转化为因果中枢的 StateLog
        await causalEngine.publishState({
            id: `INTENT-${Date.now()}`,
            eventType: intent.type,
            domainId: schema.subjectType,
            traceToken: `TRC-INTENT-${schema.subjectId}-${Date.now()}`,
            subjectId: schema.subjectId,
            decisionOutput: formData, // 当前表单快照作为决策输入
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED'
        });

        setIsPulsing(false);
        if (onSuccess) onSuccess();
        onClose();
    };

    const renderField = (field: ViewField) => {
        const baseClass = "w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all";
        
        return (
            <div key={field.key} className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-2">
                    {field.label} {field.required && <span className="text-rose-500">*</span>}
                </label>
                
                {field.type === 'select' ? (
                    <select 
                        disabled={field.readOnly}
                        value={formData[field.key]} 
                        onChange={e => setFormData({ ...formData, [field.key]: e.target.value })}
                        className={baseClass}
                    >
                        {field.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                ) : field.type === 'textarea' ? (
                    <textarea
                        disabled={field.readOnly}
                        value={formData[field.key]}
                        onChange={e => setFormData({ ...formData, [field.key]: e.target.value })}
                        className={`${baseClass} min-h-[120px] resize-none`}
                    />
                ) : (
                    <input 
                        type={field.type === 'number' || field.type === 'currency' ? 'number' : 'text'}
                        disabled={field.readOnly}
                        value={formData[field.key]}
                        onChange={e => setFormData({ ...formData, [field.key]: e.target.value })}
                        className={`${baseClass} ${field.readOnly ? 'opacity-50 cursor-not-allowed bg-slate-100 border-dashed' : ''}`}
                    />
                )}
                {field.helpText && <p className="text-[9px] text-slate-400 italic ml-2">{field.helpText}</p>}
            </div>
        );
    };

    return (
        <div className="fixed inset-0 z-[300] bg-slate-950/40 backdrop-blur-xl flex items-center justify-center p-6 animate-in fade-in duration-300">
            <Card className="w-full max-w-3xl bg-white rounded-[4rem] shadow-3xl overflow-hidden border-none flex flex-col max-h-[90vh]">
                <header className="p-12 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                    <div>
                        <div className="flex items-center gap-3 mb-2">
                            <span className="text-[10px] font-black text-indigo-600 uppercase tracking-[0.3em]">因果意图引擎 (Intent Engine)</span>
                            <Badge status={schema.subjectType} size="sm" />
                        </div>
                        <h2 className="text-4xl font-black text-slate-900 tracking-tighter uppercase">{schema.title}</h2>
                    </div>
                    <button onClick={onClose} className="w-12 h-12 rounded-full hover:bg-white flex items-center justify-center text-slate-300 text-2xl transition-all">✕</button>
                </header>

                <div className="flex-1 overflow-y-auto p-12 space-y-12 custom-scrollbar">
                    {schema.sections.map(section => (
                        <section key={section.id} className="space-y-6">
                            <h3 className="text-xs font-black text-slate-900 uppercase tracking-[0.4em] flex items-center gap-4">
                                <span className="w-8 h-px bg-slate-200"></span>
                                {section.title}
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                {section.fields.map(renderField)}
                            </div>
                        </section>
                    ))}
                </div>

                <footer className="p-10 bg-slate-950 border-t border-white/5 flex gap-4 justify-between items-center">
                    <div className="flex items-center gap-3">
                        <div className={`w-2 h-2 rounded-full ${isPulsing ? 'bg-amber-500 animate-ping' : 'bg-emerald-500'}`}></div>
                        <span className="text-[9px] font-black text-white/40 uppercase tracking-widest">
                            {isPulsing ? '中枢共振中...' : '系统状态已锁定'}
                        </span>
                    </div>
                    <div className="flex gap-4">
                        <Button variant="outline" className="text-white border-white/10 hover:bg-white/5 rounded-2xl h-14 px-8 font-black uppercase text-[10px]" onClick={onClose}>
                            放弃操作
                        </Button>
                        {schema.allowedIntents.map(intent => (
                            <Button 
                                key={intent.type}
                                variant={intent.variant === 'danger' ? 'danger' : intent.variant === 'secondary' ? 'outline' : 'primary'}
                                className={`rounded-2xl h-14 px-10 font-black uppercase text-[10px] tracking-widest shadow-2xl ${intent.variant === 'primary' ? 'bg-indigo-600' : ''}`}
                                onClick={() => handleIntent(intent)}
                                disabled={isPulsing}
                            >
                                {intent.label}
                            </Button>
                        ))}
                    </div>
                </footer>
            </Card>
        </div>
    );
};
