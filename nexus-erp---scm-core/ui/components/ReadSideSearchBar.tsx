import React from 'react';
import { Button, Card, SearchInput } from './SharedUI';

export type ReadSideSuggestion = {
  id: string;
  title: string;
  meta?: string;
  amountCny?: number | null;
};

/**
 * ReadSideSearchBar
 *
 * Standardized "search + confirm + suggestions" UI.
 * Keeps one input, one confirm button, and an optional suggestion list.
 */
export interface ReadSideSearchBarProps {
  /**
   * - card: rounded card (default)
   * - edge: edge-to-edge section (fills parent width; no inset "gutter")
   */
  variant?: 'card' | 'edge';
  title: string;
  placeholder: string;
  value: string;
  onChange: (next: string) => void;
  confirmLabel: string;
  onConfirm: () => void;
  confirmDisabled?: boolean;
  onClear: () => void;
  clearDisabled?: boolean;
  suggestionsTitle: string;
  loading: boolean;
  error: string | null;
  suggestions: ReadSideSuggestion[];
  onPickSuggestion: (id: string) => void;
}

function formatCny(amountCny: number | null | undefined): string {
  if (amountCny == null || !Number.isFinite(amountCny)) return '';
  try {
    return `¥${Math.round(amountCny * 100) / 100}`;
  } catch {
    return '';
  }
}

export const ReadSideSearchBar: React.FC<ReadSideSearchBarProps> = ({
  variant = 'card',
  title,
  placeholder,
  value,
  onChange,
  confirmLabel,
  onConfirm,
  confirmDisabled,
  onClear,
  clearDisabled,
  suggestionsTitle,
  loading,
  error,
  suggestions,
  onPickSuggestion,
}) => {
  const Container: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    if (variant === 'edge') {
      return <div className="w-full bg-white border-y border-slate-100 px-12 py-6">{children}</div>;
    }
    return <Card className="p-5 rounded-[2rem] bg-white border border-slate-100 shadow-sm">{children}</Card>;
  };

  return (
    <Container>
      <div className="flex flex-col md:flex-row md:items-end gap-4">
        <div className="flex-1 min-w-0">
          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{title}</div>
          <SearchInput
            value={value}
            onChange={(e) => onChange(String((e.target as any).value || ''))}
            className="mt-2"
            placeholder={placeholder}
          />
        </div>
        <div className="flex items-center justify-end gap-2 shrink-0">
          <Button
            variant="ghost"
            className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase"
            onClick={onClear}
            disabled={Boolean(clearDisabled)}
          >
            Clear
          </Button>
          <Button
            variant="outline"
            className="h-10 px-5 rounded-2xl text-[10px] font-black uppercase bg-white"
            onClick={onConfirm}
            disabled={Boolean(confirmDisabled)}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>

      {(loading || error || suggestions.length > 0) && (
        <div className="mt-4">
          <div className="flex items-center justify-between gap-3">
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{suggestionsTitle}</div>
            {loading && <div className="text-[10px] font-mono text-slate-400">Loading…</div>}
          </div>
          {error && <div className="mt-2 text-[11px] font-mono text-rose-700 break-words">{error}</div>}
          {!loading && !error && suggestions.length === 0 && <div className="mt-2 text-[11px] font-bold text-slate-500">No matches.</div>}
          {suggestions.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {suggestions.slice(0, 10).map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => onPickSuggestion(it.id)}
                  className="px-3 py-2 rounded-2xl border border-slate-200 bg-white hover:border-slate-900 transition-colors"
                  title={it.meta || it.id}
                >
                  <div className="flex items-center gap-2">
                    <div className="text-[11px] font-mono text-slate-800">{it.title}</div>
                    {formatCny(it.amountCny) && (
                      <div className="text-[10px] font-black text-slate-600">{formatCny(it.amountCny)}</div>
                    )}
                  </div>
                  {it.meta && <div className="mt-1 text-[9px] font-mono text-slate-400">{it.meta}</div>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </Container>
  );
};


