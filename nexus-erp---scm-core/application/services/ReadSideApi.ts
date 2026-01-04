export type ReadSideStep = {
  present: boolean;
  eventId: string | null;
  occurredOn: string | null;
  eventType: string | null;
};

export type P2PReadSideSummary = {
  poId: string;
  traceToken: string;
  supplierId?: string;
  currency?: string;
  found?: boolean;
  eventCount?: number;
  steps: Record<string, ReadSideStep>;
  issues: string[];
  amounts?: Record<string, number>;
  quantities?: Record<string, number>;
  mismatchDetails?: P2PMismatchDetail[];
};

export type P2PReadSideDetail = {
  poId: string;
  traceToken: string;
  supplierId?: string;
  supplierName?: string;
  currency?: string;
  status?: string;
  totalAmount?: number;
  orderedQty?: number;
  expectedDeliveryDateIso?: string;
  items: P2PDetailLineItem[];
};

export type P2PDetailLineItem = {
  lineId?: string;
  skuId?: string;
  skuName?: string;
  orderedQty?: number;
  unitPrice?: number;
  amount?: number;
};

export type P2PMismatchDetail = {
  label: string;
  deltaAmount: number;
  deltaQty: number;
};

export type P2PGateResponse = {
  poId: string;
  traceToken: string;
  ok: boolean;
  reasons: string[];
  issues: string[];
  missingSteps: string[];
  steps: Record<string, ReadSideStep>;
};

export type P2PReadSideSearchItem = {
  poId: string;
  traceToken: string;
  lastOccurredOn: string | null;
  amountCny: number | null;
};

export type WipReadSideSummary = {
  moId: string;
  traceToken: string;
  stage: string;
  steps: Record<string, ReadSideStep>;
  issues: string[];
};

export type WipReadSideSearchItem = {
  moId: string;
  traceToken: string;
  lastOccurredOn: string | null;
  amountCny: number | null;
};

export type LedgerReadSideEntry = {
  id: string;
  entryDate: string;
  traceToken: string;
  triggerEventId: string;
  ruleVersionId: string;
  contextSnapshotId?: string | null;
  account: string;
  direction: string;
  amount: number;
  description?: string | null;
  status: string;
};

function getApiBaseUrl(): string {
  const raw = (import.meta as any)?.env?.VITE_BACKEND_URL;
  const base = String(raw || '').trim();
  if (base) return base.replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    const host = String(window.location.hostname || '').trim();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return 'http://localhost:4000';
    }
  }
  return '';
}

export function isReadSideBackendEnabled(): boolean {
  return Boolean(getApiBaseUrl());
}

function buildUrl(path: string): string {
  const base = getApiBaseUrl();
  if (!path.startsWith('/')) path = `/${path}`;
  return base ? `${base}${path}` : path;
}

function isObj(v: unknown): v is Record<string, any> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function parseStep(v: unknown): ReadSideStep {
  const o = isObj(v) ? v : {};
  return {
    present: Boolean(o.present),
    eventId: o.eventId == null ? null : String(o.eventId),
    occurredOn: o.occurredOn == null ? null : String(o.occurredOn),
    eventType: o.eventType == null ? null : String(o.eventType),
  };
}

