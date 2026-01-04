export type PlanningPlan = {
  planId: string;
  code: string;
  version: number;
  totalBudget: number;
  status: string;
  createdAt: string;
  updatedAt: string;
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

export function isPlanningBackendEnabled(): boolean {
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

function normalizePlan(raw: any): PlanningPlan {
  return {
    planId: String(raw?.planId || ''),
    code: String(raw?.code || ''),
    version: Number(raw?.version || 0),
    totalBudget: Number(raw?.totalBudget || 0),
    status: String(raw?.status || ''),
    createdAt: String(raw?.createdAt || new Date().toISOString()),
    updatedAt: String(raw?.updatedAt || new Date().toISOString()),
  };
}

export async function getPlanningActive(): Promise<PlanningPlan | null> {
  const res = await fetch(buildUrl('/api/planning/active'), { credentials: 'include' });
  if (res.status === 404) return null;
  const json = await parseJson<any>(res, 'Get planning');
  const plan = normalizePlan(json);
  if (!plan.planId) return null;
  return plan;
}

export async function upsertPlanningPlan(plan: PlanningPlan): Promise<void> {
  const payload = normalizePlan(plan);
  const res = await fetch(buildUrl('/api/planning'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      planId: payload.planId,
      code: payload.code,
      version: payload.version,
      totalBudget: payload.totalBudget,
      status: payload.status,
      createdAtIso: payload.createdAt,
    }),
  });
  await parseJson(res, 'Upsert planning');
}
