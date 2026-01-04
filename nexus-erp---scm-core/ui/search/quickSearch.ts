export type QuickSearchHit<T> = { item: T; score: number };

function normalizeText(input: string): string {
    return input
        .toLowerCase()
        .replace(/[\s\-_]+/g, ' ')
        .replace(/[^\p{L}\p{N} ]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * A small fuzzy scorer designed for ERP-style identifiers:
 * - Rewards exact includes
 * - Rewards ordered subsequence matches (e.g. "mo12" matches "MO-0012")
 * - Penalizes long gaps
 */
export function scoreFuzzy(queryRaw: string, textRaw: string): number {
    const query = normalizeText(queryRaw);
    const text = normalizeText(textRaw);
    if (!query) return 1;
    if (!text) return 0;
    if (text === query) return 1;
    if (text.includes(query)) {
        const tightness = Math.min(1, query.length / Math.max(1, text.length));
        return 0.85 + 0.15 * tightness;
    }

    // Ordered subsequence match score.
    let qi = 0;
    let gaps = 0;
    let matched = 0;
    let lastMatch = -1;
    for (let i = 0; i < text.length && qi < query.length; i++) {
        if (text[i] === query[qi]) {
            matched++;
            if (lastMatch >= 0) gaps += Math.max(0, i - lastMatch - 1);
            lastMatch = i;
            qi++;
        }
    }
    if (matched < Math.max(2, Math.min(query.length, 3))) return 0;

    const coverage = matched / Math.max(1, query.length);
    const gapPenalty = Math.min(0.6, gaps / Math.max(1, text.length));
    return Math.max(0, Math.min(0.8, coverage * (1 - gapPenalty)));
}

export function rankQuickSearch<T>(
    items: readonly T[],
    query: string,
    getText: (item: T) => string,
    opts?: { minScore?: number; limit?: number }
): QuickSearchHit<T>[] {
    const q = String(query || '').trim();
    if (!q) {
        const limit = opts?.limit ?? items.length;
        return items.slice(0, limit).map((item) => ({ item, score: 1 }));
    }

    const minScore = opts?.minScore ?? 0.12;
    const hits: QuickSearchHit<T>[] = [];
    for (const item of items) {
        const score = scoreFuzzy(q, getText(item));
        if (score >= minScore) hits.push({ item, score });
    }
    hits.sort((a, b) => b.score - a.score);
    const limit = opts?.limit ?? hits.length;
    return hits.slice(0, limit);
}

























