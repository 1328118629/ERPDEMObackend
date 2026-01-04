type MasterPayload = {
  id: string;
  supplierId: string;
  supplierName: string;
  totalAmount: number;
  currency: string;
  status: string;
  paymentStatus: string;
  orderDateIso?: string;
  expectedDeliveryDateIso?: string;
  taxRate?: number;
  invoiceType?: string;
  incoterms?: string;
  paymentTermCode?: string;
  priceBasis?: string;
  receivingAddress?: string;
  receivingContactName?: string;
  receivingContactPhone?: string;
  buyerId?: string;
  buyerName?: string;
  remarks?: string;
};

type LinePayload = {
  id: string;
  skuId: string;
  productName: string;
  orderedQty: number;
  receivedQty: number;
  unitPrice: number;
};

type RequirementPayload = {
  id: string;
  sourceOrderId?: string;
  traceToken?: string;
  skuId: string;
  skuName?: string;
  requiredQty: number;
  requiredDateIso?: string;
  source?: string;
  linkedPoId?: string | null;
  urgency?: string;
  suggestedSupplierId?: string | null;
  suggestedSupplierName?: string | null;
  note?: string;
};

type OrderResponse = {
  id: string;
  master: MasterPayload;
  lines: LinePayload[];
  requirements?: RequirementPayload[];
};

type ApiResult = {
  ok: boolean;
  poId?: string;
  requirementId?: string;
};

function getApiBaseUrl(): string {
  const raw = (import.meta as any)?.env?.VITE_BACKEND_URL;
  const base = String(raw || '').trim();
  if (base) return base.replace(/\/+$/, '');

  const host = typeof window !== 'undefined' ? String(window.location.hostname || '').trim() : '';
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
    return 'http://localhost:4000';
  }
  return '';
}

function buildUrl(path: string): string {
  const base = getApiBaseUrl();
  if (!path.startsWith('/')) path = `/${path}`;
  return base ? `${base}${path}` : path;
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(buildUrl(path), { credentials: 'include' });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || res.statusText);
  }
  return (await res.json()) as T;
}

async function postJson<T>(path: string, payload: unknown, method: 'POST' | 'PUT' = 'POST'): Promise<T> {
  const res = await fetch(buildUrl(path), {
    method,
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || res.statusText);
  }
  return (await res.json()) as T;
}

export function isProcurementBackendEnabled(): boolean {
  return Boolean(getApiBaseUrl());
}

export async function listProcurementOrders(): Promise<OrderResponse[]> {
  return await getJson<OrderResponse[]>('/api/procurement/orders');
}

export async function getProcurementOrder(id: string): Promise<OrderResponse> {
  return await getJson<OrderResponse>(`/api/procurement/orders/${encodeURIComponent(id)}`);
}

export async function upsertProcurementOrder(payload: { master: MasterPayload; lines: LinePayload[] }): Promise<ApiResult> {
  return await postJson<ApiResult>('/api/procurement/orders', payload, 'POST');
}

export async function updateProcurementOrderStatus(poId: string, status: string, paymentStatus?: string): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/procurement/orders/${encodeURIComponent(poId)}/status`, {
    status,
    paymentStatus,
  }, 'POST');
}

export async function updateProcurementCommitment(poId: string, expectedDeliveryDateIso: string): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/procurement/orders/${encodeURIComponent(poId)}/commitment`, {
    expectedDeliveryDateIso,
  }, 'POST');
}

export async function postProcurementReceipt(poId: string, lineId: string, qty: number): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/procurement/orders/${encodeURIComponent(poId)}/receive`, {
    lineId,
    qty,
  }, 'POST');
}

export async function listProcurementRequirements(): Promise<RequirementPayload[]> {
  return await getJson<RequirementPayload[]>('/api/procurement/requirements');
}

export async function upsertProcurementRequirement(payload: RequirementPayload): Promise<ApiResult> {
  return await postJson<ApiResult>('/api/procurement/requirements', payload, 'POST');
}

export async function updateProcurementRequirement(id: string, payload: RequirementPayload): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/procurement/requirements/${encodeURIComponent(id)}`, payload, 'PUT');
}

export async function linkProcurementRequirement(id: string, poId: string): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/procurement/requirements/${encodeURIComponent(id)}/link`, { poId }, 'POST');
}

export async function clearProcurementRequirementLink(id: string): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/procurement/requirements/${encodeURIComponent(id)}/clear-link`, {}, 'POST');
}

export type { OrderResponse, RequirementPayload, MasterPayload, LinePayload };
