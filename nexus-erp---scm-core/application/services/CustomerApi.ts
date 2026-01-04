type CustomerContactPayload = {
  id: string;
  name: string;
  email: string;
  phone: string;
  title: string;
  isPrimary: boolean;
  createdAt: string;
};

type CustomerAddressPayload = {
  id: string;
  label: string;
  country: string;
  region: string;
  city: string;
  line1: string;
  postalCode: string;
  isDefaultShipping: boolean;
  isDefaultBilling: boolean;
  createdAt: string;
};

type CustomerMasterPayload = {
  id: string;
  name: string;
  status: string;
  parentCustomerId: string | null;
  createdAt: string;
  updatedAt: string;
};

type CustomerBusinessPayload = {
  customerId: string;
  tier: string;
  creditLimit: number;
  currency: string;
  paymentTerm: string;
  isBlocked: boolean;
  blockReason: string;
  settlementTermCode: string;
  reconciliationCycleDays: number;
  taxId: string;
  invoiceType: string;
};

type CustomerStatePayload = {
  customerId: string;
  openAr: number;
  lastPaymentAt: string | null;
  overdueDays: number;
};

type CustomerExtensionPayload = {
  customerId: string;
  contacts: CustomerContactPayload[];
  addresses: CustomerAddressPayload[];
  tags: string[];
  externalIds: Record<string, string>;
  notes: { at: string; actor: string; note: string }[];
};

type CustomerPayload = {
  id: string;
  master: CustomerMasterPayload;
  biz: CustomerBusinessPayload;
  state: CustomerStatePayload;
  extension: CustomerExtensionPayload;
};

type ApiResult = {
  ok: boolean;
  customerId?: string;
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

export function isCustomerBackendEnabled(): boolean {
  return Boolean(getApiBaseUrl());
}

export async function listCustomers(status?: string): Promise<CustomerPayload[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return await getJson<CustomerPayload[]>(`/api/customers${query}`);
}

export async function getCustomer(id: string): Promise<CustomerPayload> {
  return await getJson<CustomerPayload>(`/api/customers/${encodeURIComponent(id)}`);
}

export async function upsertCustomer(payload: {
  id: string;
  name: string;
  status?: string;
  parentCustomerId?: string | null;
  tier?: string;
  creditLimit?: number;
  currency?: string;
  paymentTerm?: string;
  isBlocked?: boolean;
  blockReason?: string;
  settlementTermCode?: string;
  reconciliationCycleDays?: number;
  taxId?: string;
  invoiceType?: string;
  openAr?: number;
  lastPaymentAt?: string | null;
  overdueDays?: number;
  contacts?: CustomerContactPayload[];
  addresses?: CustomerAddressPayload[];
  tags?: string[];
  externalIds?: Record<string, string>;
  notes?: { at: string; actor: string; note: string }[];
}): Promise<ApiResult> {
  return await postJson<ApiResult>('/api/customers', payload, 'POST');
}

export async function updateCustomerBiz(customerId: string, payload: {
  status: string;
  tier: string;
  creditLimit: number;
  paymentTerm: string;
  isBlocked: boolean;
  blockReason: string;
  settlementTermCode?: string;
  reconciliationCycleDays?: number;
  taxId?: string;
  invoiceType?: string;
}): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/customers/${encodeURIComponent(customerId)}/biz`, payload, 'POST');
}

export async function updateCustomerHierarchy(customerId: string, parentCustomerId: string | null): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/customers/${encodeURIComponent(customerId)}/hierarchy`, { parentCustomerId }, 'POST');
}

export async function addCustomerNote(customerId: string, actor: string, note: string): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/customers/${encodeURIComponent(customerId)}/note`, { actor, note }, 'POST');
}

export async function upsertCustomerContact(customerId: string, payload: CustomerContactPayload): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/customers/${encodeURIComponent(customerId)}/contact`, payload, 'POST');
}

export async function upsertCustomerAddress(customerId: string, payload: CustomerAddressPayload): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/customers/${encodeURIComponent(customerId)}/address`, payload, 'POST');
}

export async function openCustomerAr(customerId: string, amount: number): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/customers/${encodeURIComponent(customerId)}/ar/open`, { amount }, 'POST');
}

export async function payCustomerAr(customerId: string, amount: number): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/customers/${encodeURIComponent(customerId)}/ar/paid`, { amount }, 'POST');
}

export type {
  CustomerPayload,
  CustomerMasterPayload,
  CustomerBusinessPayload,
  CustomerStatePayload,
  CustomerExtensionPayload,
  CustomerContactPayload,
  CustomerAddressPayload,
};
