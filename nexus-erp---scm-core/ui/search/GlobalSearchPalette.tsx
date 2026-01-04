import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, SearchInput } from '../components/SharedUI';
import { rankQuickSearch } from './quickSearch';
import { GlobalSearchDoc, GlobalSearchScopeId } from './globalSearchTypes';
import { loadGlobalSearchScope } from './globalSearchLoaders';
import { setFocusContext } from '../interaction/FocusContext';
import { useToast } from '../interaction/toast/ToastContext';

const UI_TEXT = {
    TITLE: 'Global Search',
    SUBTITLE: 'Search across modules (Ctrl+K)',
    PLACEHOLDER: 'Type to search…',
    LOADING: 'Loading…',
    REFRESH: 'Refresh',
    CLOSE: 'Close',
    NO_RESULTS: 'No results.',
} as const;

const SCOPE_LABEL: Record<GlobalSearchScopeId, string> = {
    sales: 'Sales',
    production: 'Production',
    procurement: 'Procurement',
    inventory: 'Inventory',
    supplier: 'Supplier',
    design: 'Design',
    customer: 'Customer',
    logistics: 'Logistics',
    planning: 'Planning',
    finance: 'Finance',
    quality: 'Quality',
} as const;

type Props = {
    open: boolean;
    onClose: () => void;
    onNavigate: (moduleId: string) => void;
    mode: 'LOCAL' | 'GLOBAL';
    defaultScopes: GlobalSearchScopeId[];
};

type ScopeState = {
    docs: GlobalSearchDoc[];
    loadedAtIso: string | null;
    loading: boolean;
    error: string | null;
};

function initScopeState(): Record<GlobalSearchScopeId, ScopeState> {
    return {
        sales: { docs: [], loadedAtIso: null, loading: false, error: null },
        production: { docs: [], loadedAtIso: null, loading: false, error: null },
        procurement: { docs: [], loadedAtIso: null, loading: false, error: null },
        inventory: { docs: [], loadedAtIso: null, loading: false, error: null },
        supplier: { docs: [], loadedAtIso: null, loading: false, error: null },
        design: { docs: [], loadedAtIso: null, loading: false, error: null },
        customer: { docs: [], loadedAtIso: null, loading: false, error: null },
        logistics: { docs: [], loadedAtIso: null, loading: false, error: null },
        planning: { docs: [], loadedAtIso: null, loading: false, error: null },
        finance: { docs: [], loadedAtIso: null, loading: false, error: null },
        quality: { docs: [], loadedAtIso: null, loading: false, error: null },
    };
}

