/**
 * Lightweight zero-dependency client-side cache with:
 * - In-flight request deduplication (concurrent callers share one fetch)
 * - Stale-while-revalidate (cached data returns immediately; background refresh when stale)
 * - Domain invalidation + listener subscriptions (so AppShell/Dashboard/pages stay in sync)
 */

export type CacheDomain =
  | "all"
  | "overview"
  | "roster"
  | "employees"
  | "pods"
  | "processes"
  | "brands"
  | "bandwidth"
  | "insights"
  | "leaves"
  | "compOffs"
  | "holidays"
  | "history"
  | "suggestions"
  | "leaveCalendar";

interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
  staleAfterMs: number;
  stale: boolean;
}

const DEFAULT_STALE_MS = 120_000;

const store = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();
const keyListeners = new Map<string, Set<(data: unknown) => void>>();

export function getInFlightCount(): number {
  return inFlight.size;
}

function notifyKey(key: string, data: unknown) {
  const listeners = keyListeners.get(key);
  if (!listeners) return;
  for (const fn of listeners) {
    try {
      fn(data);
    } catch {
      // Listener errors should never break cache notifications
    }
  }
}

export function getCached<T>(key: string): T | undefined {
  const entry = store.get(key);
  return entry ? (entry.data as T) : undefined;
}

export function isCacheFresh(key: string): boolean {
  const entry = store.get(key);
  if (!entry || entry.stale) return false;
  return Date.now() - entry.fetchedAt < entry.staleAfterMs;
}

export function setCached<T>(
  key: string,
  data: T,
  staleAfterMs = DEFAULT_STALE_MS
): T {
  store.set(key, {
    data,
    fetchedAt: Date.now(),
    staleAfterMs,
    stale: false,
  });
  notifyKey(key, data);
  return data;
}

export function subscribeCache<T>(
  key: string,
  listener: (data: T) => void
): () => void {
  let set = keyListeners.get(key);
  if (!set) {
    set = new Set();
    keyListeners.set(key, set);
  }
  const wrapped = listener as (data: unknown) => void;
  set.add(wrapped);
  return () => {
    const cur = keyListeners.get(key);
    if (!cur) return;
    cur.delete(wrapped);
    if (cur.size === 0) keyListeners.delete(key);
  };
}

export interface FetchCachedOptions<T> {
  staleAfterMs?: number;
  forceRefresh?: boolean;
  onBackgroundUpdate?: (fresh: T) => void;
}

/**
 * Fetch with in-memory caching, in-flight deduplication, and stale-while-revalidate.
 * If cached data exists (even if stale) and forceRefresh is not set, returns cached
 * immediately and triggers a background refresh when stale.
 */
export async function fetchCached<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: FetchCachedOptions<T> = {}
): Promise<T> {
  const {
    staleAfterMs = DEFAULT_STALE_MS,
    forceRefresh = false,
    onBackgroundUpdate,
  } = options;

  const existing = store.get(key) as CacheEntry<T> | undefined;
  const fresh = existing && !existing.stale && Date.now() - existing.fetchedAt < existing.staleAfterMs;

  if (!forceRefresh && existing) {
    if (!fresh) {
      // Trigger deduplicated background refresh without blocking caller
      void runDeduped(key, fetcher, staleAfterMs)
        .then((updated) => {
          onBackgroundUpdate?.(updated);
        })
        .catch(() => {
          // Keep existing cached data if background refresh fails
        });
    }
    return existing.data;
  }

  return runDeduped(key, fetcher, staleAfterMs);
}

async function runDeduped<T>(
  key: string,
  fetcher: () => Promise<T>,
  staleAfterMs: number
): Promise<T> {
  const pending = inFlight.get(key);
  if (pending) {
    return pending as Promise<T>;
  }

  const promise = (async () => {
    try {
      const data = await fetcher();
      setCached(key, data, staleAfterMs);
      return data;
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, promise);
  return promise;
}

/**
 * Simple JSON GET helper built on top of fetchCached.
 */
export async function fetchJsonCached<T>(
  url: string,
  options?: FetchCachedOptions<T> & { key?: string }
): Promise<T> {
  const key = options?.key ?? url;
  return fetchCached<T>(
    key,
    async () => {
      const res = await fetch(url);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `Request failed (${res.status})`);
      }
      return (await res.json()) as T;
    },
    options
  );
}

const DOMAIN_PREFIXES: Record<Exclude<CacheDomain, "all">, string[]> = {
  overview: ["overview:", "/api/overview"],
  roster: ["roster:", "rosterSummary:", "/api/roster", "suggestions:", "/api/roster/suggestions", "leaveCalendar:", "/api/leaves/calendar"],
  employees: ["employees:", "/api/employees", "bandwidth:", "/api/bandwidth"],
  pods: ["pods:", "/api/pods"],
  processes: ["processes:", "/api/processes"],
  brands: ["brands:", "/api/brands", "bandwidth:", "/api/bandwidth"],
  bandwidth: ["bandwidth:", "/api/bandwidth"],
  insights: ["insights:", "/api/insights"],
  leaves: ["leaves:", "/api/leaves", "leaveCalendar:", "/api/leaves/calendar"],
  compOffs: ["compOffs:", "/api/comp-offs"],
  holidays: ["holidays:", "/api/holidays"],
  history: ["history:", "/api/history"],
  suggestions: ["suggestions:", "/api/roster/suggestions"],
  leaveCalendar: ["leaveCalendar:", "/api/leaves/calendar"],
};

/**
 * Safely warm the client cache on hover/focus without blocking or flooding Supabase
 * when existing requests are already active.
 */
export function prefetchJsonCached<T>(
  url: string,
  options?: FetchCachedOptions<T> & { key?: string }
): void {
  const key = options?.key ?? url;
  if (isCacheFresh(key) || inFlight.has(key) || inFlight.size >= 2) {
    return;
  }
  void fetchJsonCached<T>(url, options).catch(() => {
    // Prefetch errors are silently ignored; actual navigation will retry
  });
}

function matchesPrefix(key: string, prefixes: string[]): boolean {
  return prefixes.some((p) => key.startsWith(p));
}

/**
 * Mark matching entries stale (so next visit still shows instant cached UI while
 * revalidating in background, OR drop entries immediately with hardClear).
 */
export function invalidateCacheDomains(
  domains: CacheDomain[],
  options: { hardClear?: boolean } = {}
): void {
  const { hardClear = true } = options;
  if (domains.includes("all")) {
    if (hardClear) {
      store.clear();
    } else {
      for (const entry of store.values()) {
        entry.stale = true;
      }
    }
    return;
  }

  const prefixes = domains.flatMap((d) => DOMAIN_PREFIXES[d as Exclude<CacheDomain, "all">] ?? []);
  for (const [key, entry] of store.entries()) {
    if (matchesPrefix(key, prefixes)) {
      if (hardClear) {
        store.delete(key);
      } else {
        entry.stale = true;
      }
    }
  }
}

export function invalidateCacheKey(key: string, hardClear = true): void {
  if (hardClear) {
    store.delete(key);
  } else {
    const entry = store.get(key);
    if (entry) entry.stale = true;
  }
}

/** Clear everything (mainly for unit tests). */
export function clearAllCacheForTests(): void {
  store.clear();
  inFlight.clear();
  keyListeners.clear();
}
