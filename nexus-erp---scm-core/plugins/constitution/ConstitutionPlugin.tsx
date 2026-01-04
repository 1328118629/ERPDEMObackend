import React, { useMemo, useState } from 'react';
import type { PluginDefinition } from '../../types';
import { Card, Badge, Button } from '../../ui/components/SharedUI';
import { useUiActionRunner } from '../../ui/interaction/useUiActionRunner';

type ConstitutionTag =
    | 'ONTOLOGY'
    | 'FACTS'
    | 'STABILITY'
    | 'GATING'
    | 'PATCH'
    | 'FREEZE'
    | 'SCOPE'
    | 'GOVERNANCE'
    | 'LEARNING';

type ConstitutionChapterId =
    | 'ONTOLOGY'
    | 'CAUSAL_STABILITY'
    | 'GATING'
    | 'PATCH'
    | 'FREEZE_BOUNDARY'
    | 'GOVERNANCE'
    | 'LEARNING';

type ConstitutionArticle = {
    id: string;
    chapterId: ConstitutionChapterId;
    title: string;
    tags: ConstitutionTag[];
    statements: string[];
    allowed?: string[];
    forbidden?: string[];
    pipeline?: string[];
    mapping?: Array<{ label: string; file: string }>;
};

type ViewMode = 'EXPLORE' | 'CHECKLIST' | 'THRESHOLDS' | 'GRAPH';

const UI_TEXT = {
    TITLE: 'Governance Constitution',
    SUBTITLE: 'Agentic System Stability Constitution (frozen into enforceable rules)',
    VIEW_EXPLORE: 'Explore',
    VIEW_CHECKLIST: 'PR Checklist',
    VIEW_THRESHOLDS: 'Threshold Policy',
    VIEW_GRAPH: 'Constraint Graph',
    FILTER_CHAPTER: 'Chapter',
    FILTER_TAG: 'Tag',
    FILTER_ALL: 'All',
    SEARCH: 'Search',
    COPY: 'Copy',
    SAVE: 'Save',
    RESET: 'Reset',
    EXPORT_JSON: 'Export JSON',
    NAV_GATING: 'Open Gating Lab',
    NAV_CLOSURE: 'Open Closure Map',
} as const;

const STORAGE_KEYS = {
    thresholds: 'nexus:constitution:thresholdPolicy:v1',
} as const;

function safeGet(key: string): string {
    try {
        return String(window?.localStorage?.getItem(key) || '');
    } catch {
        return '';
    }
}

function safeSet(key: string, value: string): void {
    try {
        window?.localStorage?.setItem(key, value);
    } catch {
        // ignore
    }
}

