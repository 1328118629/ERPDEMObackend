import React from 'react';
import { Card } from '../components/SharedUI';
import type { UiActionStatus } from './useUiActionRunner';

const UI_TEXT = {
  RUNNING: 'Running',
  SUCCESS: 'OK',
  ERROR: 'Error',
} as const;

/**
 * Small shared UI widget for UI Interaction Contract v1.
 * Keeps action status / error / info rendering consistent across plugins.
 */
export const UiActionBanner: React.FC<{
  status: UiActionStatus;
  error: string | null;
  info: string | null;
}> = ({ status, error, info }) => {
  const show = status === 'RUNNING' || status === 'SUCCESS' || status === 'ERROR' || Boolean(error) || Boolean(info);
  if (!show) return null;

  const kind: 'RUNNING' | 'SUCCESS' | 'ERROR' =
    status === 'ERROR' || error ? 'ERROR' : status === 'SUCCESS' || info ? 'SUCCESS' : 'RUNNING';

  const title = kind === 'ERROR' ? UI_TEXT.ERROR : kind === 'SUCCESS' ? UI_TEXT.SUCCESS : UI_TEXT.RUNNING;
  const message = kind === 'ERROR' ? error : kind === 'SUCCESS' ? info : info || '...';

  const cls =
    kind === 'ERROR'
      ? 'bg-rose-50 border-rose-200'
      : kind === 'SUCCESS'
        ? 'bg-emerald-50 border-emerald-200'
        : 'bg-slate-50 border-slate-200';
  const titleCls = kind === 'ERROR' ? 'text-rose-700' : kind === 'SUCCESS' ? 'text-emerald-700' : 'text-slate-500';

  return (
    <Card className={`p-5 rounded-[2rem] border ${cls}`}>
      <div className={`text-[10px] font-black uppercase tracking-widest ${titleCls}`}>{title}</div>
      <div className="mt-2 text-xs font-mono break-words text-slate-800">{message}</div>
    </Card>
  );
};

























