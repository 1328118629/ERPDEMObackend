import React, { useMemo, useState } from 'react';
import type { PluginDefinition } from '../../types';
import { Card, Badge, Button } from '../../ui/components/SharedUI';
import type { CapabilityItem, CapabilityStatus, ReferenceDomain } from './closureModel';
import { buildClosureItems } from './closureModel';

const UI_TEXT = {
    TITLE: 'Closure Map',
    SUBTITLE: 'ERP / MES / WMS closure status (derived from real capabilities in code)',
    FILTER: 'Filter',
    SEARCH: 'Search',
    SHOW: 'Show',
    ALL: 'All',
    DONE: 'Done',
    PARTIAL: 'Partial',
    MISSING: 'Missing',
    GO: 'Go',
    DETAILS: 'Details',
    HIDE: 'Hide',
    DOMAIN_ERP: 'ERP',
    DOMAIN_MES: 'MES',
    DOMAIN_WMS: 'WMS',
} as const;

function statusBadge(s: CapabilityStatus): string {
    if (s === 'DONE') return 'OK';
    if (s === 'PARTIAL') return 'WARN';
    return 'TODO';
}

function toStatusColor(s: CapabilityStatus): string {
    if (s === 'DONE') return 'bg-emerald-50 border-emerald-100';
    if (s === 'PARTIAL') return 'bg-amber-50 border-amber-100';
    return 'bg-rose-50 border-rose-100';
}