function buildArticles(): ConstitutionArticle[] {
    // Source of truth: the user-pasted constitution text (v1.0).
    // We keep it structured so the UI can filter/search and generate checklists.
    return [
        {
            id: 'A1',
            chapterId: 'ONTOLOGY',
            title: 'Article 1 — The system is a state machine, not spreadsheets',
            tags: ['ONTOLOGY', 'STABILITY'],
            statements: [
                'ERP is a long-horizon state evolution system.',
                'Each Order / SKU / MO is an execution trajectory.',
                'Recomputing entire tables is a category error.',
            ],
            allowed: ['StateLog as timeline of facts', 'Decision/Patch as state transition operators'],
            mapping: [{ label: 'Causal facts', file: 'core/CausalEngine.ts' }],
        },
        {
            id: 'A2',
            chapterId: 'ONTOLOGY',
            title: 'Article 2 — Separate facts from beliefs',
            tags: ['FACTS', 'STABILITY'],
            statements: [
                'Fact ≠ business inference.',
                'State ≠ strategy.',
                'Ledger ≠ estimation.',
            ],
            forbidden: ['Implicit cross-domain inference', 'Ad-hoc joins across domains at decision time'],
            allowed: ['Explicit facts', 'Snapshoted strategy (business snapshot)'],
        },
        {
            id: 'A3',
            chapterId: 'CAUSAL_STABILITY',
            title: 'Article 3 — Failure is trajectory amplification, not a single bug',
            tags: ['STABILITY'],
            statements: [
                'Small errors amplify via repeated automation.',
                'Each step can look locally reasonable while the trajectory fails systemically.',
                'Evaluate stability of trajectories, not “smartness” of one decision.',
            ],
        },
        {
            id: 'A4',
            chapterId: 'CAUSAL_STABILITY',
            title: 'Article 4 — Coordination threshold exists; reduce coordination beyond it',
            tags: ['STABILITY', 'GOVERNANCE'],
            statements: [
                'Adding more auto-collaboration is not always better.',
                'If Surprise/Arbitration/Rollback increases, the system crossed the coordination threshold.',
                'Past the threshold, reduce coordination rather than add algorithms.',
            ],
        },
        {
            id: 'A5',
            chapterId: 'GATING',
            title: 'Article 5 — All automation must pass a gate',
            tags: ['GATING', 'GOVERNANCE'],
            forbidden: ['Direct auto scheduling', 'Direct auto posting', 'Direct auto cross-line', 'Direct auto outsource'],
            pipeline: ['Fact', 'Decision', 'Gate', 'Patch', 'Execute'],
            statements: ['Automation is never a direct wire; gating is mandatory.'],
            mapping: [{ label: 'Gate + auto posting capability', file: 'application/capabilities/FinanceIntegratedCapabilities.ts' }],
        },
        {
            id: 'A6',
            chapterId: 'GATING',
            title: 'Article 6 — Gating must modulate, not just allow/deny',
            tags: ['GATING', 'STABILITY'],
            statements: [
                'Binary gating is not the final form.',
                'Gate output must modulate amplitude and scope.',
            ],
            allowed: ['Limit amount', 'Limit number of documents', 'Disallow cross-line', 'Respect freeze window', 'Require arbitration'],
        },
        {
            id: 'A7',
            chapterId: 'GATING',
            title: 'Article 7 — Gate acts on actions, not on historical states',
            tags: ['GATING', 'FACTS'],
            statements: [
                'Gate must not rewrite facts.',
                'Gate must not “learn” the whole causal chain.',
                'Gate modulates proposed decision outputs only.',
            ],
        },
        {
            id: 'A8',
            chapterId: 'PATCH',
            title: 'Article 8 — Patch, never replace',
            tags: ['PATCH', 'STABILITY'],
            forbidden: ['Recompute entire schedule', 'Overwrite versions', 'Implicitly delete history'],
            statements: ['All change must be a diff / patch that preserves history.'],
        },
        {
            id: 'A9',
            chapterId: 'PATCH',
            title: 'Article 9 — Patch must be atomic and compensatable',
            tags: ['PATCH', 'GOVERNANCE'],
            statements: [
                'Each patch action must define Preconditions, Effects, Compensation.',
                'No-compensation automation is a governance violation.',
            ],
        },
        {
            id: 'A10',
            chapterId: 'FREEZE_BOUNDARY',
            title: 'Article 10 — Freeze window is mandatory',
            tags: ['FREEZE', 'GOVERNANCE'],
            statements: [
                'Freeze protects in-flight real world execution (issued/started/assigned).',
                'Within freeze, require arbitration; forbid auto patch.',
            ],
        },
        {
            id: 'A11',
            chapterId: 'FREEZE_BOUNDARY',
            title: 'Article 11 — Automation must operate locally',
            tags: ['SCOPE', 'STABILITY'],
            statements: ['Single line / single workcenter / single order family / single window. Cross-domain requires arbitration.'],
        },
        {
            id: 'A12',
            chapterId: 'GOVERNANCE',
            title: 'Article 12 — Arbitration is a structural feature',
            tags: ['GOVERNANCE'],
            statements: [
                'When gating blocks, cross-freeze, cross financial threshold, or repeated rescheduling, create an ArbitrationTicket.',
                'Arbitration is not a fallback; it is a design target.',
            ],
            mapping: [{ label: 'Tickets', file: 'application/FinanceGovernanceService.ts' }],
        },
        {
            id: 'A13',
            chapterId: 'LEARNING',
            title: 'Article 13 — AI must not learn causal ontology',
            tags: ['LEARNING', 'FACTS'],
            statements: [
                'AI must not learn the full causal DAG.',
                'AI is allowed to learn (Disturbance + Snapshot + Gate) → (Patch + Outcome).',
            ],
        },
        {
            id: 'A14',
            chapterId: 'LEARNING',
            title: 'Article 14 — Outcome is the only supervision signal',
            tags: ['LEARNING', 'STABILITY'],
            statements: [
                'Supervise on stability, arbitration, rollback rate, KPI improvement.',
                'The goal is a quieter system, not a smarter one.',
            ],
        },
    ];
}

