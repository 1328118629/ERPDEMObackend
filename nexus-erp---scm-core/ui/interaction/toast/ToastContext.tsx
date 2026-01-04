import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

type ToastTone = 'success' | 'info' | 'warning' | 'error';

export type ToastInput = {
    title: string;
    message?: string;
    tone?: ToastTone;
    ttlMs?: number;
};

export type ToastItem = {
    id: string;
    title: string;
    message?: string;
    tone: ToastTone;
    createdAt: number;
    ttlMs: number;
};

type ToastContextValue = {
    toasts: ToastItem[];
    push: (t: ToastInput) => void;
    dismiss: (id: string) => void;
    clear: () => void;
};

const DEFAULT_TTL_MS = 4500;

const UI_TEXT = {
    DISMISS: 'Dismiss',
} as const;

const ToastContext = createContext<ToastContextValue | null>(null);

function mintId(prefix: string): string {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeTone(tone: unknown): ToastTone {
    const s = String(tone || '').toLowerCase().trim();
    if (s === 'success' || s === 'info' || s === 'warning' || s === 'error') return s;
    return 'info';
}

function clampTtlMs(ttlMs: unknown): number {
    const n = Number(ttlMs);
    if (!Number.isFinite(n)) return DEFAULT_TTL_MS;
    return Math.max(1200, Math.min(30000, Math.floor(n)));
}

export function ToastProvider(props: { children: React.ReactNode }) {
    const [toasts, setToasts] = useState<ToastItem[]>([]);

    const dismiss = useCallback((id: string) => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
    }, []);

    const clear = useCallback(() => setToasts([]), []);

    const push = useCallback((t: ToastInput) => {
        const title = String(t.title || '').trim();
        if (!title) return;
        const message = String(t.message || '').trim();
        const item: ToastItem = {
            id: mintId('toast'),
            title,
            message: message ? message : undefined,
            tone: normalizeTone(t.tone),
            createdAt: Date.now(),
            ttlMs: clampTtlMs(t.ttlMs),
        };
        setToasts((prev) => [item, ...prev].slice(0, 5));
    }, []);

    useEffect(() => {
        const timer = window.setInterval(() => {
            const now = Date.now();
            setToasts((prev) => prev.filter((t) => now - t.createdAt < t.ttlMs));
        }, 350);
        return () => window.clearInterval(timer);
    }, []);

    const value = useMemo<ToastContextValue>(() => ({ toasts, push, dismiss, clear }), [toasts, push, dismiss, clear]);

    return <ToastContext.Provider value={value}>{props.children}</ToastContext.Provider>;
}

export function useToast(): ToastContextValue {
    const ctx = useContext(ToastContext);
    if (!ctx) throw new Error('useToast must be used within ToastProvider');
    return ctx;
}

function toneClasses(tone: ToastTone): { shell: string; title: string; message: string; dot: string } {
    if (tone === 'success') {
        return {
            shell: 'border-emerald-200 bg-white',
            title: 'text-slate-900',
            message: 'text-slate-600',
            dot: 'bg-emerald-500',
        };
    }
    if (tone === 'warning') {
        return {
            shell: 'border-amber-200 bg-white',
            title: 'text-slate-900',
            message: 'text-slate-600',
            dot: 'bg-amber-500',
        };
    }
    if (tone === 'error') {
        return {
            shell: 'border-rose-200 bg-white',
            title: 'text-slate-900',
            message: 'text-slate-600',
            dot: 'bg-rose-500',
        };
    }
    return {
        shell: 'border-slate-200 bg-white',
        title: 'text-slate-900',
        message: 'text-slate-600',
        dot: 'bg-indigo-500',
    };
}

export function ToastViewport() {
    const { toasts, dismiss } = useToast();
    if (toasts.length === 0) return null;

    return (
        <div className="fixed right-6 bottom-6 z-[300] w-[360px] max-w-[calc(100vw-48px)] space-y-3">
            {toasts.map((t) => {
                const cls = toneClasses(t.tone);
                return (
                    <div
                        key={t.id}
                        className={`rounded-2xl border shadow-xl p-4 backdrop-blur ${cls.shell} animate-in slide-in-from-bottom-2`}
                    >
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                    <span className={`w-2.5 h-2.5 rounded-full ${cls.dot}`} />
                                    <div className={`text-[11px] font-black truncate ${cls.title}`}>{t.title}</div>
                                </div>
                                {t.message && (
                                    <div className={`mt-2 text-[11px] font-mono break-words ${cls.message}`}>{t.message}</div>
                                )}
                            </div>
                            <button
                                className="h-8 w-8 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-900 hover:border-slate-900 transition-colors"
                                onClick={() => dismiss(t.id)}
                                aria-label={UI_TEXT.DISMISS}
                                title={UI_TEXT.DISMISS}
                            >
                                ✕
                            </button>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

























