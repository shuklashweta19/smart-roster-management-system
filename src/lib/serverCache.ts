/**
 * Bounded, invalidation-aware in-memory read cache for Next.js API route handlers.
 * Uses globalThis so cache survives Next.js hot reloads and pools concurrent callers
 * (in-flight deduplication) within the same Node server process.
 *
 * Every mutation route MUST call invalidateServerCache(...) on affected domains.
 */

export type ServerCacheDomain =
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
  | "history";

interface ServerCacheEntry {
  data: unknown;
  expiresAt: number;
}

const MAX_ENTRIES = 120;

const g = globalThis as unknown as {
  __rosterServerCache?: Map<string, ServerCacheEntry>;
  __rosterServerInFlight?: Map<string, Promise<unknown>>;
};

const cacheStore =
  g.__rosterServerCache ?? (g.__rosterServerCache = new Map<string, ServerCacheEntry>());
const inFlightStore =
  g.__rosterServerInFlight ??
  (g.__rosterServerInFlight = new Map<string, Promise<unknown>>());

const DOMAIN_PREFIXES: Record<Exclude<ServerCacheDomain, "all">, string[]> = {
  overview: ["overview:"],
  roster: ["roster:", "insights:"],
  employees: ["employees:", "bandwidth:", "overview:", "roster:", "brands:", "insights:"],
  pods: ["pods:", "employees:", "brands:", "overview:", "roster:"],
  processes: ["processes:", "employees:", "brands:", "overview:", "roster:"],
  brands: ["brands:", "bandwidth:", "overview:", "roster:", "insights:"],
  bandwidth: ["bandwidth:"],
  insights: ["insights:"],
  leaves: ["leaves:", "overview:", "roster:", "employees:", "bandwidth:", "compOffs:"],
  compOffs: ["compOffs:", "leaves:", "overview:"],
  holidays: ["holidays:", "overview:", "roster:", "insights:"],
  history: ["history:", "overview:"],
};

function pruneIfNeeded() {
  if (cacheStore.size < MAX_ENTRIES) return;
  const now = Date.now();
  for (const [k, entry] of cacheStore.entries()) {
    if (entry.expiresAt <= now) {
      cacheStore.delete(k);
    }
  }
  while (cacheStore.size >= MAX_ENTRIES) {
    const oldestKey = cacheStore.keys().next().value;
    if (!oldestKey) break;
    cacheStore.delete(oldestKey);
  }
}

export async function withServerCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const existing = cacheStore.get(key);
  if (existing && existing.expiresAt > Date.now()) {
    return existing.data as T;
  }

  const pending = inFlightStore.get(key);
  if (pending) {
    return pending as Promise<T>;
  }

  const promise = (async () => {
    try {
      const data = await loader();
      pruneIfNeeded();
      cacheStore.set(key, {
        data,
        expiresAt: Date.now() + ttlMs,
      });
      return data;
    } finally {
      inFlightStore.delete(key);
    }
  })();

  inFlightStore.set(key, promise);
  return promise;
}

export function invalidateServerCache(domains: ServerCacheDomain[] = ["all"]): void {
  if (domains.includes("all")) {
    cacheStore.clear();
    return;
  }
  const prefixes = domains.flatMap(
    (d) => DOMAIN_PREFIXES[d as Exclude<ServerCacheDomain, "all">] ?? []
  );
  if (prefixes.length === 0) return;

  for (const key of cacheStore.keys()) {
    if (prefixes.some((p) => key.startsWith(p))) {
      cacheStore.delete(key);
    }
  }
}
