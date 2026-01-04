import React, { useMemo, useState } from 'react';
import { Badge, Button, Card, SearchInput } from '../../ui/components/SharedUI';

type SchemaSource = 'PRISMA' | 'FLYWAY';
type SchemaTopic = 'STATELOG' | 'FINANCE' | 'ORDER_INVENTORY';

type FieldDef = {
  name: string;
  type: string;
  required: boolean;
  note?: string;
};

type EntityDef = {
  id: string;
  title: string;
  quadRole: 'MASTER' | 'BUSINESS' | 'STATE' | 'EXTENSION' | 'N/A';
  sources: Partial<Record<SchemaSource, { entityName: string; path: string; fields: FieldDef[] }>>;
};

const UI_TEXT = {
  TITLE: 'Schema Lens',
  SUBTITLE: 'Compare the current data structures across schema sources and map them to the Quad-Model.',
  FILTER: 'Filter',
  FILTER_PLACEHOLDER: 'Filter tables/fields...',
  TOPIC: 'Topic',
  SHOW_ONLY_DIFF: 'Show only differences',
  COPY: 'Copy path',
  COPIED: 'Copied',
  QUAD: 'Quad-Model role',
  DRIFT: 'Schema drift',
} as const;

function safeCopy(text: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
    return Promise.resolve(false);
  } catch {
    return Promise.resolve(false);
  }
}

function normalizeFieldKey(f: FieldDef): string {
  return `${f.name}:${f.type}:${f.required ? '1' : '0'}`;
}

function fieldByName(fields: FieldDef[], name: string): FieldDef | undefined {
  return fields.find((f) => f.name === name);
}

function computeDiff(a: FieldDef[], b: FieldDef[]): { missingInA: FieldDef[]; missingInB: FieldDef[]; typeMismatches: Array<{ name: string; a: FieldDef; b: FieldDef }> } {
  const keysA = new Set(a.map(normalizeFieldKey));
  const keysB = new Set(b.map(normalizeFieldKey));

  const missingInA = b.filter((f) => !keysA.has(normalizeFieldKey(f)));
  const missingInB = a.filter((f) => !keysB.has(normalizeFieldKey(f)));

  const typeMismatches: Array<{ name: string; a: FieldDef; b: FieldDef }> = [];
  const names = new Set([...a.map((x) => x.name), ...b.map((x) => x.name)]);
  for (const name of names) {
    const fa = fieldByName(a, name);
    const fb = fieldByName(b, name);
    if (!fa || !fb) continue;
    if (fa.type !== fb.type || fa.required !== fb.required) typeMismatches.push({ name, a: fa, b: fb });
  }
  return { missingInA, missingInB, typeMismatches };
}

function badgeForQuad(role: EntityDef['quadRole']): 'info' | 'warning' | 'success' | 'error' {
  if (role === 'STATE') return 'success';
  if (role === 'MASTER') return 'info';
  if (role === 'BUSINESS') return 'warning';
  if (role === 'EXTENSION') return 'warning';
  return 'info';
}