export const ClosureMapView: React.FC<{ onNavigate?: (moduleId: string) => void }> = ({ onNavigate }) => {
    const [activeDomain, setActiveDomain] = useState<ReferenceDomain>('ERP');
    const [filter, setFilter] = useState<'ALL' | CapabilityStatus>('ALL');
    const [query, setQuery] = useState('');
    const [openId, setOpenId] = useState<string | null>(null);

    const items: CapabilityItem[] = useMemo(() => {
        return buildClosureItems();
    }, []);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return items
            .filter(i => i.domain === activeDomain)
            .filter(i => (filter === 'ALL' ? true : i.status === filter))
            .filter(i => {
                if (!q) return true;
                const hay = `${i.group} ${i.name} ${i.why}`.toLowerCase();
                return hay.includes(q);
            });
    }, [items, activeDomain, filter, query]);

    const summary = useMemo(() => {
        const scope = items.filter(i => i.domain === activeDomain);
        const total = scope.length;
        const done = scope.filter(i => i.status === 'DONE').length;
        const partial = scope.filter(i => i.status === 'PARTIAL').length;
        const missing = scope.filter(i => i.status === 'MISSING').length;
        const pct = total > 0 ? Math.round((done / total) * 100) : 0;
        return { total, done, partial, missing, pct };
    }, [items, activeDomain]);

    return (
        <div className="space-y-8 animate-in fade-in">
            <header className="flex items-end justify-between">
                <div>
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.TITLE}</div>
                    <div className="mt-1 text-4xl font-black text-slate-900 tracking-tighter uppercase">{UI_TEXT.SUBTITLE}</div>
                </div>
                <div className="flex gap-2">
                    <Button variant="outline" className="h-10 px-5 rounded-2xl bg-white text-[10px] font-black uppercase" onClick={() => setActiveDomain('ERP')}>
                        {UI_TEXT.DOMAIN_ERP}
                    </Button>
                    <Button variant="outline" className="h-10 px-5 rounded-2xl bg-white text-[10px] font-black uppercase" onClick={() => setActiveDomain('MES')}>
                        {UI_TEXT.DOMAIN_MES}
                    </Button>
                    <Button variant="outline" className="h-10 px-5 rounded-2xl bg-white text-[10px] font-black uppercase" onClick={() => setActiveDomain('WMS')}>
                        {UI_TEXT.DOMAIN_WMS}
                    </Button>
                </div>
            </header>

            <div className="grid grid-cols-12 gap-6">
                <Card className="col-span-12 lg:col-span-4 p-6 rounded-[2.5rem] border-slate-100 shadow-sm bg-white">
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.FILTER}</div>
                    <div className="mt-4 flex flex-wrap gap-2">
                        <button onClick={() => setFilter('ALL')} className={`px-4 py-2 rounded-2xl text-[10px] font-black uppercase border ${filter === 'ALL' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}>
                            {UI_TEXT.ALL}
                        </button>
                        <button onClick={() => setFilter('DONE')} className={`px-4 py-2 rounded-2xl text-[10px] font-black uppercase border ${filter === 'DONE' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-200'}`}>
                            {UI_TEXT.DONE}
                        </button>
                        <button onClick={() => setFilter('PARTIAL')} className={`px-4 py-2 rounded-2xl text-[10px] font-black uppercase border ${filter === 'PARTIAL' ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-slate-600 border-slate-200'}`}>
                            {UI_TEXT.PARTIAL}
                        </button>
                        <button onClick={() => setFilter('MISSING')} className={`px-4 py-2 rounded-2xl text-[10px] font-black uppercase border ${filter === 'MISSING' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-600 border-slate-200'}`}>
                            {UI_TEXT.MISSING}
                        </button>
                    </div>
                    <div className="mt-6">
                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.SEARCH}</div>
                        <input
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            className="mt-2 w-full h-11 rounded-2xl border border-slate-200 bg-white px-4 text-[11px] font-mono outline-none focus:border-indigo-500"
                        />
                    </div>
                    <div className="mt-6 p-4 rounded-2xl bg-slate-50 border border-slate-100">
                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Progress</div>
                        <div className="mt-2 flex items-center justify-between">
                            <div className="text-3xl font-black text-slate-900 italic">{summary.pct}%</div>
                            <div className="text-[10px] font-mono text-slate-500">{summary.done}/{summary.total} done</div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                            <Badge status={`DONE_${summary.done}`} size="sm" />
                            <Badge status={`PARTIAL_${summary.partial}`} size="sm" />
                            <Badge status={`MISSING_${summary.missing}`} size="sm" />
                        </div>
                    </div>
                </Card>

                <div className="col-span-12 lg:col-span-8 space-y-4">
                    {filtered.map(i => (
                        <Card key={i.id} className={`p-6 rounded-[2.5rem] border shadow-sm ${toStatusColor(i.status)}`}>
                            <div className="flex items-start justify-between gap-4">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-3">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{i.group}</div>
                                        <Badge status={statusBadge(i.status)} size="sm" />
                                    </div>
                                    <div className="mt-2 text-lg font-black text-slate-900">{i.name}</div>
                                    <div className="mt-1 text-[11px] text-slate-600 font-mono">{i.why}</div>
                                </div>
                                <div className="flex flex-col gap-2 shrink-0">
                                    <Button
                                        variant="outline"
                                        className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                        onClick={() => setOpenId(cur => (cur === i.id ? null : i.id))}
                                    >
                                        {openId === i.id ? UI_TEXT.HIDE : UI_TEXT.DETAILS}
                                    </Button>
                                    {i.navigateTo && onNavigate && (
                                        <Button className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-slate-900 text-white" onClick={() => onNavigate(i.navigateTo!)}>
                                            {UI_TEXT.GO}
                                        </Button>
                                    )}
                                </div>
                            </div>

                            {openId === i.id && (
                                <div className="mt-5 grid grid-cols-12 gap-3">
                                    {i.checks.map(c => (
                                        <div key={c.label} className="col-span-12 md:col-span-6 p-4 rounded-2xl bg-white border border-slate-100 flex items-center justify-between">
                                            <div className="text-[10px] font-mono text-slate-700">{c.label}</div>
                                            <Badge status={c.ok ? 'OK' : 'MISSING'} size="sm" />
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Card>
                    ))}

                    {filtered.length === 0 && (
                        <Card className="p-10 rounded-[2.5rem] border-slate-100 bg-white shadow-sm">
                            <div className="text-sm font-bold text-slate-400">No items match your filters.</div>
                        </Card>
                    )}
                </div>
            </div>
        </div>
    );
};

export const closureMapPlugin: PluginDefinition = {
    id: 'closure_map',
    name: 'Closure Map (ERP/MES/WMS)',
    version: '25.0.0',
    icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 6h16M4 12h16M4 18h16M8 6v12m8-12v12"
            />
        </svg>
    ),
    component: ClosureMapView,
};


