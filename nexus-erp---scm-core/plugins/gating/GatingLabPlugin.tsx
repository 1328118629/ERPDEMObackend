import React, { useMemo, useState } from 'react';
import { PluginDefinition, StateLog } from '../../types';
import { Card, Button, Badge } from '../../ui/components/SharedUI';
import { gatedAttention } from '../../application/GatedAttentionMechanism';
import { financeRepo } from '../../infrastructure/FinanceRepo';
import { causalEngine } from '../../core/CausalEngine';

const UI_TEXT = {
  TITLE: 'Gating Lab (Math Verification)',
  SUBTITLE: 'Rolling mean → surprise → logit → gateScore → adjustedAmount',
  INPUTS: 'Inputs',
  RESULTS: 'Results',
  SANITY: 'Sanity Suite (Deterministic)',
  AUDIT: 'Recent Gating Decisions (Causal Trace)',
  EVALUATE: 'Evaluate',
  RUN_SANITY: 'Run 50-case suite',
  CLEAR: 'Clear',
  PASSED: 'PASSED',
  REJECTED: 'REJECTED',
  TICKET_CREATED: 'Ticket Created',
  NO_TICKET: 'No Ticket',
} as const;

type DomainId = 'PROCUREMENT' | 'SALES' | 'INVENTORY' | 'FINANCE' | 'PRODUCTION' | 'GOVERNANCE';

type SanityResult = {
  id: string;
  passed: boolean;
  message: string;
};

function safeNumber(input: string, fallback: number): number {
  const n = Number(input);
  return Number.isFinite(n) ? n : fallback;
}

function formatMoney(n: number | undefined): string {
  if (n === undefined) return '—';
  if (!Number.isFinite(n)) return 'NaN';
  return n.toFixed(2);
}

function formatPct(n: number | undefined): string {
  if (n === undefined) return '—';
  if (!Number.isFinite(n)) return 'NaN';
  return `${(n * 100).toFixed(1)}%`;
}

const InputRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-12 gap-4 items-center">
    <div className="col-span-12 md:col-span-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">
      {label}
    </div>
    <div className="col-span-12 md:col-span-8">{children}</div>
  </div>
);

const ValuePill: React.FC<{ label: string; value: string; tone?: 'neutral' | 'good' | 'warn' | 'bad' }> = ({
  label,
  value,
  tone = 'neutral',
}) => {
  const toneClass =
    tone === 'good'
      ? 'bg-emerald-50 border-emerald-100 text-emerald-800'
      : tone === 'warn'
        ? 'bg-amber-50 border-amber-100 text-amber-900'
        : tone === 'bad'
          ? 'bg-rose-50 border-rose-100 text-rose-900'
          : 'bg-slate-50 border-slate-100 text-slate-800';

  return (
    <div className={`p-4 rounded-2xl border ${toneClass}`}>
      <div className="text-[9px] font-black uppercase tracking-widest opacity-70">{label}</div>
      <div className="text-lg font-black mt-1">{value}</div>
    </div>
  );
};

