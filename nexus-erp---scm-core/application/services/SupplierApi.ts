type SupplierProfilePayload = {
  id: string;
  name: string;
  type: string;
  category: string;
  contactPerson: string;
  phone: string;
  paymentTerm: string;
  logoInitials: string;
  settlementTermCode: string;
  reconciliationCycleDays: number;
  taxId: string;
  invoiceType: string;
};

type SupplierStatusPayload = {
  id: string;
  tier: string;
  isStrategic: boolean;
  isRiskWarning: boolean;
  riskType: string;
  riskReason: string;
  riskSolution: string;
  qualificationStatus: string;
  isQualified: boolean;
  qualificationExpiresAt: string;
  qualificationNote: string;
};

type SupplierMetricsPayload = {
  id: string;
  totalScore: number;
  qualityRate: number;
  onTimeRate: number;
  costExposure: number;
  onTimeBreakdown: { category: string; rate: number }[];
  defectBreakdown: { stage: string; rate: number }[];
};

type SupplierPayload = {
  id: string;
  profile: SupplierProfilePayload;
  status: SupplierStatusPayload;
  metrics: SupplierMetricsPayload;
  createdAt?: string;
  updatedAt?: string;
};

type ApiResult = {
  ok: boolean;
  supplierId?: string;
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

export function isSupplierBackendEnabled(): boolean {
  return Boolean(getApiBaseUrl());
}

export async function listSuppliers(type?: string): Promise<SupplierPayload[]> {
  const query = type ? `?type=${encodeURIComponent(type)}` : '';
  return await getJson<SupplierPayload[]>(`/api/suppliers${query}`);
}

export async function getSupplier(id: string): Promise<SupplierPayload> {
  return await getJson<SupplierPayload>(`/api/suppliers/${encodeURIComponent(id)}`);
}

export async function upsertSupplier(payload: {
  id: string;
  name: string;
  type?: string;
  category?: string;
  contactPerson?: string;
  phone?: string;
  paymentTerm?: string;
  logoInitials?: string;
  settlementTermCode?: string;
  reconciliationCycleDays?: number;
  taxId?: string;
  invoiceType?: string;
  tier?: string;
  isStrategic?: boolean;
  isRiskWarning?: boolean;
  riskType?: string;
  riskReason?: string;
  riskSolution?: string;
  qualificationStatus?: string;
  isQualified?: boolean;
  qualificationExpiresAt?: string;
  qualificationNote?: string;
  totalScore?: number;
  qualityRate?: number;
  onTimeRate?: number;
  costExposure?: number;
  onTimeBreakdown?: { category: string; rate: number }[];
  defectBreakdown?: { stage: string; rate: number }[];
}): Promise<ApiResult> {
  return await postJson<ApiResult>('/api/suppliers', payload, 'POST');
}

export async function updateSupplierQualification(supplierId: string, payload: {
  qualificationStatus: string;
  isQualified: boolean;
  qualificationExpiresAt?: string;
  qualificationNote?: string;
}): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/suppliers/${encodeURIComponent(supplierId)}/qualification`, payload, 'POST');
}

export async function updateSupplierTerms(supplierId: string, payload: {
  paymentTerm: string;
  settlementTermCode?: string;
  reconciliationCycleDays?: number;
  taxId?: string;
  invoiceType?: string;
}): Promise<ApiResult> {
  return await postJson<ApiResult>(`/api/suppliers/${encodeURIComponent(supplierId)}/terms`, payload, 'POST');
}

export type { SupplierPayload, SupplierProfilePayload, SupplierStatusPayload, SupplierMetricsPayload };