function chapterLabel(id: ConstitutionChapterId): string {
    if (id === 'ONTOLOGY') return 'Ontology';
    if (id === 'CAUSAL_STABILITY') return 'Causal & Stability';
    if (id === 'GATING') return 'Gating';
    if (id === 'PATCH') return 'Patch';
    if (id === 'FREEZE_BOUNDARY') return 'Freeze & Boundary';
    if (id === 'GOVERNANCE') return 'Governance';
    return 'Learning';
}

function prettyJson(obj: unknown): string {
    return JSON.stringify(obj, null, 2);
}

const ThresholdPolicyEditor: React.FC = () => {
    const uiAction = useUiActionRunner();
    const [draft, setDraft] = useState(() => {
        const raw = safeGet(STORAGE_KEYS.thresholds).trim();
        if (!raw) {
            return {
                version: 'v1',
                coordinationThreshold: {
                    surpriseRateMax: '',
                    arbitrationRateMax: '',
                    rollbackRateMax: '',
                },
                financialThreshold: {
                    maxAutoPostAmount: '',
                    requireArbitrationOver: '',
                },
                freezeWindow: {
                    enforce: true,
                    forbidAutoPatch: true,
                },
            };
        }
        try {
            return JSON.parse(raw);
        } catch {
            return { raw };
        }
    });

    const save = async () => {
        await uiAction.run({
            label: 'SAVE_CONSTITUTION_THRESHOLD_POLICY',
            traceToken: 'TRC-CONSTITUTION',
            subjectId: 'THRESHOLD_POLICY',
            action: async () => {
                safeSet(STORAGE_KEYS.thresholds, prettyJson(draft));
                return true;
            },
            successMessage: 'Policy saved.',
        });
    };

    const exportJson = async () => {
        const text = prettyJson(draft);
        await uiAction.run({
            label: 'COPY_CONSTITUTION_THRESHOLD_POLICY',
            traceToken: 'TRC-CONSTITUTION',
            subjectId: 'THRESHOLD_POLICY',
            action: async () => {
                if (navigator?.clipboard?.writeText) await navigator.clipboard.writeText(text);
                return true;
            },
            successMessage: 'Policy JSON copied.',
        });
    };

    return (
        <div className="grid grid-cols-12 gap-6">
            <div className="col-span-12 md:col-span-7">
                <Card className="p-8 rounded-[2.5rem] bg-white border border-slate-100 shadow-xl">
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Threshold policy</div>
                            <div className="mt-2 text-[11px] font-mono text-slate-500">
                                Stored at <span className="text-slate-900">{STORAGE_KEYS.thresholds}</span>.
                            </div>
                        </div>
                        <div className="flex gap-2">
                            <Button variant="outline" className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white" onClick={exportJson}>
                                {UI_TEXT.EXPORT_JSON}
                            </Button>
                            <Button className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-slate-900 text-white" onClick={save}>
                                {UI_TEXT.SAVE}
                            </Button>
                        </div>
                    </div>

                    <div className="mt-6 space-y-6">
                        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-100">
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Coordination threshold</div>
                            <div className="mt-4 grid grid-cols-12 gap-3">
                                {(['surpriseRateMax', 'arbitrationRateMax', 'rollbackRateMax'] as const).map((k) => (
                                    <div key={k} className="col-span-12 md:col-span-4">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">{k}</div>
                                        <input
                                            value={String(draft?.coordinationThreshold?.[k] ?? '')}
                                            onChange={(e) =>
                                                setDraft((cur: any) => ({
                                                    ...cur,
                                                    coordinationThreshold: { ...(cur?.coordinationThreshold || {}), [k]: e.target.value },
                                                }))
                                            }
                                            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-100">
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Financial gating threshold</div>
                            <div className="mt-4 grid grid-cols-12 gap-3">
                                {(['maxAutoPostAmount', 'requireArbitrationOver'] as const).map((k) => (
                                    <div key={k} className="col-span-12 md:col-span-6">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">{k}</div>
                                        <input
                                            value={String(draft?.financialThreshold?.[k] ?? '')}
                                            onChange={(e) =>
                                                setDraft((cur: any) => ({
                                                    ...cur,
                                                    financialThreshold: { ...(cur?.financialThreshold || {}), [k]: e.target.value },
                                                }))
                                            }
                                            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-100">
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Freeze window</div>
                            <div className="mt-4 grid grid-cols-12 gap-3">
                                {(['enforce', 'forbidAutoPatch'] as const).map((k) => (
                                    <div key={k} className="col-span-12 md:col-span-6">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">{k}</div>
                                        <select
                                            value={String(Boolean(draft?.freezeWindow?.[k]))}
                                            onChange={(e) =>
                                                setDraft((cur: any) => ({
                                                    ...cur,
                                                    freezeWindow: { ...(cur?.freezeWindow || {}), [k]: e.target.value === 'true' },
                                                }))
                                            }
                                            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                                        >
                                            <option value="true">true</option>
                                            <option value="false">false</option>
                                        </select>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </Card>
            </div>
            <div className="col-span-12 md:col-span-5">
                <Card className="p-8 rounded-[2.5rem] bg-white border border-slate-100 shadow-xl">
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Policy JSON preview</div>
                    <pre className="mt-4 text-[11px] font-mono bg-slate-950 text-slate-100 p-4 rounded-2xl overflow-auto max-h-[520px]">
                        {prettyJson(draft)}
                    </pre>
                </Card>
            </div>
        </div>
    );
};

const ConstraintGraph: React.FC = () => {
    const nodes = [
        { id: 'FACT', label: 'Fact', x: 80, y: 90 },
        { id: 'DECISION', label: 'Decision', x: 260, y: 90 },
        { id: 'GATE', label: 'Gate', x: 440, y: 90 },
        { id: 'PATCH', label: 'Patch', x: 620, y: 90 },
        { id: 'EXECUTE', label: 'Execute', x: 800, y: 90 },
        { id: 'FREEZE', label: 'Freeze Window', x: 440, y: 220 },
        { id: 'ARBITRATE', label: 'ArbitrationTicket', x: 620, y: 220 },
        { id: 'OUTCOME', label: 'Outcome', x: 800, y: 220 },
    ];
    const edges = [
        { from: 'FACT', to: 'DECISION', label: '' },
        { from: 'DECISION', to: 'GATE', label: '' },
        { from: 'GATE', to: 'PATCH', label: 'modulate' },
        { from: 'PATCH', to: 'EXECUTE', label: '' },
        { from: 'GATE', to: 'ARBITRATE', label: 'blocked/high-risk' },
        { from: 'FREEZE', to: 'ARBITRATE', label: 'forced' },
        { from: 'EXECUTE', to: 'OUTCOME', label: '' },
        { from: 'OUTCOME', to: 'GATE', label: 'learn (allowed)' },
    ];

    const byId = new Map(nodes.map((n) => [n.id, n]));

    return (
        <Card className="p-8 rounded-[2.5rem] bg-white border border-slate-100 shadow-xl">
            <div className="flex items-start justify-between gap-4">
                <div>
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Constraint graph</div>
                    <div className="mt-2 text-[11px] font-mono text-slate-500">
                        Visualize: Fact → Decision → Gate → Patch → Execute, with Freeze/Arbitration and Outcome learning boundary.
                    </div>
                </div>
            </div>
            <div className="mt-6 overflow-auto">
                <svg width={920} height={300} className="bg-slate-50 rounded-[2rem] border border-slate-100">
                    {edges.map((e, idx) => {
                        const a = byId.get(e.from)!;
                        const b = byId.get(e.to)!;
                        const x1 = a.x + 70;
                        const y1 = a.y;
                        const x2 = b.x - 70;
                        const y2 = b.y;
                        const mx = (x1 + x2) / 2;
                        const my = (y1 + y2) / 2;
                        return (
                            <g key={idx}>
                                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#94a3b8" strokeWidth={2} />
                                {e.label && (
                                    <text x={mx} y={my - 8} fontSize={10} fontFamily="ui-monospace, SFMono-Regular" fill="#64748b" textAnchor="middle">
                                        {e.label}
                                    </text>
                                )}
                            </g>
                        );
                    })}
                    {nodes.map((n) => (
                        <g key={n.id}>
                            <rect x={n.x - 70} y={n.y - 26} width={140} height={52} rx={18} fill="#ffffff" stroke="#e2e8f0" />
                            <text x={n.x} y={n.y + 4} fontSize={12} fontWeight={800} fontFamily="ui-sans-serif" fill="#0f172a" textAnchor="middle">
                                {n.label}
                            </text>
                        </g>
                    ))}
                </svg>
            </div>
        </Card>
    );
};

export const ConstitutionView: React.FC<{ onNavigate?: (moduleId: string) => void }> = ({ onNavigate }) => {
    const uiAction = useUiActionRunner();
    const [mode, setMode] = useState<ViewMode>('EXPLORE');
    const [chapter, setChapter] = useState<ConstitutionChapterId | 'ALL'>('ALL');
    const [tag, setTag] = useState<ConstitutionTag | 'ALL'>('ALL');
    const [query, setQuery] = useState('');

    const articles = useMemo(() => buildArticles(), []);

    const chapterOptions = useMemo(() => {
        const ids: Array<ConstitutionChapterId> = ['ONTOLOGY', 'CAUSAL_STABILITY', 'GATING', 'PATCH', 'FREEZE_BOUNDARY', 'GOVERNANCE', 'LEARNING'];
        return ids.map((id) => ({ id, label: chapterLabel(id) }));
    }, []);

    const tagOptions = useMemo(() => {
        const all = new Set<ConstitutionTag>();
        articles.forEach((a) => a.tags.forEach((t) => all.add(t)));
        return Array.from(all.values()).sort();
    }, [articles]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return articles
            .filter((a) => (chapter === 'ALL' ? true : a.chapterId === chapter))
            .filter((a) => (tag === 'ALL' ? true : a.tags.includes(tag)))
            .filter((a) => {
                if (!q) return true;
                const hay = `${a.id} ${a.title} ${(a.statements || []).join(' ')} ${(a.allowed || []).join(' ')} ${(a.forbidden || []).join(' ')}`.toLowerCase();
                return hay.includes(q);
            });
    }, [articles, chapter, tag, query]);

    const checklist = useMemo(() => {
        return [
            'Does the change preserve Fact/Decision separation (no fact rewrite)?',
            'If it is automation: does it pass Gate (no direct wire)?',
            'Is Gate output modulation explicit (amount/scope/freeze/arbitration)?',
            'Is the change a Patch (diff) rather than recompute/replace?',
            'Does every patch action define Preconditions/Effects/Compensation?',
            'Is there a Freeze window rule preventing auto patch in in-flight execution?',
            'Is the automation scoped locally (line/workcenter/window), otherwise creates arbitration?',
            'If risk is high: does it create ArbitrationTicket and avoid silent failure?',
            'Does the UI avoid automatic navigation side-effects (only user-triggered)?',
            'Is the success criterion “system quieter” (stability/arbitration/rollback) rather than “smarter” output?',
        ];
    }, []);

    const copyChecklist = async () => {
        const text = checklist.map((x, i) => `${i + 1}. ${x}`).join('\n');
        await uiAction.run({
            label: 'COPY_PR_CHECKLIST',
            traceToken: 'TRC-CONSTITUTION',
            subjectId: 'CHECKLIST',
            action: async () => {
                if (navigator?.clipboard?.writeText) await navigator.clipboard.writeText(text);
                return true;
            },
            successMessage: 'Checklist copied.',
        });
    };

    return (
        <div className="space-y-8">
            <header className="flex items-end justify-between gap-4">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase italic leading-none">{UI_TEXT.TITLE}</h1>
                    <p className="text-slate-400 mt-4 font-bold uppercase text-[10px] tracking-[0.35em] border-l-4 border-indigo-600 pl-6 italic">
                        {UI_TEXT.SUBTITLE}
                    </p>
                </div>
                <div className="flex gap-2">
                    <Button variant="outline" className="h-11 px-4 rounded-2xl font-black text-[10px] uppercase bg-white" onClick={() => onNavigate?.('gating_lab')}>
                        {UI_TEXT.NAV_GATING}
                    </Button>
                    <Button variant="outline" className="h-11 px-4 rounded-2xl font-black text-[10px] uppercase bg-white" onClick={() => onNavigate?.('closure_map')}>
                        {UI_TEXT.NAV_CLOSURE}
                    </Button>
                </div>
            </header>

            <div className="flex gap-2 p-1.5 bg-slate-100 rounded-2xl shadow-inner w-fit">
                <button onClick={() => setMode('EXPLORE')} className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${mode === 'EXPLORE' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'}`}>{UI_TEXT.VIEW_EXPLORE}</button>
                <button onClick={() => setMode('CHECKLIST')} className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${mode === 'CHECKLIST' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'}`}>{UI_TEXT.VIEW_CHECKLIST}</button>
                <button onClick={() => setMode('THRESHOLDS')} className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${mode === 'THRESHOLDS' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'}`}>{UI_TEXT.VIEW_THRESHOLDS}</button>
                <button onClick={() => setMode('GRAPH')} className={`px-6 py-2.5 text-[10px] font-black rounded-xl transition-all uppercase tracking-widest ${mode === 'GRAPH' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-500 hover:text-slate-800'}`}>{UI_TEXT.VIEW_GRAPH}</button>
            </div>

            {mode === 'CHECKLIST' && (
                <Card className="p-10 rounded-[3rem] bg-white border border-slate-100 shadow-xl">
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Commit-level checklist</div>
                            <div className="mt-2 text-[11px] font-mono text-slate-500">Use this to reject PRs that violate the constitution.</div>
                        </div>
                        <Button className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-slate-900 text-white" onClick={copyChecklist}>
                            {UI_TEXT.COPY}
                        </Button>
                    </div>
                    <div className="mt-6 space-y-3">
                        {checklist.map((it, idx) => (
                            <div key={idx} className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-start gap-4">
                                <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center text-[10px] font-black">{idx + 1}</div>
                                <div className="text-[11px] font-mono text-slate-700">{it}</div>
                            </div>
                        ))}
                    </div>
                </Card>
            )}

            {mode === 'THRESHOLDS' && <ThresholdPolicyEditor />}

            {mode === 'GRAPH' && <ConstraintGraph />}

            {mode === 'EXPLORE' && (
                <div className="grid grid-cols-12 gap-6">
                    <div className="col-span-12 md:col-span-4">
                        <Card className="p-8 rounded-[2.5rem] bg-white border border-slate-100 shadow-xl">
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.SEARCH}</div>
                            <input
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                className="mt-3 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                            />

                            <div className="mt-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.FILTER_CHAPTER}</div>
                            <select
                                value={chapter}
                                onChange={(e) => setChapter((e.target.value as any) || 'ALL')}
                                className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                            >
                                <option value="ALL">{UI_TEXT.FILTER_ALL}</option>
                                {chapterOptions.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.label}
                                    </option>
                                ))}
                            </select>

                            <div className="mt-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.FILTER_TAG}</div>
                            <select
                                value={tag}
                                onChange={(e) => setTag((e.target.value as any) || 'ALL')}
                                className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                            >
                                <option value="ALL">{UI_TEXT.FILTER_ALL}</option>
                                {tagOptions.map((t) => (
                                    <option key={t} value={t}>
                                        {t}
                                    </option>
                                ))}
                            </select>
                        </Card>
                    </div>

                    <div className="col-span-12 md:col-span-8 space-y-6">
                        {filtered.map((a) => (
                            <Card key={a.id} className="p-8 rounded-[2.5rem] bg-white border border-slate-100 shadow-xl">
                                <div className="flex items-start justify-between gap-4">
                                    <div className="min-w-0">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                            {a.id} • {chapterLabel(a.chapterId)}
                                        </div>
                                        <div className="mt-2 text-lg font-black text-slate-900">{a.title}</div>
                                        <div className="mt-3 flex flex-wrap gap-2">
                                            {a.tags.map((t) => (
                                                <span key={t} className="px-3 py-1 rounded-full bg-slate-50 border border-slate-100 text-[10px] font-mono text-slate-600">
                                                    {t}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                    <Badge status={a.chapterId} size="sm" />
                                </div>

                                <div className="mt-6 space-y-2">
                                    {a.statements.map((s, idx) => (
                                        <div key={idx} className="text-[11px] font-mono text-slate-700">
                                            - {s}
                                        </div>
                                    ))}
                                </div>

                                {a.pipeline && a.pipeline.length > 0 && (
                                    <div className="mt-5 p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Pipeline</div>
                                        <div className="mt-2 flex flex-wrap gap-2">
                                            {a.pipeline.map((p) => (
                                                <span key={p} className="px-3 py-1 rounded-full bg-white border border-slate-100 text-[10px] font-mono text-slate-800">
                                                    {p}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {(a.allowed || []).length > 0 && (
                                    <div className="mt-5 p-4 rounded-2xl bg-emerald-50 border border-emerald-100">
                                        <div className="text-[10px] font-black text-emerald-700 uppercase tracking-widest">Allowed</div>
                                        <div className="mt-2 space-y-1">
                                            {(a.allowed || []).map((x, idx) => (
                                                <div key={idx} className="text-[11px] font-mono text-emerald-900">
                                                    - {x}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {(a.forbidden || []).length > 0 && (
                                    <div className="mt-4 p-4 rounded-2xl bg-rose-50 border border-rose-100">
                                        <div className="text-[10px] font-black text-rose-700 uppercase tracking-widest">Forbidden</div>
                                        <div className="mt-2 space-y-1">
                                            {(a.forbidden || []).map((x, idx) => (
                                                <div key={idx} className="text-[11px] font-mono text-rose-900">
                                                    - {x}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {(a.mapping || []).length > 0 && (
                                    <div className="mt-5 p-4 rounded-2xl bg-white border border-slate-100">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Code anchors</div>
                                        <div className="mt-2 space-y-2">
                                            {(a.mapping || []).map((m) => (
                                                <div key={m.file} className="flex items-center justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <div className="text-[10px] font-black text-slate-700 uppercase">{m.label}</div>
                                                        <div className="text-[11px] font-mono text-slate-500 truncate">{m.file}</div>
                                                    </div>
                                                    <Button
                                                        variant="outline"
                                                        className="h-9 px-3 rounded-xl font-black text-[9px] uppercase bg-white"
                                                        onClick={async () => {
                                                            await uiAction.run({
                                                                label: 'COPY_CODE_ANCHOR',
                                                                traceToken: 'TRC-CONSTITUTION',
                                                                subjectId: a.id,
                                                                action: async () => {
                                                                    if (navigator?.clipboard?.writeText) await navigator.clipboard.writeText(m.file);
                                                                    return true;
                                                                },
                                                                successMessage: 'File path copied.',
                                                            });
                                                        }}
                                                    >
                                                        {UI_TEXT.COPY}
                                                    </Button>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </Card>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

export const constitutionPlugin: PluginDefinition = {
    id: 'constitution',
    name: 'Constitution (Gov)',
    version: '1.0.0',
    icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M8 4h8m-8 4h8m-7 4h6m-5 4h4m-9 4h10a2 2 0 002-2V6a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z"
            />
        </svg>
    ),
    component: ConstitutionView,
};

























