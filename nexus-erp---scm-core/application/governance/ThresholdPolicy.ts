export type ThresholdPolicy = {
    version?: string;
    coordinationThreshold?: {
        surpriseRateMax?: string | number;
        arbitrationRateMax?: string | number;
        rollbackRateMax?: string | number;
    };
    financialThreshold?: {
        maxAutoPostAmount?: string | number;
        requireArbitrationOver?: string | number;
    };
    freezeWindow?: {
        enforce?: boolean;
        forbidAutoPatch?: boolean;
    };
    apsPolicy?: {
        /**
         * If true: gate will degrade to ADVISE_ONLY for missing BOM and other stability risks.
         * If false: gate prefers ALLOW and surfaces risks as warnings (SMB-friendly default).
         */
        strictGating?: boolean;
        /**
         * Soft cap for planning explainability only (not necessarily blocking). Units: days.
         */
        maxTimeShiftDays?: string | number;
        /**
         * Soft cap for planning explainability only (not necessarily blocking).
         */
        maxJobsTouched?: string | number;
    };
};

const STORAGE_KEY = 'nexus:constitution:thresholdPolicy:v1';

function canUseStorage(): boolean {
    try {
        return typeof window !== 'undefined' && Boolean(window.localStorage);
    } catch {
        return false;
    }
}

function safeGet(key: string): string {
    if (!canUseStorage()) return '';
    try {
        return String(window.localStorage.getItem(key) || '');
    } catch {
        return '';
    }
}

function toNumberOrUndefined(v: unknown): number | undefined {
    const n = typeof v === 'number' ? v : Number(String(v ?? '').trim());
    if (!Number.isFinite(n)) return undefined;
    return n;
}

export function getThresholdPolicy(): ThresholdPolicy | null {
    const raw = safeGet(STORAGE_KEY).trim();
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        return parsed as ThresholdPolicy;
    } catch {
        return null;
    }
}

export function getFinancialThresholds(): { maxAutoPostAmount?: number; requireArbitrationOver?: number } {
    const p = getThresholdPolicy();
    const ft = p?.financialThreshold;
    return {
        maxAutoPostAmount: toNumberOrUndefined(ft?.maxAutoPostAmount),
        requireArbitrationOver: toNumberOrUndefined(ft?.requireArbitrationOver),
    };
}

export function getFreezeWindowPolicy(): { enforce: boolean; forbidAutoPatch: boolean } {
    const p = getThresholdPolicy();
    const fw = p?.freezeWindow;
    return {
        enforce: Boolean(fw?.enforce),
        forbidAutoPatch: Boolean(fw?.forbidAutoPatch),
    };
}

export function getApsPolicy(): { strictGating: boolean; maxTimeShiftHours: number; maxJobsTouched: number } {
    const p = getThresholdPolicy();
    const aps = p?.apsPolicy;

    const strictGating = Boolean(aps?.strictGating);
    const maxTimeShiftDays = toNumberOrUndefined(aps?.maxTimeShiftDays);
    const maxJobsTouched = toNumberOrUndefined(aps?.maxJobsTouched);

    // SMB-friendly defaults: prefer ALLOW, and allow large reshuffles without "locking" the UI.
    const resolvedDays = maxTimeShiftDays && maxTimeShiftDays > 0 ? maxTimeShiftDays : 30;
    const resolvedMaxTimeShiftHours = Math.max(24, Math.floor(resolvedDays * 24));
    const resolvedMaxJobsTouched = Math.max(10, Math.floor(maxJobsTouched && maxJobsTouched > 0 ? maxJobsTouched : 60));

    return {
        strictGating,
        maxTimeShiftHours: resolvedMaxTimeShiftHours,
        maxJobsTouched: resolvedMaxJobsTouched,
    };
}

export function isThresholdPolicyPresent(): boolean {
    return Boolean(getThresholdPolicy());
}


