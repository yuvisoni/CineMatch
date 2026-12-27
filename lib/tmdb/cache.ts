const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const TMDB_CACHE_TTL = {
  MOVIE_METADATA_MS: DAY_MS, // 24 hours
  CAST_CREDITS_MS: 7 * DAY_MS, // 7 days
  TRAILERS_MS: DAY_MS, // 24 hours
  IMAGE_PATHS_MS: 7 * DAY_MS, // 7 days
  NEGATIVE_MS: 5 * 60 * 1000, // 5 minutes for missing/404 TMDB records
} as const;

const MAX_CACHE_ENTRIES = 5000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface TmdbCacheStats {
  hits: number;
  misses: number;
  negativeHits: number;
  dedupedInFlight: number;
}

interface TmdbCacheStore {
  entries: Map<string, CacheEntry<unknown>>;
  inFlight: Map<string, Promise<unknown>>;
  stats: TmdbCacheStats;
}

const globalForTmdbCache = globalThis as typeof globalThis & {
  __cinematchTmdbCache?: TmdbCacheStore;
};

function getStore(): TmdbCacheStore {
  if (typeof window !== "undefined") {
    throw new Error("lib/tmdb/cache.ts must only be executed on the server.");
  }
  if (!globalForTmdbCache.__cinematchTmdbCache) {
    globalForTmdbCache.__cinematchTmdbCache = {
      entries: new Map<string, CacheEntry<unknown>>(),
      inFlight: new Map<string, Promise<unknown>>(),
      stats: {
        hits: 0,
        misses: 0,
        negativeHits: 0,
        dedupedInFlight: 0,
      },
    };
  }
  return globalForTmdbCache.__cinematchTmdbCache;
}

export function getCachedValue<T>(key: string): { found: true; value: T } | { found: false } {
  const store = getStore();
  const entry = store.entries.get(key);
  if (!entry) {
    return { found: false };
  }
  if (Date.now() > entry.expiresAt) {
    store.entries.delete(key);
    return { found: false };
  }
  // Refresh LRU insertion order
  store.entries.delete(key);
  store.entries.set(key, entry);
  store.stats.hits += 1;
  if (entry.value === null) {
    store.stats.negativeHits += 1;
  }
  return { found: true, value: entry.value as T };
}

export function setCachedValue<T>(key: string, value: T, ttlMs: number): void {
  const store = getStore();
  if (store.entries.size >= MAX_CACHE_ENTRIES && !store.entries.has(key)) {
    const oldestKey = store.entries.keys().next().value;
    if (oldestKey !== undefined) {
      store.entries.delete(oldestKey);
    }
  }
  store.entries.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
}

export async function getOrDedupeCached<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  options?: {
    negativeTtlMs?: number;
    shouldCache?: (value: T) => boolean;
  }
): Promise<T> {
  const cached = getCachedValue<T>(key);
  if (cached.found) {
    return cached.value;
  }

  const store = getStore();
  const existing = store.inFlight.get(key);
  if (existing) {
    store.stats.dedupedInFlight += 1;
    return existing as Promise<T>;
  }

  store.stats.misses += 1;
  const promise = (async () => {
    try {
      const value = await fetcher();
      const shouldCache = options?.shouldCache ? options.shouldCache(value) : true;
      if (shouldCache) {
        const effectiveTtl =
          value === null
            ? (options?.negativeTtlMs ?? TMDB_CACHE_TTL.NEGATIVE_MS)
            : ttlMs;
        setCachedValue(key, value, effectiveTtl);
      }
      return value;
    } finally {
      store.inFlight.delete(key);
    }
  })();

  store.inFlight.set(key, promise);
  return promise;
}

export function getTmdbCacheStats() {
  const store = getStore();
  return {
    ...store.stats,
    size: store.entries.size,
    inFlightCount: store.inFlight.size,
  };
}

export function resetTmdbCacheForTests(): void {
  const store = getStore();
  store.entries.clear();
  store.inFlight.clear();
  store.stats = {
    hits: 0,
    misses: 0,
    negativeHits: 0,
    dedupedInFlight: 0,
  };
}