const GatingLabView: React.FC = () => {
  const [domainId, setDomainId] = useState<DomainId>('PROCUREMENT');
  const [ruleCode, setRuleCode] = useState('P2P_ACCRUAL');
  const [sourceId, setSourceId] = useState('PO-2024-055');
  const [eventType, setEventType] = useState('OrderApproved@v1');
  const [amountRaw, setAmountRaw] = useState('100000');
  const [confidenceRaw, setConfidenceRaw] = useState('0.95');
  const [windowSizeRaw, setWindowSizeRaw] = useState('30');

  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [sanity, setSanity] = useState<SanityResult[] | null>(null);

  const amount = useMemo(() => safeNumber(amountRaw, 0), [amountRaw]);
  const confidence = useMemo(() => safeNumber(confidenceRaw, 1), [confidenceRaw]);
  const windowSize = useMemo(() => Math.max(1, Math.floor(safeNumber(windowSizeRaw, 30))), [windowSizeRaw]);

  const recentGateDecisions = useMemo(() => {
    return causalEngine
      .getFullHistory()
      .filter((h: StateLog) => h.eventType === 'GatingDecisionLogged@v1')
      .slice(-15)
      .reverse();
  }, [result, sanity]);

  const evaluate = async () => {
    setIsRunning(true);
    setSanity(null);
    setTicketId(null);
    try {
      const historicalAverage = await gatedAttention.calculateRollingMean(ruleCode, sourceId, windowSize);
      const beforeTickets = (await financeRepo.getFiscalPeriod('FY2024-LIVE')).tickets.map(t => t.id);

      const gate = await gatedAttention.gate(
        {
          amount,
          historicalAverage,
          eventType,
          domainId,
          traceToken: `TRC-GATE-LAB-${sourceId}`,
          subjectId: sourceId,
          ruleCode,
          sourceId,
          decisionOutput: { amount, sourceId, ruleCode, note: 'GatingLab' },
          confidence,
        },
        amount,
      );

      const afterAgg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
      const newTicket = afterAgg.tickets.find(t => !beforeTickets.includes(t.id) && t.sourceTraceToken === sourceId);
      setTicketId(newTicket?.id || null);

      setResult({
        historicalAverage,
        gate,
      });
    } finally {
      setIsRunning(false);
    }
  };

  const runSanitySuite = async () => {
    setIsRunning(true);
    setResult(null);
    try {
      const suite: SanityResult[] = [];

      const historicalAverage = await gatedAttention.calculateRollingMean(ruleCode, sourceId, windowSize);

      for (let i = 0; i < 50; i++) {
        const testAmount = 1000 + i * 2500;
        const testConfidence = Math.max(0.1, Math.min(1, 0.3 + i / 70));

        const gate = await gatedAttention.gate(
          {
            amount: testAmount,
            historicalAverage,
            eventType,
            domainId,
            traceToken: `TRC-GATE-SUITE-${sourceId}-${i}`,
            subjectId: `${sourceId}-${i}`,
            ruleCode,
            sourceId,
            decisionOutput: { amount: testAmount, index: i, ruleCode },
            confidence: testConfidence,
          },
          testAmount,
        );

        const inv1 = gate.gateScore > 0 && gate.gateScore < 1;
        const inv2 =
          !gate.passed ? gate.adjustedAmount === undefined : gate.adjustedAmount !== undefined && gate.adjustedAmount <= testAmount;
        const inv3 = gate.adjustedAmount !== undefined ? Math.abs(gate.adjustedAmount - testAmount * gate.gateScore) < 1e-6 : true;

        const passed = inv1 && inv2 && inv3;
        suite.push({
          id: `case-${i + 1}`,
          passed,
          message: passed
            ? `OK: score=${gate.gateScore.toFixed(4)} adjusted=${formatMoney(gate.adjustedAmount)}`
            : `FAIL: inv1=${inv1} inv2=${inv2} inv3=${inv3}`,
        });
      }

      setSanity(suite);
    } finally {
      setIsRunning(false);
    }
  };

  const clear = () => {
    setResult(null);
    setSanity(null);
    setTicketId(null);
  };

  const statusTone = result?.gate?.passed ? 'good' : result ? 'bad' : 'neutral';

  return (
    <div className="space-y-8 animate-in fade-in pb-32">
      <header className="px-2">
        <div className="flex items-end justify-between gap-6 flex-wrap">
          <div>
            <h1 className="text-4xl font-black text-slate-900 tracking-tighter uppercase italic">{UI_TEXT.TITLE}</h1>
            <p className="text-slate-500 mt-3 font-bold uppercase text-[10px] tracking-[0.35em] border-l-4 border-indigo-600 pl-4 italic">
              {UI_TEXT.SUBTITLE}
            </p>
          </div>
          <div className="flex gap-2">
            <Button onClick={evaluate} disabled={isRunning} className="h-12 px-6 rounded-2xl">
              {UI_TEXT.EVALUATE}
            </Button>
            <Button onClick={runSanitySuite} disabled={isRunning} variant="secondary" className="h-12 px-6 rounded-2xl">
              {UI_TEXT.RUN_SANITY}
            </Button>
            <Button onClick={clear} disabled={isRunning} variant="ghost" className="h-12 px-6 rounded-2xl">
              {UI_TEXT.CLEAR}
            </Button>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 xl:col-span-5 space-y-6">
          <Card className="p-8 rounded-[2.5rem]">
            <div className="flex items-center justify-between mb-6">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.INPUTS}</div>
              <Badge status={isRunning ? 'PROCESSING' : 'READY'} size="sm" />
            </div>

            <div className="space-y-5">
              <InputRow label="Domain">
                <select
                  value={domainId}
                  onChange={e => setDomainId(e.target.value as DomainId)}
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                >
                  <option value="PROCUREMENT">PROCUREMENT</option>
                  <option value="SALES">SALES</option>
                  <option value="INVENTORY">INVENTORY</option>
                  <option value="FINANCE">FINANCE</option>
                  <option value="PRODUCTION">PRODUCTION</option>
                  <option value="GOVERNANCE">GOVERNANCE</option>
                </select>
              </InputRow>

              <InputRow label="Event Type">
                <input
                  value={eventType}
                  onChange={e => setEventType(e.target.value)}
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                />
              </InputRow>

              <InputRow label="Rule Code">
                <input
                  value={ruleCode}
                  onChange={e => setRuleCode(e.target.value)}
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                />
              </InputRow>

              <InputRow label="Source Id">
                <input
                  value={sourceId}
                  onChange={e => setSourceId(e.target.value)}
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                />
              </InputRow>

              <InputRow label="Amount (Y)">
                <input
                  value={amountRaw}
                  onChange={e => setAmountRaw(e.target.value)}
                  inputMode="decimal"
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                />
              </InputRow>

              <InputRow label="Confidence">
                <input
                  value={confidenceRaw}
                  onChange={e => setConfidenceRaw(e.target.value)}
                  inputMode="decimal"
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                />
              </InputRow>

              <InputRow label="Rolling window">
                <input
                  value={windowSizeRaw}
                  onChange={e => setWindowSizeRaw(e.target.value)}
                  inputMode="numeric"
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                />
              </InputRow>
            </div>
          </Card>
        </div>

        <div className="col-span-12 xl:col-span-7 space-y-6">
          <Card className="p-8 rounded-[2.5rem]">
            <div className="flex items-center justify-between mb-6">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.RESULTS}</div>
              {result ? <Badge status={result.gate.passed ? UI_TEXT.PASSED : UI_TEXT.REJECTED} size="sm" /> : <Badge status="IDLE" size="sm" />}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <ValuePill label="Rolling mean" value={formatMoney(result?.historicalAverage)} />
              <ValuePill label="Surprise" value={formatPct(result?.gate?.metadata?.surpriseValue)} tone={result?.gate?.metadata?.surpriseValue > 0.6 ? 'bad' : 'neutral'} />
              <ValuePill label="Gate score" value={formatPct(result?.gate?.gateScore)} tone={statusTone as any} />
              <ValuePill label="Adjusted Y'" value={formatMoney(result?.gate?.adjustedAmount)} tone={statusTone as any} />
            </div>

            <div className="mt-6 grid grid-cols-12 gap-4">
              <div className="col-span-12 lg:col-span-7">
                <Card className="p-6 bg-slate-50 border-slate-100 rounded-3xl">
                  <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">Trace</div>
                  <div className="text-xs font-bold text-slate-700 leading-relaxed">
                    {result?.gate?.rejectionReason ? result.gate.rejectionReason : 'No rejection.'}
                  </div>
                  <div className="mt-4 text-[11px] font-mono text-slate-600 whitespace-pre-wrap break-words">
                    {result ? JSON.stringify(result.gate.metadata, null, 2) : '—'}
                  </div>
                </Card>
              </div>
              <div className="col-span-12 lg:col-span-5">
                <Card className="p-6 bg-slate-50 border-slate-100 rounded-3xl">
                  <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">Governance</div>
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-black text-slate-800">{ticketId ? UI_TEXT.TICKET_CREATED : UI_TEXT.NO_TICKET}</div>
                    <Badge status={ticketId ? 'OPEN' : 'NONE'} size="sm" />
                  </div>
                  <div className="mt-4 text-[11px] font-mono text-slate-700 break-words">{ticketId || '—'}</div>
                </Card>
              </div>
            </div>
          </Card>

          <Card className="p-8 rounded-[2.5rem]">
            <div className="flex items-center justify-between mb-6">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.SANITY}</div>
              {sanity ? <Badge status={sanity.every(s => s.passed) ? 'PASSED' : 'FAILED'} size="sm" /> : <Badge status="IDLE" size="sm" />}
            </div>
            {!sanity ? (
              <div className="text-sm font-bold text-slate-500">Run the suite to validate invariants.</div>
            ) : (
              <div className="max-h-[280px] overflow-auto custom-scrollbar space-y-2">
                {sanity.map(s => (
                  <div key={s.id} className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-100">
                    <div className="text-[11px] font-mono text-slate-700">{s.id}</div>
                    <div className="flex items-center gap-3">
                      <div className="text-[11px] font-mono text-slate-500 max-w-[520px] truncate">{s.message}</div>
                      <Badge status={s.passed ? 'PASS' : 'FAIL'} size="sm" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-8 rounded-[2.5rem]">
            <div className="flex items-center justify-between mb-6">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.AUDIT}</div>
              <Badge status={`COUNT_${recentGateDecisions.length}`} size="sm" />
            </div>
            <div className="space-y-2 max-h-[260px] overflow-auto custom-scrollbar">
              {recentGateDecisions.length === 0 ? (
                <div className="text-sm font-bold text-slate-500">No gating decisions yet.</div>
              ) : (
                recentGateDecisions.map((d: any) => (
                  <div key={d.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                    <div className="flex items-center justify-between">
                      <div className="text-[10px] font-black text-indigo-600 uppercase tracking-widest">{d.eventType}</div>
                      <Badge status={d.status} size="sm" />
                    </div>
                    <div className="mt-2 text-[11px] font-mono text-slate-700 break-words">
                      {JSON.stringify(
                        {
                          id: d.id,
                          subjectId: d.subjectId,
                          gateScore: d.decisionOutput?.gateScore,
                          surprise: d.decisionOutput?.surpriseValue,
                          ruleCode: d.decisionOutput?.ruleCode,
                          adjusted: d.decisionOutput?.adjustedAmount,
                        },
                        null,
                        0,
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export const gatingLabPlugin: PluginDefinition = {
  id: 'gating_lab',
  name: 'Gating Lab',
  version: '1.0.0',
  icon: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 3v18m6-18v18M4 7h16M4 17h16" />
    </svg>
  ),
  component: GatingLabView,
};





























