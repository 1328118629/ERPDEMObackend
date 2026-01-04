import { useCallback, useMemo, useState } from 'react';
import { causalEngine } from '../../core/CausalEngine';

export type UiActionStatus = 'IDLE' | 'RUNNING' | 'SUCCESS' | 'ERROR';

export type UiActionResult<T> = { ok: true; value: T } | { ok: false; error: string };

export type RunUiActionParams<T> = {
  label: string;
  traceToken?: string;
  subjectId?: string;
  action: () => Promise<T>;
  onSuccess?: (value: T) => void | Promise<void>;
  onError?: (message: string) => void | Promise<void>;
  successMessage?: string;
  successMessageFromValue?: (value: T) => string;
};

function toErrorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) return String((err as any).message || 'Unknown error');
  return String(err || 'Unknown error');
}

/**
 * UI Interaction Contract v1
 * - All user-triggered actions should use this runner (single place for try/catch + status)
 * - Never navigate / switch tabs implicitly inside the runner
 * - Always emit a causal pulse for observability and debugging
 */
export function useUiActionRunner() {
  const [status, setStatus] = useState<UiActionStatus>('IDLE');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const reset = useCallback(() => {
    setStatus('IDLE');
    setError(null);
    setInfo(null);
  }, []);

  const run = useCallback(async <T,>(params: RunUiActionParams<T>): Promise<UiActionResult<T>> => {
    const label = String(params.label || '').trim() || 'UI_ACTION';
    const traceToken = String(params.traceToken || '').trim() || `TRC-UI-${Date.now()}`;
    const subjectId = String(params.subjectId || '').trim() || 'UI';

    setStatus('RUNNING');
    setError(null);
    setInfo(null);

    try {
      await causalEngine.publishState({
        id: `UI-ACT-START-${Date.now()}`,
        eventType: 'UiActionStarted@v1',
        domainId: 'INTEGRATION',
        traceToken,
        subjectId,
        decisionOutput: { label },
        confidence: 1.0,
        occurredOn: new Date(),
        status: 'COMMITTED',
      });

      const value = await params.action();

      if (params.onSuccess) await params.onSuccess(value);

      setStatus('SUCCESS');
      const successMsg =
        typeof params.successMessageFromValue === 'function'
          ? String(params.successMessageFromValue(value) || '').trim()
          : String(params.successMessage || '').trim();
      setInfo(successMsg || label);

      await causalEngine.publishState({
        id: `UI-ACT-OK-${Date.now()}`,
        eventType: 'UiActionSucceeded@v1',
        domainId: 'INTEGRATION',
        traceToken,
        subjectId,
        decisionOutput: { label },
        confidence: 1.0,
        occurredOn: new Date(),
        status: 'COMMITTED',
      });

      return { ok: true, value };
    } catch (e) {
      const message = toErrorMessage(e);
      setStatus('ERROR');
      setError(message);

      try {
        await causalEngine.publishState({
          id: `UI-ACT-ERR-${Date.now()}`,
          eventType: 'UiActionFailed@v1',
          domainId: 'INTEGRATION',
          traceToken,
          subjectId,
          decisionOutput: { label, error: message },
          confidence: 1.0,
          occurredOn: new Date(),
          status: 'COMMITTED',
        });
      } catch {
        // ignore
      }

      if (params.onError) await params.onError(message);
      return { ok: false, error: message };
    }
  }, []);

  return useMemo(
    () => ({
      status,
      error,
      info,
      reset,
      run,
    }),
    [status, error, info, reset, run],
  );
}



