import { LearningRecord } from '../types';

const STORAGE_KEY = 'nexus:learning:agenticKernel:v1';
const MAX_RECORDS = 500;

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage);
  } catch {
    return false;
  }
}

function safeParseArray(raw: string | null): LearningRecord[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as LearningRecord[];
  } catch {
    return [];
  }
}

export class OutcomeLearningLog {
  append(record: LearningRecord): void {
    if (!canUseStorage()) return;
    const existing = safeParseArray(window.localStorage.getItem(STORAGE_KEY));
    const next = [...existing, record].slice(-MAX_RECORDS);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }

  list(): LearningRecord[] {
    if (!canUseStorage()) return [];
    return safeParseArray(window.localStorage.getItem(STORAGE_KEY));
  }
}

export const outcomeLearningLog = new OutcomeLearningLog();


























