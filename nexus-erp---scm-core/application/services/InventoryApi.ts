import { StockLot, WarehouseLocation } from '../../domains/wms/domain';

export type InventorySummaryRow = {
  skuId: string;
  name: string;
  category: string;
  subCategory?: string | null;
  uom: string;
  minStockLevel?: number | null;
  totalOnHand: number;
  totalValue: number;
  movingAverageCost: number;
  standardCost: number;
  updatedAt: string;
};

export type InventoryCogsResponse = {
  orderId: string;
  traceToken?: string;
  totalQty: number;
  totalCogs: number;
  bySku: Record<string, number>;
  lines: Array<{
    skuId: string;
    qty: number;
    amount: number;
  }>;
};

export type InventoryMovementRow = {
  id: string;
  skuId: string;
  lotId?: string | null;
  locationId?: string | null;
  qtyChange: number;
  unitCost: number;
  referenceId?: string | null;
  reason?: string | null;
  traceToken?: string | null;
  eventType?: string | null;
  occurredOn: string;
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

export function isInventoryBackendEnabled(): boolean {
  return Boolean(getApiBaseUrl());
}

function buildUrl(path: string): string {
  const base = getApiBaseUrl();
  if (!path.startsWith('/')) path = `/${path}`;
  return base ? `${base}${path}` : path;
}

async function parseJson<T>(res: Response, label: string): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`${label} failed (${res.status}): ${text || res.statusText}`);
  }
  return (await res.json()) as T;
}

export async function listInventoryLocations(): Promise<WarehouseLocation[]> {
  const res = await fetch(buildUrl('/api/inventory/locations'), { credentials: 'include' });
  const rows = await parseJson<any[]>(res, 'List locations');
  return rows.map((r) => new WarehouseLocation(
    String(r.id),
    String(r.name || ''),
    String(r.zone || 'AVAILABLE') as any,
    Boolean(r.isFrozen),
    new Date(String(r.updatedAt || new Date().toISOString())),
  ));
}

export async function upsertInventoryLocation(params: { id: string; name: string; zone: string; isFrozen: boolean }): Promise<void> {
  const res = await fetch(buildUrl('/api/inventory/locations'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(params),
  });
  await parseJson(res, 'Upsert location');
}

export async function setInventoryLocationFrozen(params: { locationId: string; isFrozen: boolean }): Promise<void> {
  const res = await fetch(buildUrl('/api/inventory/locations/freeze'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(params),
  });
  await parseJson(res, 'Freeze location');
}

export async function listInventoryLots(params?: { skuId?: string; locationId?: string; limit?: number }): Promise<StockLot[]> {
  const search = new URLSearchParams();
  if (params?.skuId) search.set('skuId', params.skuId);
  if (params?.locationId) search.set('locationId', params.locationId);
  if (params?.limit) search.set('limit', String(params.limit));
  const res = await fetch(buildUrl(`/api/inventory/lots${search.toString() ? `?${search}` : ''}`), { credentials: 'include' });
  const rows = await parseJson<any[]>(res, 'List lots');
  return rows.map((r) => new StockLot(
    String(r.id),
    String(r.skuId),
    String(r.locationId),
    Number(r.qtyOnHand || 0),
    Number(r.unitCostSnapshot || 0),
    new Date(String(r.receivedAt || new Date().toISOString())),
    String(r.referenceId || ''),
    String(r.expiryIso || ''),
    String(r.status || 'AVAILABLE') as any,
  ));
}

export async function receiveInventoryLot(params: {
  skuId: string;
  qty: number;
  unitCost: number;
  referenceId: string;
  locationId: string;
  lotId: string;
  expiryIso?: string;
  traceToken?: string;
  currency?: string;
}): Promise<{ lotId: string; locationId: string }> {
  const res = await fetch(buildUrl('/api/inventory/receive'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(params),
  });
  return await parseJson(res, 'Receive inventory');
}

export async function shipInventoryLot(params: {
  orderId: string;
  skuId: string;
  lotId: string;
  qty: number;
  traceToken?: string;
  currency?: string;
}): Promise<{ lotId: string }> {
  const res = await fetch(buildUrl('/api/inventory/ship'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(params),
  });
  return await parseJson(res, 'Ship inventory');
}

export async function issueInventoryLot(params: {
  moId: string;
  skuId: string;
  lotId: string;
  qty: number;
  traceToken?: string;
  currency?: string;
}): Promise<{ lotId: string }> {
  const res = await fetch(buildUrl('/api/inventory/issue'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(params),
  });
  return await parseJson(res, 'Issue inventory');
}

export async function adjustInventoryStock(params: {
  skuId: string;
  qtyDelta: number;
  remark: string;
  traceToken?: string;
  currency?: string;
}): Promise<void> {
  const res = await fetch(buildUrl('/api/inventory/adjust'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(params),
  });
  await parseJson(res, 'Adjust inventory');
}

export async function listInventorySummary(): Promise<InventorySummaryRow[]> {
  const res = await fetch(buildUrl('/api/inventory/summary'), { credentials: 'include' });
  return await parseJson(res, 'Inventory summary');
}

export async function getInventorySku(skuId: string): Promise<InventorySummaryRow | null> {
  const id = String(skuId || '').trim();
  if (!id) return null;
  const res = await fetch(buildUrl(`/api/inventory/sku?skuId=${encodeURIComponent(id)}`), { credentials: 'include' });
  if (res.status === 404) return null;
  return await parseJson(res, 'Inventory sku');
}

export async function listInventoryMovements(params?: {
  skuId?: string;
  referenceId?: string;
  traceToken?: string;
  eventType?: string;
  limit?: number;
}): Promise<InventoryMovementRow[]> {
  const search = new URLSearchParams();
  if (params?.skuId) search.set('skuId', params.skuId);
  if (params?.referenceId) search.set('referenceId', params.referenceId);
  if (params?.traceToken) search.set('traceToken', params.traceToken);
  if (params?.eventType) search.set('eventType', params.eventType);
  if (params?.limit) search.set('limit', String(params.limit));
  const res = await fetch(buildUrl(`/api/inventory/movements${search.toString() ? `?${search}` : ''}`), { credentials: 'include' });
  return await parseJson(res, 'Inventory movements');
}

export async function upsertInventorySku(params: {
  skuId: string;
  name: string;
  category: string;
  subCategory?: string | null;
  uom: string;
  minStockLevel?: number | null;
  standardCost?: number | null;
  movingAverageCost?: number | null;
}): Promise<void> {
  const res = await fetch(buildUrl('/api/inventory/sku'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(params),
  });
  await parseJson(res, 'Upsert inventory sku');
}

export async function getInventoryCogsByOrder(orderId: string): Promise<InventoryCogsResponse> {
  const res = await fetch(buildUrl(`/api/read/inventory/cogs?orderId=${encodeURIComponent(orderId)}`), {
    credentials: 'include',
  });
  return await parseJson(res, 'Inventory COGS');
}