function parseP2PSummary(json: unknown): P2PReadSideSummary {
  const o = isObj(json) ? json : {};
  const stepsRaw = isObj(o.steps) ? o.steps : {};
  const steps: Record<string, ReadSideStep> = {};
  for (const [k, v] of Object.entries(stepsRaw)) steps[String(k)] = parseStep(v);

  const mismatchRaw = Array.isArray((o as any).mismatchDetails) ? (o as any).mismatchDetails : [];
  const mismatchDetails = mismatchRaw
    .map((m: any) => ({
      label: String(m?.label || ''),
      deltaAmount: Number(m?.deltaAmount || 0),
      deltaQty: Number(m?.deltaQty || 0),
    }))
    .filter((m: P2PMismatchDetail) => m.label);

  const amountsRaw = isObj((o as any).amounts) ? (o as any).amounts : null;
  const quantitiesRaw = isObj((o as any).quantities) ? (o as any).quantities : null;
  const amounts = amountsRaw
    ? Object.fromEntries(Object.entries(amountsRaw).map(([k, v]) => [String(k), Number(v)]))
    : undefined;
  const quantities = quantitiesRaw
    ? Object.fromEntries(Object.entries(quantitiesRaw).map(([k, v]) => [String(k), Number(v)]))
    : undefined;

  return {
    poId: String(o.poId || ''),
    traceToken: String(o.traceToken || ''),
    supplierId: (o as any).supplierId == null ? undefined : String((o as any).supplierId),
    currency: (o as any).currency == null ? undefined : String((o as any).currency),
    found: typeof (o as any).found === 'boolean' ? Boolean((o as any).found) : undefined,
    eventCount: (o as any).eventCount == null ? undefined : Number((o as any).eventCount),
    steps,
    issues: Array.isArray(o.issues) ? o.issues.map((x: any) => String(x)) : [],
    amounts,
    quantities,
    mismatchDetails: mismatchDetails.length ? mismatchDetails : undefined,
  };
}

function parseP2PGate(json: unknown): P2PGateResponse {
  const o = isObj(json) ? json : {};
  const stepsRaw = isObj((o as any).steps) ? (o as any).steps : {};
  const steps: Record<string, ReadSideStep> = {};
  for (const [k, v] of Object.entries(stepsRaw)) steps[String(k)] = parseStep(v);
  return {
    poId: String((o as any).poId || ''),
    traceToken: String((o as any).traceToken || ''),
    ok: Boolean((o as any).ok),
    reasons: Array.isArray((o as any).reasons) ? (o as any).reasons.map((x: any) => String(x)) : [],
    issues: Array.isArray((o as any).issues) ? (o as any).issues.map((x: any) => String(x)) : [],
    missingSteps: Array.isArray((o as any).missingSteps) ? (o as any).missingSteps.map((x: any) => String(x)) : [],
    steps,
  };
}

function parseP2PDetail(json: unknown): P2PReadSideDetail {
  const o = isObj(json) ? json : {};
  const itemsRaw = Array.isArray((o as any).items) ? (o as any).items : [];
  const items = itemsRaw.map((item: any) => ({
    lineId: item?.lineId == null ? undefined : String(item.lineId),
    skuId: item?.skuId == null ? undefined : String(item.skuId),
    skuName: item?.skuName == null ? undefined : String(item.skuName),
    orderedQty: item?.orderedQty == null ? undefined : Number(item.orderedQty),
    unitPrice: item?.unitPrice == null ? undefined : Number(item.unitPrice),
    amount: item?.amount == null ? undefined : Number(item.amount),
  }));
  return {
    poId: String((o as any).poId || ''),
    traceToken: String((o as any).traceToken || ''),
    supplierId: (o as any).supplierId == null ? undefined : String((o as any).supplierId),
    supplierName: (o as any).supplierName == null ? undefined : String((o as any).supplierName),
    currency: (o as any).currency == null ? undefined : String((o as any).currency),
    status: (o as any).status == null ? undefined : String((o as any).status),
    totalAmount: (o as any).totalAmount == null ? undefined : Number((o as any).totalAmount),
    orderedQty: (o as any).orderedQty == null ? undefined : Number((o as any).orderedQty),
    expectedDeliveryDateIso: (o as any).expectedDeliveryDateIso == null ? undefined : String((o as any).expectedDeliveryDateIso),
    items,
  };
}

function parseWipSummary(json: unknown): WipReadSideSummary {
  const o = isObj(json) ? json : {};
  const stepsRaw = isObj(o.steps) ? o.steps : {};
  const steps: Record<string, ReadSideStep> = {};
  for (const [k, v] of Object.entries(stepsRaw)) steps[String(k)] = parseStep(v);

  return {
    moId: String(o.moId || ''),
    traceToken: String(o.traceToken || ''),
    stage: String(o.stage || ''),
    steps,
    issues: Array.isArray(o.issues) ? o.issues.map((x: any) => String(x)) : [],
  };
}

