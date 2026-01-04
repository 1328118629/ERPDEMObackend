import React, { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card } from '../../ui/components/SharedUI';

type WorkspaceStrategy = 'MONOREPO' | 'SPLIT_REPO';

type StrategyDecision = {
  version: 1;
  strategy: WorkspaceStrategy;
  rationale: string;
  updatedAtIso: string;
};

const STORAGE_KEY = 'nexus:erp_audit:workspace_strategy:v1';

const UI_TEXT = {
  TITLE: 'Workspace Strategy',
  SUBTITLE: 'Decide whether to keep backend in this repo (monorepo) or split it. This is a product decision: velocity vs isolation.',
  MONOREPO: 'Monorepo (recommended now)',
  SPLIT: 'Split repo (recommended later)',
  SAVE: 'Save decision',
  COPY: 'Copy JSON',
  COPIED: 'Copied',
  RATIONALE: 'Rationale (why we chose this)',
  SIGNALS: 'Signals',
  WHEN_TO_SPLIT: 'Split when…',
  WHEN_TO_MONOREPO: 'Stay monorepo when…',
} as const;

function safeGetStorage(key: string): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

function safeJson(payload: unknown): string {
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return JSON.stringify({ error: 'Could not serialize payload' }, null, 2);
  }
}

function clampText(s: unknown, max = 600): string {
  const text = String(s ?? '');
  return text.length > max ? text.slice(0, max) : text;
}

function defaultDecision(): StrategyDecision {
  return {
    version: 1,
    strategy: 'MONOREPO',
    rationale: 'Early stage: fastest iteration and shared contracts. Split later once domains and APIs stabilize.',
    updatedAtIso: new Date().toISOString(),
  };
}

export const WorkspaceStrategyPanel: React.FC = () => {
  const [copiedAt, setCopiedAt] = useState<number | null>(null);
  const [draft, setDraft] = useState<StrategyDecision>(() => {
    const raw = safeGetStorage(STORAGE_KEY);
    if (!raw) return defaultDecision();
    try {
      const parsed = JSON.parse(raw) as StrategyDecision;
      if (parsed?.version !== 1) return defaultDecision();
      return parsed;
    } catch {
      return defaultDecision();
    }
  });

  useEffect(() => {
    safeSetStorage(STORAGE_KEY, safeJson(draft));
  }, [draft]);

  const copyLabel = useMemo(() => {
    if (!copiedAt) return UI_TEXT.COPY;
    if (Date.now() - copiedAt < 1500) return UI_TEXT.COPIED;
    return UI_TEXT.COPY;
  }, [copiedAt]);

  const signals = useMemo(() => {
    if (draft.strategy === 'MONOREPO') {
      return [
        { id: 'shared-contracts', title: 'Shared contracts', note: 'StateLog DTOs and idempotency rules evolve quickly; monorepo avoids drift.' },
        { id: 'one-command-dev', title: 'One-command dev', note: 'Frontend + backend + DB can be started together with one Compose stack.' },
        { id: 'fast-refactors', title: 'Fast refactors', note: 'Cross-cutting changes (auth, trace IDs, search) are safer when code moves together.' },
      ];
    }
    return [
      { id: 'release-independence', title: 'Independent releases', note: 'Backend can ship on its own cadence without frontend rebuilds.' },
      { id: 'security-boundary', title: 'Security boundary', note: 'Separate repo + CI permissions reduces accidental access to production concerns.' },
      { id: 'multi-team', title: 'Multi-team scaling', note: 'Different teams can own code and CI pipelines without stepping on each other.' },
    ];
  }, [draft.strategy]);

  return (
    <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-black text-slate-900 uppercase tracking-widest">{UI_TEXT.TITLE}</div>
          <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.SUBTITLE}</div>
        </div>
        <Badge status={draft.strategy === 'MONOREPO' ? 'HYBRID' : 'PLANNING'} size="sm" />
      </div>

      <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setDraft((p) => ({ ...p, strategy: 'MONOREPO', updatedAtIso: new Date().toISOString() }))}
          className={`rounded-2xl border p-4 text-left transition-colors ${
            draft.strategy === 'MONOREPO' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900 hover:border-slate-900'
          }`}
        >
          <div className="text-[10px] font-black uppercase tracking-widest">{UI_TEXT.MONOREPO}</div>
          <div className={`mt-2 text-[11px] font-bold ${draft.strategy === 'MONOREPO' ? 'text-slate-200' : 'text-slate-500'}`}>
            Keep `backend-java/` inside `ERPDEMO/` and treat it as the canonical API implementation.
          </div>
        </button>

        <button
          type="button"
          onClick={() => setDraft((p) => ({ ...p, strategy: 'SPLIT_REPO', updatedAtIso: new Date().toISOString() }))}
          className={`rounded-2xl border p-4 text-left transition-colors ${
            draft.strategy === 'SPLIT_REPO' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900 hover:border-slate-900'
          }`}
        >
          <div className="text-[10px] font-black uppercase tracking-widest">{UI_TEXT.SPLIT}</div>
          <div className={`mt-2 text-[11px] font-bold ${draft.strategy === 'SPLIT_REPO' ? 'text-slate-200' : 'text-slate-500'}`}>
            Move backend to a dedicated repo with its own CI, releases, and security posture.
          </div>
        </button>
      </div>

      <div className="mt-5 rounded-2xl border border-slate-100 bg-slate-50 p-4">
        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.SIGNALS}</div>
        <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
          {signals.map((s) => (
            <div key={s.id} className="rounded-2xl border border-slate-100 bg-white p-4">
              <div className="text-[10px] font-black text-slate-900">{s.title}</div>
              <div className="mt-2 text-[11px] font-bold text-slate-500">{s.note}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-100 bg-white p-4">
          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.WHEN_TO_MONOREPO}</div>
          <ul className="mt-3 space-y-2 text-[11px] font-bold text-slate-600">
            <li>Backend is still “StateLog-first” and contracts change weekly.</li>
            <li>You want one repo for one-click onboarding and refactors.</li>
            <li>You do not have separate infra/ops ownership yet.</li>
          </ul>
        </div>
        <div className="rounded-2xl border border-slate-100 bg-white p-4">
          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.WHEN_TO_SPLIT}</div>
          <ul className="mt-3 space-y-2 text-[11px] font-bold text-slate-600">
            <li>API contracts are versioned and stable (no daily DTO churn).</li>
            <li>Backend needs independent deployments + longer support windows.</li>
            <li>Security/compliance requires separate permissions and CI gates.</li>
          </ul>
        </div>
      </div>

      <div className="mt-5 rounded-2xl border border-slate-100 bg-white p-4">
        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.RATIONALE}</div>
        <textarea
          value={draft.rationale}
          onChange={(e) => setDraft((p) => ({ ...p, rationale: clampText(e.target.value), updatedAtIso: new Date().toISOString() }))}
          className="mt-3 w-full min-h-[90px] rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 outline-none focus:border-indigo-500"
          aria-label="Workspace strategy rationale"
        />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button
          variant="outline"
          className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
          onClick={() => setDraft((p) => ({ ...p, updatedAtIso: new Date().toISOString() }))}
        >
          {UI_TEXT.SAVE}
        </Button>
        <Button
          variant="outline"
          className="h-10 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
          onClick={async () => {
            const text = safeJson(draft);
            if (navigator?.clipboard?.writeText) {
              await navigator.clipboard.writeText(text);
              setCopiedAt(Date.now());
            }
          }}
        >
          {copyLabel}
        </Button>
      </div>
    </Card>
  );
};





















