type SalesOrderLinePayload = {
  lineId?: string;
  skuId: string;
  skuName?: string;
  qty: number;
  unitPrice: number;
  amount?: number;
};

export type SalesOrderPayload = {
  orderId?: string;
  customerId?: string;
  customerName?: string;
  platform?: string;
  platformOrderId?: string;
  storeName?: string;
  status?: string;
  totalAmount?: number;
  currency?: string;
  traceToken?: string;
  paymentTime?: string;
  extension?: {
    rawPayload?: string;
    buyerMessage?: string;
    shippingAddress?: string;
    customerPhone?: string;
    demandSnapshot?: string;
    logisticsCompany?: string;
    trackingNumber?: string;
    strategySnapshot?: string;
  };
  items: SalesOrderLinePayload[];
};

export type SalesOrderResponse = {
  orderId: string;
  customerId?: string;
  customerName?: string;
  platform?: string;
  platformOrderId?: string;
  storeName?: string;
  status?: string;
  totalAmount?: number;
  currency?: string;
  traceToken?: string;
  paymentTime?: string | null;
  extension?: {
    rawPayload?: string | null;
    buyerMessage?: string | null;
    shippingAddress?: string | null;
    customerPhone?: string | null;
    demandSnapshot?: string | null;
    logisticsCompany?: string | null;
    trackingNumber?: string | null;
    strategySnapshot?: string | null;
  };
  items?: Array<{
    lineId: string;
    skuId: string;
    skuName?: string;
    qty: number;
    unitPrice: number;
    amount: number;
  }>;
  createdAt?: string;
  updatedAt?: string;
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

export function isSalesBackendEnabled(): boolean {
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

export async function upsertSalesOrder(payload: SalesOrderPayload): Promise<{ orderId: string; traceToken: string }> {
  const res = await fetch(buildUrl('/api/sales/orders'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  return await parseJson(res, 'Upsert sales order');
}

export async function getSalesOrder(orderId: string): Promise<SalesOrderResponse> {
  const res = await fetch(buildUrl(`/api/sales/orders/${encodeURIComponent(orderId)}`), { credentials: 'include' });
  return await parseJson(res, 'Get sales order');
}

export async function listSalesOrders(): Promise<SalesOrderResponse[]> {
  const res = await fetch(buildUrl('/api/sales/orders'), { credentials: 'include' });
  return await parseJson(res, 'List sales orders');
}