function parseLedgerEntry(json: unknown): LedgerReadSideEntry {
  const o = isObj(json) ? json : {};
  const rawDirection = String(o.direction || '');
  const direction = rawDirection === 'DEBIT' ? 'DR' : rawDirection === 'CREDIT' ? 'CR' : rawDirection;
  return {
    id: String(o.id || ''),
    entryDate: String(o.entryDate || ''),
    traceToken: String(o.traceToken || ''),
    triggerEventId: String(o.triggerEventId || ''),
    ruleVersionId: String(o.ruleVersionId || ''),
    contextSnapshotId: (o as any).contextSnapshotId == null ? undefined : String((o as any).contextSnapshotId),
    account: String(o.account || ''),
    direction,
    amount: Number(o.amount || 0),
    description: (o as any).description == null ? undefined : String((o as any).description),
    status: String(o.status || ''),
  };
}

export async function getP2PReadSideSummary(poId: string): Promise<P2PReadSideSummary> {
  const pid = String(poId || '').trim();
  if (!pid) throw new Error('poId is required');

  const res = await fetch(buildUrl(`/api/read/p2p/summary?poId=${encodeURIComponent(pid)}`), { credentials: 'include' });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`P2P read-side GET failed (${res.status}): ${text || res.statusText}`);
  }
  const json = (await res.json()) as unknown;
  const parsed = parseP2PSummary(json);
  if (!parsed.poId) throw new Error('P2P read-side response missing poId');
  return parsed;
}

export async function getP2PReadSideGate(poId: string): Promise<P2PGateResponse> {
  const pid = String(poId || '').trim();
  if (!pid) throw new Error('poId is required');
  const res = await fetch(buildUrl(`/api/read/p2p/gate?poId=${encodeURIComponent(pid)}`), { credentials: 'include' });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`P2P read-side gate failed (${res.status}): ${text || res.statusText}`);
  }
  const json = (await res.json()) as unknown;
  const parsed = parseP2PGate(json);
  if (!parsed.poId) throw new Error('P2P gate response missing poId');
  return parsed;
}

export async function getP2PReadSideDetail(poId: string): Promise<P2PReadSideDetail> {
  const pid = String(poId || '').trim();
  if (!pid) throw new Error('poId is required');
  const res = await fetch(buildUrl(`/api/read/p2p/detail?poId=${encodeURIComponent(pid)}`), { credentials: 'include' });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`P2P read-side detail failed (${res.status}): ${text || res.statusText}`);
  }
  const json = (await res.json()) as unknown;
  const parsed = parseP2PDetail(json);
  if (!parsed.poId) throw new Error('P2P detail response missing poId');
  return parsed;
}

