export type GovernanceTicket = {
  id: string;
  sourceTraceToken: string;
  triggerLogId: string;
  domainId: string;
  category: string;
  description: string;
  status: string;
  severity: string;
  createdAt: string;
  resolvedAt?: string | null;
  resolutionAction?: string | null;
  responsibleActor?: string | null;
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

export function isGovernanceBackendEnabled(): boolean {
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

function normalizeTicket(raw: any): GovernanceTicket {
  return {
    id: String(raw?.id || ''),
    sourceTraceToken: String(raw?.sourceTraceToken || ''),
    triggerLogId: String(raw?.triggerLogId || ''),
    domainId: String(raw?.domainId || ''),
    category: String(raw?.category || ''),
    description: String(raw?.description || ''),
    status: String(raw?.status || ''),
    severity: String(raw?.severity || ''),
    createdAt: String(raw?.createdAt || new Date().toISOString()),
    resolvedAt: raw?.resolvedAt == null ? null : String(raw.resolvedAt),
    resolutionAction: raw?.resolutionAction == null ? null : String(raw.resolutionAction),
    responsibleActor: raw?.responsibleActor == null ? null : String(raw.responsibleActor),
  };
}

export async function getGovernanceTicket(ticketId: string): Promise<GovernanceTicket | null> {
  const id = String(ticketId || '').trim();
  if (!id) return null;
  const res = await fetch(buildUrl(`/api/governance/tickets/${encodeURIComponent(id)}`), { credentials: 'include' });
  if (res.status === 404) return null;
  const json = await parseJson<any>(res, 'Get governance ticket');
  const ticket = normalizeTicket(json);
  if (!ticket.id) return null;
  return ticket;
}

export async function upsertGovernanceTicket(ticket: GovernanceTicket): Promise<void> {
  const payload = normalizeTicket(ticket);
  const res = await fetch(buildUrl('/api/governance/tickets'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      id: payload.id,
      sourceTraceToken: payload.sourceTraceToken,
      triggerLogId: payload.triggerLogId,
      domainId: payload.domainId,
      category: payload.category,
      description: payload.description,
      status: payload.status,
      severity: payload.severity,
      createdAtIso: payload.createdAt,
      resolvedAtIso: payload.resolvedAt,
      resolutionAction: payload.resolutionAction,
      responsibleActor: payload.responsibleActor,
    }),
  });
  await parseJson(res, 'Upsert governance ticket');
}