export const GlobalSearchPalette: React.FC<Props> = ({ open, onClose, onNavigate, mode, defaultScopes }) => {
    const toast = useToast();
    const [query, setQuery] = useState('');
    const [activeScopes, setActiveScopes] = useState<Set<GlobalSearchScopeId>>(
        () => new Set(defaultScopes && defaultScopes.length > 0 ? defaultScopes : (['sales'] as GlobalSearchScopeId[]))
    );
    const [scopes, setScopes] = useState<Record<GlobalSearchScopeId, ScopeState>>(() => initScopeState());
    const [cursor, setCursor] = useState(0);
    const inputRef = useRef<HTMLInputElement | null>(null);

    const loadScopes = async (wanted: GlobalSearchScopeId[], reason: 'open' | 'refresh') => {
        setScopes((prev) => {
            const next = { ...prev };
            for (const sid of wanted) next[sid] = { ...next[sid], loading: true, error: null };
            return next;
        });
        const results = await Promise.allSettled(wanted.map((sid) => loadGlobalSearchScope(sid)));
        setScopes((prev) => {
            const next = { ...prev };
            results.forEach((r, idx) => {
                const sid = wanted[idx];
                if (r.status === 'fulfilled') {
                    next[sid] = { docs: r.value.docs, loadedAtIso: r.value.loadedAtIso, loading: false, error: null };
                } else {
                    next[sid] = { ...next[sid], loading: false, error: (r.reason as any)?.message || String(r.reason) };
                }
            });
            return next;
        });
        if (reason === 'refresh') toast.push({ title: 'Search index refreshed', tone: 'success' });
    };

    useEffect(() => {
        if (!open) return;
        // Reset state on open to follow the caller's intent.
        setQuery('');
        setCursor(0);
        setActiveScopes(new Set(defaultScopes && defaultScopes.length > 0 ? defaultScopes : (['sales'] as GlobalSearchScopeId[])));
        setTimeout(() => inputRef.current?.focus(), 0);

        const wanted = (defaultScopes && defaultScopes.length > 0 ? defaultScopes : (['sales'] as GlobalSearchScopeId[])).filter(
            (sid) => scopes[sid].docs.length === 0 && !scopes[sid].loading
        );
        if (wanted.length > 0) void loadScopes(wanted, 'open');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const docs = useMemo(() => {
        const list: GlobalSearchDoc[] = [];
        for (const sid of activeScopes) list.push(...(scopes[sid]?.docs || []));
        return list;
    }, [activeScopes, scopes]);

    const ranked = useMemo(() => {
        const q = query.trim();
        if (!q) return docs.slice(0, 80);
        return rankQuickSearch(docs, q, (d) => d.searchText, { limit: 80 }).map((h) => h.item);
    }, [docs, query]);

    useEffect(() => {
        setCursor(0);
    }, [query, activeScopes]);

    const anyLoading = useMemo(() => Array.from(activeScopes).some((sid) => scopes[sid].loading), [activeScopes, scopes]);

    const pick = (d: GlobalSearchDoc) => {
        setFocusContext(d.action.focus);
        onNavigate(d.action.moduleId);
        onClose();
    };

    if (!open) return null;

    return (
        <div className="fixed inset-0 z-[300] bg-slate-950/60 backdrop-blur-md flex items-start justify-center p-4 md:p-10">
            <div className="w-full max-w-3xl">
                <Card className="p-0 overflow-hidden rounded-[2.5rem] border border-slate-200 shadow-3xl bg-white">
                    <header className="px-8 py-6 border-b border-slate-100 bg-slate-50/70 flex items-start justify-between gap-4">
                        <div className="min-w-0">
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                {UI_TEXT.TITLE}
                            </div>
                            <div className="mt-1 text-sm font-black text-slate-900">
                                {mode === 'GLOBAL' ? 'Search all modules' : 'Search current module'}
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                onClick={() => void loadScopes(Array.from(activeScopes), 'refresh')}
                            >
                                {UI_TEXT.REFRESH}
                            </Button>
                            <Button variant="outline" className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white" onClick={onClose}>
                                {UI_TEXT.CLOSE}
                            </Button>
                        </div>
                    </header>

                    <div className="px-8 py-6 border-b border-slate-100">
                        <SearchInput
                            ref={inputRef}
                            value={query}
                            onChange={(e) => setQuery(String((e.target as any).value || ''))}
                            placeholder={UI_TEXT.PLACEHOLDER}
                        />

                        {mode === 'GLOBAL' && (
                            <div className="mt-4 flex flex-wrap gap-2">
                                {(Object.keys(SCOPE_LABEL) as GlobalSearchScopeId[]).map((sid) => {
                                    const enabled = activeScopes.has(sid);
                                    return (
                                        <button
                                            key={sid}
                                            type="button"
                                            className={`px-4 py-2 rounded-2xl text-[10px] font-black uppercase border transition-all ${
                                                enabled ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                                            }`}
                                            onClick={() => {
                                                setActiveScopes((prev) => {
                                                    const next = new Set(prev);
                                                    if (next.has(sid)) next.delete(sid);
                                                    else next.add(sid);
                                                    if (next.size === 0) next.add(sid); // keep at least 1 scope
                                                    return next;
                                                });
                                            }}
                                        >
                                            {SCOPE_LABEL[sid]}
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {anyLoading && <div className="mt-3 text-[10px] font-mono text-slate-500">{UI_TEXT.LOADING}</div>}
                    </div>

                    <div
                        className="max-h-[65vh] overflow-y-auto custom-scrollbar"
                        onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                                e.preventDefault();
                                onClose();
                                return;
                            }
                            if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                setCursor((c) => Math.min(ranked.length - 1, c + 1));
                                return;
                            }
                            if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                setCursor((c) => Math.max(0, c - 1));
                                return;
                            }
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                const hit = ranked[cursor];
                                if (hit) pick(hit);
                            }
                        }}
                        tabIndex={0}
                    >
                        {ranked.length === 0 ? (
                            <div className="p-10 text-center text-slate-400 font-bold">{UI_TEXT.NO_RESULTS}</div>
                        ) : (
                            <div className="divide-y divide-slate-100">
                                {ranked.map((d, idx) => (
                                    <button
                                        key={`${d.scopeId}:${d.kind}:${d.id}`}
                                        type="button"
                                        className={`w-full text-left px-8 py-5 transition-colors ${
                                            idx === cursor ? 'bg-indigo-50' : 'bg-white hover:bg-slate-50'
                                        }`}
                                        onMouseEnter={() => setCursor(idx)}
                                        onClick={() => pick(d)}
                                    >
                                        <div className="flex items-start justify-between gap-4">
                                            <div className="min-w-0">
                                                <div className="text-[11px] font-black text-slate-900 truncate">{d.title}</div>
                                                <div className="mt-1 text-[10px] font-mono text-slate-500 truncate">{d.subtitle}</div>
                                            </div>
                                            <div className="shrink-0">
                                                <span className="px-3 py-1 rounded-full bg-slate-50 border border-slate-200 text-[9px] font-black uppercase tracking-widest text-slate-600">
                                                    {SCOPE_LABEL[d.scopeId]}
                                                </span>
                                            </div>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </Card>
            </div>
        </div>
    );
};