export async function getLedgerEntryById(entryId: string): Promise<LedgerReadSideEntry | null> {
  const id = String(entryId || '').trim();
  if (!id) return null;
  const res = await fetch(buildUrl(`/api/read/ledger/entry?id=${encodeURIComponent(id)}`), { credentials: 'include' });
  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Ledger entry failed (${res.status}): ${text || res.statusText}`);
  }
  const json = (await res.json()) as unknown;
  const parsed = parseLedgerEntry(json);
  return parsed.id ? parsed : null;
}

export async function searchP2PReadSide(query: string, limit = 12): Promise<P2PReadSideSearchItem[]> {
  const q = String(query || '').trim();
  if (!q) return [];
  const safeLimit = Math.max(1, Math.min(30, Math.floor(Number(limit) || 12)));

  const res = await fetch(buildUrl(`/api/read/p2p/search?query=${encodeURIComponent(q)}&limit=${safeLimit}`), { credentials: 'include' });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`P2P read-side search failed (${res.status}): ${text || res.statusText}`);
  }
  const json = (await res.json()) as unknown;
  if (!Array.isArray(json)) return [];
  return json
    .map((x: any) => ({
      poId: String(x?.poId || ''),
      traceToken: String(x?.traceToken || ''),
      lastOccurredOn: x?.lastOccurredOn == null ? null : String(x.lastOccurredOn),
      amountCny: x?.amountCny == null ? null : Number(x.amountCny),
    }))
    .filter((x) => x.poId && x.traceToken);
}

export async function listP2PReadSideRecent(limit = 12): Promise<P2PReadSideSummary[]> {
  const safeLimit = Math.max(1, Math.min(30, Math.floor(Number(limit) || 12)));
  const res = await fetch(buildUrl(`/api/read/p2p/recent?limit=${safeLimit}`), { credentials: 'include' });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`P2P read-side recent failed (${res.status}): ${text || res.statusText}`);
  }
  const json = (await res.json()) as unknown;
  if (!Array.isArray(json)) return [];
  return json.map((x: any) => parseP2PSummary(x)).filter((x) => x.poId);
}

export async function listLedgerEntriesByTrace(traceToken: string, limit = 200): Promise<LedgerReadSideEntry[]> {
  const token = String(traceToken || '').trim();
  if (!token) return [];
  const safeLimit = Math.max(1, Math.min(500, Math.floor(Number(limit) || 200)));
  const res = await fetch(
    buildUrl(`/api/read/ledger/entries?traceToken=${encodeURIComponent(token)}&limit=${safeLimit}`),
    { credentials: 'include' },
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Ledger read-side failed (${res.status}): ${text || res.statusText}`);
  }
  const json = (await res.json()) as unknown;
  if (!Array.isArray(json)) return [];
  return json
    .map((x: any) => ({
      id: String(x?.id || ''),
      entryDate: String(x?.entryDate || x?.entry_date || ''),
      traceToken: String(x?.traceToken || ''),
      triggerEventId: String(x?.triggerEventId || ''),
      ruleVersionId: String(x?.ruleVersionId || ''),
      contextSnapshotId: x?.contextSnapshotId == null ? null : String(x.contextSnapshotId),
      account: String(x?.account || ''),
      direction: String(x?.direction || ''),
      amount: Number(x?.amount || 0),
      description: x?.description == null ? null : String(x.description),
      status: String(x?.status || ''),
    }))
    .filter((x: LedgerReadSideEntry) => x.id && x.traceToken);
}

export async function getWipReadSideSummary(moId: string): Promise<WipReadSideSummary> {
  const mid = String(moId || '').trim();
  if (!mid) throw new Error('moId is required');

  const res = await fetch(buildUrl(`/api/read/wip/summary?moId=${encodeURIComponent(mid)}`), { credentials: 'include' });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`WIP read-side GET failed (${res.status}): ${text || res.statusText}`);
  }
  const json = (await res.json()) as unknown;
  const parsed = parseWipSummary(json);
  if (!parsed.moId) throw new Error('WIP read-side response missing moId');
  return parsed;
}

export async function searchWipReadSide(query: string, limit = 12): Promise<WipReadSideSearchItem[]> {
  const q = String(query || '').trim();
  if (!q) return [];
  const safeLimit = Math.max(1, Math.min(30, Math.floor(Number(limit) || 12)));

  const res = await fetch(buildUrl(`/api/read/wip/search?query=${encodeURIComponent(q)}&limit=${safeLimit}`), { credentials: 'include' });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`WIP read-side search failed (${res.status}): ${text || res.statusText}`);
  }
  const json = (await res.json()) as unknown;
  if (!Array.isArray(json)) return [];
  return json
    .map((x: any) => ({
      moId: String(x?.moId || ''),
      traceToken: String(x?.traceToken || ''),
      lastOccurredOn: x?.lastOccurredOn == null ? null : String(x.lastOccurredOn),
      amountCny: x?.amountCny == null ? null : Number(x.amountCny),
    }))
    .filter((x) => x.moId && x.traceToken);
}
