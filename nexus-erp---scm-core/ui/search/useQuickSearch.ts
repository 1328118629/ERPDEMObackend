import { useMemo, useState } from 'react';
import { QuickSearchHit, rankQuickSearch } from './quickSearch';

export function useQuickSearch<T>(
    items: readonly T[],
    getText: (item: T) => string,
    opts?: { minScore?: number; limit?: number; initialQuery?: string }
): {
    query: string;
    setQuery: (q: string) => void;
    hits: QuickSearchHit<T>[];
} {
    const [query, setQuery] = useState<string>(String(opts?.initialQuery ?? ''));
    const hits = useMemo(() => {
        return rankQuickSearch(items, query, getText, { minScore: opts?.minScore, limit: opts?.limit });
    }, [items, query, getText, opts?.minScore, opts?.limit]);

    return { query, setQuery, hits };
}

