export const SchemaLensPanel: React.FC = () => {
  const [topic, setTopic] = useState<SchemaTopic>('STATELOG');
  const [filter, setFilter] = useState('');
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [copiedAt, setCopiedAt] = useState<Record<string, number>>({});

  const entities = useMemo<EntityDef[]>(() => {
    const prismaPath = 'ERPDEMO/backend/prisma/schema.prisma';
    const flywayPath = 'ERPDEMO/backend-java/src/main/resources/db/migration/V2__create_state_logs.sql';

    const stateLog: EntityDef = {
      id: 'state_logs',
      title: 'StateLog (domain event journal)',
      quadRole: 'STATE',
      sources: {
        PRISMA: {
          entityName: 'model StateLog',
          path: prismaPath,
          fields: [
            { name: 'id', type: 'String', required: true },
            { name: 'eventType', type: 'String', required: true },
            { name: 'domainId', type: 'String', required: true },
            { name: 'traceToken', type: 'String', required: true },
            { name: 'subjectId', type: 'String', required: true },
            { name: 'causalParent', type: 'String?', required: false },
            { name: 'triggerEventId', type: 'String?', required: false },
            { name: 'gateTraceId', type: 'String?', required: false },
            { name: 'idempotencyKey', type: 'String?', required: false, note: 'Not present in Prisma today (drift)' },
            { name: 'decisionOutput', type: 'Json', required: true },
            { name: 'confidence', type: 'Decimal(5,4)', required: true },
            { name: 'occurredOn', type: 'DateTime', required: true },
            { name: 'status', type: 'String', required: true, note: 'Default=PENDING; contract is enum in frontend/types.ts' },
            { name: 'policyVersion', type: 'String?', required: false },
          ],
        },
        FLYWAY: {
          entityName: 'table state_logs',
          path: flywayPath,
          fields: [
            { name: 'id', type: 'text', required: true },
            { name: 'eventType', type: 'text', required: true, note: 'column=event_type' },
            { name: 'domainId', type: 'text', required: true, note: 'column=domain_id' },
            { name: 'traceToken', type: 'text', required: true, note: 'column=trace_token' },
            { name: 'subjectId', type: 'text', required: true, note: 'column=subject_id' },
            { name: 'causalParent', type: 'text', required: false, note: 'column=causal_parent' },
            { name: 'triggerEventId', type: 'text', required: false, note: 'column=trigger_event_id' },
            { name: 'gateTraceId', type: 'text', required: false, note: 'column=gate_trace_id' },
            { name: 'idempotencyKey', type: 'text', required: false, note: 'column=idempotency_key; unique when provided' },
            { name: 'decisionOutput', type: 'jsonb', required: true, note: 'column=decision_output' },
            { name: 'confidence', type: 'numeric(5,4)', required: true },
            { name: 'occurredOn', type: 'timestamptz', required: true, note: 'column=occurred_on' },
            { name: 'status', type: 'text', required: true },
            { name: 'policyVersion', type: 'text', required: false, note: 'column=policy_version' },
          ],
        },
      },
    };

    const financeAggregate: EntityDef = {
      id: 'finance_aggregate',
      title: 'Finance Aggregate (ledger, rules, snapshots)',
      quadRole: 'MASTER',
      sources: {
        PRISMA: {
          entityName: 'model FinanceAggregate',
          path: prismaPath,
          fields: [
            { name: 'id', type: 'String', required: true },
            { name: 'fiscalPeriodId', type: 'String', required: true },
            { name: 'budgetTotalCap', type: 'Decimal(15,2)', required: true },
            { name: 'createdAt', type: 'DateTime', required: true },
            { name: 'updatedAt', type: 'DateTime', required: true },
          ],
        },
      },
    };

    const orderAndInventory: EntityDef[] = [
      {
        id: 'orders',
        title: 'Orders',
        quadRole: 'MASTER',
        sources: {
          PRISMA: {
            entityName: 'model Order',
            path: prismaPath,
            fields: [
              { name: 'id', type: 'String', required: true },
              { name: 'orderNumber', type: 'String', required: true },
              { name: 'status', type: 'String', required: true },
              { name: 'totalAmount', type: 'Decimal(10,2)', required: true },
              { name: 'customerId', type: 'String?', required: false },
              { name: 'createdAt', type: 'DateTime', required: true },
              { name: 'updatedAt', type: 'DateTime', required: true },
            ],
          },
        },
      },
      {
        id: 'inventory_items',
        title: 'Inventory items',
        quadRole: 'MASTER',
        sources: {
          PRISMA: {
            entityName: 'model InventoryItem',
            path: prismaPath,
            fields: [
              { name: 'id', type: 'String', required: true },
              { name: 'sku', type: 'String', required: true },
              { name: 'name', type: 'String', required: true },
              { name: 'description', type: 'String?', required: false },
              { name: 'quantity', type: 'Int', required: true },
              { name: 'unitPrice', type: 'Decimal(10,2)', required: true },
              { name: 'category', type: 'String?', required: false },
              { name: 'warehouseId', type: 'String?', required: false },
              { name: 'createdAt', type: 'DateTime', required: true },
              { name: 'updatedAt', type: 'DateTime', required: true },
            ],
          },
        },
      },
    ];

    if (topic === 'STATELOG') return [stateLog];
    if (topic === 'FINANCE') return [financeAggregate];
    return orderAndInventory;
  }, [topic]);

  const filtered = useMemo(() => {
    const q = String(filter || '').trim().toLowerCase();
    if (!q) return entities;
    return entities.filter((e) => {
      const blobs = [
        e.id,
        e.title,
        e.quadRole,
        ...Object.values(e.sources)
          .filter(Boolean)
          .flatMap((s) => [s?.entityName || '', s?.path || '', ...(s?.fields || []).map((f) => `${f.name} ${f.type} ${f.note || ''}`)]),
      ].join(' ');
      return blobs.toLowerCase().includes(q);
    });
  }, [entities, filter]);

  const renderEntity = (e: EntityDef) => {
    const prisma = e.sources.PRISMA;
    const flyway = e.sources.FLYWAY;
    const hasBoth = Boolean(prisma && flyway);
    const diff = hasBoth ? computeDiff(prisma!.fields, flyway!.fields) : null;
    const hasDiff = Boolean(diff && (diff.missingInA.length > 0 || diff.missingInB.length > 0 || diff.typeMismatches.length > 0));
    if (onlyDiff && !hasDiff) return null;

    return (
      <div key={e.id} className="rounded-[2rem] border border-slate-100 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Badge status={badgeForQuad(e.quadRole) === 'success' ? 'OK' : badgeForQuad(e.quadRole) === 'warning' ? 'PARTIAL' : 'PLANNING'} size="sm" />
              <div className="text-[12px] font-black text-slate-900">{e.title}</div>
            </div>
            <div className="mt-1 text-[10px] font-mono text-slate-400">
              {UI_TEXT.QUAD}: {e.quadRole}
            </div>
          </div>
          {hasBoth && (
            <Badge status={hasDiff ? 'MISSING' : 'OK'} size="sm" />
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          {(['PRISMA', 'FLYWAY'] as SchemaSource[]).map((src) => {
            const s = e.sources[src];
            if (!s) return null;
            const copyLabel = copiedAt[`${e.id}:${src}`] && Date.now() - copiedAt[`${e.id}:${src}`] < 1200 ? UI_TEXT.COPIED : UI_TEXT.COPY;
            return (
              <div key={`${e.id}:${src}`} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[10px] font-black text-slate-700">{src}: {s.entityName}</div>
                  <Button
                    variant="outline"
                    className="h-8 px-3 rounded-xl text-[10px] font-black uppercase tracking-widest bg-white"
                    onClick={async () => {
                      const ok = await safeCopy(s.path);
                      if (ok) setCopiedAt((p) => ({ ...p, [`${e.id}:${src}`]: Date.now() }));
                    }}
                  >
                    {copyLabel}
                  </Button>
                </div>
                <div className="mt-2 text-[10px] font-mono text-slate-600 break-words">{s.path}</div>
                <div className="mt-3 grid grid-cols-1 gap-2">
                  {s.fields.map((f) => (
                    <div key={`${src}:${f.name}`} className="rounded-2xl border border-slate-100 bg-white p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[10px] font-black text-slate-900">{f.name}</div>
                        <div className="text-[10px] font-mono text-slate-500">{f.type}</div>
                      </div>
                      {f.note && <div className="mt-1 text-[11px] font-bold text-slate-500">{f.note}</div>}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {hasBoth && diff && (
          <div className="mt-4 rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.DRIFT}</div>
            {hasDiff ? (
              <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-2xl border border-slate-100 bg-white p-4">
                  <div className="text-[10px] font-black text-slate-900">Missing in PRISMA</div>
                  <div className="mt-2 space-y-1">
                    {diff.missingInA.slice(0, 8).map((f) => (
                      <div key={`a:${f.name}`} className="text-[10px] font-mono text-slate-600 break-words">
                        {f.name} ({f.type})
                      </div>
                    ))}
                    {diff.missingInA.length === 0 && <div className="text-[10px] font-bold text-slate-500">None</div>}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-white p-4">
                  <div className="text-[10px] font-black text-slate-900">Missing in FLYWAY</div>
                  <div className="mt-2 space-y-1">
                    {diff.missingInB.slice(0, 8).map((f) => (
                      <div key={`b:${f.name}`} className="text-[10px] font-mono text-slate-600 break-words">
                        {f.name} ({f.type})
                      </div>
                    ))}
                    {diff.missingInB.length === 0 && <div className="text-[10px] font-bold text-slate-500">None</div>}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-white p-4">
                  <div className="text-[10px] font-black text-slate-900">Type/required mismatches</div>
                  <div className="mt-2 space-y-2">
                    {diff.typeMismatches.slice(0, 6).map((m) => (
                      <div key={`m:${m.name}`} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                        <div className="text-[10px] font-black text-slate-900">{m.name}</div>
                        <div className="mt-1 text-[10px] font-mono text-slate-600">PRISMA: {m.a.type}</div>
                        <div className="text-[10px] font-mono text-slate-600">FLYWAY: {m.b.type}</div>
                      </div>
                    ))}
                    {diff.typeMismatches.length === 0 && <div className="text-[10px] font-bold text-slate-500">None</div>}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-2 text-[11px] font-bold text-slate-500">No drift detected between sources.</div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <Card className="p-6 rounded-[2rem] bg-white border border-slate-100 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-black text-slate-900 uppercase tracking-widest">{UI_TEXT.TITLE}</div>
          <div className="mt-1 text-[11px] font-bold text-slate-500">{UI_TEXT.SUBTITLE}</div>
        </div>
        <Badge status="PLANNING" size="sm" />
      </div>

      <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-4">
        <div className="md:col-span-4">
          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.TOPIC}</div>
          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value as SchemaTopic)}
            className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
          >
            <option value="STATELOG">StateLog</option>
            <option value="FINANCE">Finance</option>
            <option value="ORDER_INVENTORY">Order + Inventory</option>
          </select>
        </div>
        <div className="md:col-span-6">
          <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">{UI_TEXT.FILTER}</div>
          <SearchInput value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={UI_TEXT.FILTER_PLACEHOLDER} />
        </div>
        <div className="md:col-span-2 flex items-end">
          <button
            type="button"
            onClick={() => setOnlyDiff((p) => !p)}
            className={`w-full h-10 rounded-xl text-[10px] font-black uppercase tracking-widest border ${
              onlyDiff ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            {UI_TEXT.SHOW_ONLY_DIFF}
          </button>
        </div>
      </div>

      <div className="mt-6 space-y-4">
        {filtered.map((e) => renderEntity(e)).filter(Boolean)}
      </div>
    </Card>
  );
};


