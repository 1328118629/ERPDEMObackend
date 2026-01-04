import type { StateLog } from '../../types';

function getApiBaseUrl(): string {
  // Prefer explicit backend URL, otherwise use same-origin (works with Vite proxy / reverse proxy).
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

function toIso(d: any): string {
  try {
    return new Date(d).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

export async function postStateLog(log: StateLog): Promise<void> {
  try {
    const res = await fetch(buildUrl('/api/state-logs'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        id: String(log.id),
        eventType: String(log.eventType),
        domainId: String(log.domainId),
        traceToken: String(log.traceToken),
        subjectId: String(log.subjectId),
        causalParent: log.causalParent ? String(log.causalParent) : undefined,
        triggerEventId: (log as any).triggerEventId ? String((log as any).triggerEventId) : undefined,
        gateTraceId: (log as any).gateTraceId ? String((log as any).gateTraceId) : undefined,
        idempotencyKey: (log as any).idempotencyKey ? String((log as any).idempotencyKey) : undefined,
        decisionOutput: (log as any).decisionOutput ?? {},
        confidence: Number((log as any).confidence ?? 1.0),
        occurredOn: toIso((log as any).occurredOn),
        status: String((log as any).status || 'PENDING'),
        policyVersion: (log as any).policyVersion ? String((log as any).policyVersion) : undefined,
      }),
      credentials: 'include',
    });

    // Best-effort: if backend exists, enforce; if backend is missing, do not crash UI.
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`StateLog POST failed (${res.status}): ${text || res.statusText}`);
    }
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[StateLogApi] postStateLog failed (backend offline?):', e);
  }
}

export async function listStateLogs(params: { traceToken?: string; subjectId?: string; limit?: number }): Promise<StateLog[]> {
  const sp = new URLSearchParams();
  if (params.traceToken) sp.set('traceToken', params.traceToken);
  if (params.subjectId) sp.set('subjectId', params.subjectId);
  if (typeof params.limit === 'number') sp.set('limit', String(Math.max(1, Math.min(2000, Math.floor(params.limit)))));

  try {
    const res = await fetch(buildUrl(`/api/state-logs?${sp.toString()}`), { credentials: 'include' });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`StateLog GET failed (${res.status}): ${text || res.statusText}`);
    }
    const json = (await res.json()) as any[];
    return (Array.isArray(json) ? json : []).map((x) => ({
      ...x,
      occurredOn: new Date(x.occurredOn),
    })) as StateLog[];
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[StateLogApi] listStateLogs failed (backend offline?):', e);
    return [];
  }
}

