export type ProductionMoRow = {
  moId: string;
  orderId?: string | null;
  skuId: string;
  status: string;
  plannedQty: number;
  completedQty?: number | null;
  traceToken: string;
  createdAt?: string | null;
  dueDateIso?: string | null;
};

export type ProductionLineRow = {
  id: string;
  name: string;
  type: string;
};

export type ProductionMachineRow = {
  id: string;
  name: string;
  lineId: string | null;
  state: string;
  dailyCapacity: number;
};

export type ProductionWorkCenterRow = {
  id: string;
  name: string;
  type: string;
  lineId: string | null;
  machineIds: string[];
  status: string;
  scadaTag?: string | null;
  dailyCapacity?: number | null;
};

type ProductionMoUpsertPayload = {
  moId: string;
  orderId?: string | null;
  skuId: string;
  status: string;
  plannedQty: number;
  dueDateIso?: string | null;
  traceToken?: string | null;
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

function buildUrl(path: string): string {
  const base = getApiBaseUrl();
  if (!path.startsWith('/')) path = `/${path}`;
  return base ? `${base}${path}` : path;
}

export function isProductionBackendEnabled(): boolean {
  return Boolean(getApiBaseUrl());
}

export async function listProductionMos(params: {
  traceToken?: string;
  orderId?: string;
  limit?: number;
} = {}): Promise<ProductionMoRow[]> {
  const qs = new URLSearchParams();
  const traceToken = String(params.traceToken || '').trim();
  const orderId = String(params.orderId || '').trim();
  if (traceToken) qs.set('traceToken', traceToken);
  if (orderId) qs.set('orderId', orderId);
  const limit = Number(params.limit);
  if (Number.isFinite(limit) && limit > 0) qs.set('limit', String(Math.floor(limit)));

  const url = buildUrl(`/api/production/mos${qs.toString() ? `?${qs.toString()}` : ''}`);
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || res.statusText);
  }
  const json = (await res.json()) as any;
  if (!Array.isArray(json)) return [];
  return json
    .map((row: any) => ({
      moId: String(row?.moId || row?.mo_id || ''),
      orderId: row?.orderId == null ? null : String(row.orderId),
      skuId: String(row?.skuId || row?.sku_id || ''),
      status: String(row?.status || ''),
      plannedQty: Number(row?.plannedQty ?? row?.planned_qty ?? 0),
      completedQty: row?.completedQty == null ? null : Number(row.completedQty),
      traceToken: String(row?.traceToken || row?.trace_token || ''),
      createdAt: row?.createdAt == null ? null : String(row.createdAt),
      dueDateIso: row?.dueDateIso == null ? null : String(row.dueDateIso),
    }))
    .filter((row: ProductionMoRow) => row.moId);
}

export async function getProductionMo(moId: string): Promise<ProductionMoRow | null> {
  const id = String(moId || '').trim();
  if (!id) return null;
  const res = await fetch(buildUrl(`/api/production/mos/${encodeURIComponent(id)}`), { credentials: 'include' });
  if (!res.ok) {
    return null;
  }
  const row = (await res.json()) as any;
  if (!row) return null;
  const parsed: ProductionMoRow = {
    moId: String(row?.moId || row?.mo_id || ''),
    orderId: row?.orderId == null ? null : String(row.orderId),
    skuId: String(row?.skuId || row?.sku_id || ''),
    status: String(row?.status || ''),
    plannedQty: Number(row?.plannedQty ?? row?.planned_qty ?? 0),
    completedQty: row?.completedQty == null ? null : Number(row.completedQty),
    traceToken: String(row?.traceToken || row?.trace_token || ''),
    createdAt: row?.createdAt == null ? null : String(row.createdAt),
    dueDateIso: row?.dueDateIso == null ? null : String(row.dueDateIso),
  };
  return parsed.moId ? parsed : null;
}

export async function listProductionLines(): Promise<ProductionLineRow[]> {
  const res = await fetch(buildUrl('/api/production/lines'), { credentials: 'include' });
  const json = (await res.json()) as any;
  if (!Array.isArray(json)) return [];
  return json
    .map((row: any) => ({
      id: String(row?.id || ''),
      name: String(row?.name || ''),
      type: String(row?.type || ''),
    }))
    .filter((row: ProductionLineRow) => row.id);
}

export async function listProductionMachines(): Promise<ProductionMachineRow[]> {
  const res = await fetch(buildUrl('/api/production/machines'), { credentials: 'include' });
  const json = (await res.json()) as any;
  if (!Array.isArray(json)) return [];
  return json
    .map((row: any) => ({
      id: String(row?.id || ''),
      name: String(row?.name || ''),
      lineId: row?.lineId == null ? null : String(row.lineId),
      state: String(row?.state || 'IDLE'),
      dailyCapacity: Number(row?.dailyCapacity || 0),
    }))
    .filter((row: ProductionMachineRow) => row.id);
}

export async function listProductionWorkCenters(): Promise<ProductionWorkCenterRow[]> {
  const res = await fetch(buildUrl('/api/production/work-centers'), { credentials: 'include' });
  const json = (await res.json()) as any;
  if (!Array.isArray(json)) return [];
  return json
    .map((row: any) => ({
      id: String(row?.id || ''),
      name: String(row?.name || ''),
      type: String(row?.type || ''),
      lineId: row?.lineId == null ? null : String(row.lineId),
      machineIds: Array.isArray(row?.machineIds) ? row.machineIds.map((m: any) => String(m)) : [],
      status: String(row?.status || 'ACTIVE'),
      scadaTag: row?.scadaTag == null ? null : String(row.scadaTag),
      dailyCapacity: row?.dailyCapacity == null ? null : Number(row.dailyCapacity),
    }))
    .filter((row: ProductionWorkCenterRow) => row.id);
}

export async function upsertProductionWorkCenter(payload: ProductionWorkCenterRow): Promise<void> {
  const res = await fetch(buildUrl('/api/production/work-centers'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || res.statusText);
  }
}

export async function deleteProductionWorkCenter(id: string): Promise<void> {
  const res = await fetch(buildUrl(`/api/production/work-centers/${encodeURIComponent(id)}`), {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || res.statusText);
  }
}

export async function upsertProductionMo(payload: ProductionMoUpsertPayload): Promise<{ ok: boolean; moId: string }> {
  const res = await fetch(buildUrl('/api/production/mos'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || res.statusText);
  }
  const json = (await res.json()) as any;
  return { ok: Boolean(json?.ok), moId: String(json?.moId || payload.moId) };
}

export type { ProductionMoUpsertPayload };
