import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAllCacheForTests,
  fetchCached,
  getCached,
  invalidateCacheDomains,
  setCached,
  subscribeCache,
} from "../clientCache";
import { invalidateServerCache, withServerCache } from "../serverCache";
import {
  buildDateMetaMap,
  pushToMultiMap,
  summarizeEmployeeDayAssignments,
} from "../rosterLookups";
import { getMonthDates } from "../scheduler/calendar";

describe("clientCache", () => {
  beforeEach(() => {
    clearAllCacheForTests();
    vi.useRealTimers();
  });

  it("deduplicates concurrent in-flight requests to the same cache key", async () => {
    let calls = 0;
    const fetcher = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return { total: 32 };
    };

    const [a, b, c] = await Promise.all([
      fetchCached("overview:2026-12", fetcher),
      fetchCached("overview:2026-12", fetcher),
      fetchCached("overview:2026-12", fetcher),
    ]);

    expect(calls).toBe(1);
    expect(a).toEqual({ total: 32 });
    expect(b).toEqual({ total: 32 });
    expect(c).toEqual({ total: 32 });
  });

  it("returns cached data immediately and revalidates in background when stale", async () => {
    vi.useFakeTimers();
    let version = 1;
    const fetcher = vi.fn(async () => ({ v: version }));

    const first = await fetchCached("roster:2026-12:full", fetcher, {
      staleAfterMs: 1000,
    });
    expect(first).toEqual({ v: 1 });
    expect(fetcher).toHaveBeenCalledTimes(1);

    // Advance past stale threshold
    vi.advanceTimersByTime(1500);
    version = 2;
    const onBg = vi.fn();
    const immediateStale = await fetchCached("roster:2026-12:full", fetcher, {
      staleAfterMs: 1000,
      onBackgroundUpdate: onBg,
    });

    // Returns cached v1 right away while background fetch resolves to v2
    expect(immediateStale).toEqual({ v: 1 });
    await vi.waitFor(() => {
      expect(onBg).toHaveBeenCalledWith({ v: 2 });
    });
    expect(getCached("roster:2026-12:full")).toEqual({ v: 2 });
  });

  it("invalidates scoped domains without wiping unrelated metadata caches", () => {
    setCached("roster:2026-12:full", { exists: true });
    setCached("rosterSummary:2026-12", { exists: true });
    setCached("suggestions:2026-12:bp1:2026-12-19", { candidates: [] });
    setCached("employees:minimal", [{ id: "e1" }]);
    setCached("pods:all", [{ id: "p1" }]);

    invalidateCacheDomains(["roster"]);

    expect(getCached("roster:2026-12:full")).toBeUndefined();
    expect(getCached("rosterSummary:2026-12")).toBeUndefined();
    expect(getCached("suggestions:2026-12:bp1:2026-12-19")).toBeUndefined();
    expect(getCached("employees:minimal")).toEqual([{ id: "e1" }]);
    expect(getCached("pods:all")).toEqual([{ id: "p1" }]);
  });

  it("caches and invalidates server-side data cleanly with in-flight deduplication", async () => {
    invalidateServerCache(["all"]);
    let dbCalls = 0;
    const loader = async () => {
      dbCalls += 1;
      await new Promise((r) => setTimeout(r, 10));
      return { count: 32 };
    };

    const [a, b] = await Promise.all([
      withServerCache("employees:minimal", 30_000, loader),
      withServerCache("employees:minimal", 30_000, loader),
    ]);
    expect(dbCalls).toBe(1);
    expect(a).toEqual({ count: 32 });
    expect(b).toEqual({ count: 32 });

    const c = await withServerCache("employees:minimal", 30_000, loader);
    expect(dbCalls).toBe(1);
    expect(c).toEqual({ count: 32 });

    invalidateServerCache(["employees"]);
    await withServerCache("employees:minimal", 30_000, loader);
    expect(dbCalls).toBe(2);
  });

  it("notifies cache subscribers when shared key updates", () => {
    const listener = vi.fn();
    const unsub = subscribeCache("overview:2026-12", listener);

    setCached("overview:2026-12", { monthGapsCount: 3 });
    expect(listener).toHaveBeenCalledWith({ monthGapsCount: 3 });

    unsub();
    setCached("overview:2026-12", { monthGapsCount: 0 });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("rosterLookups", () => {
  it("groups items with pushToMultiMap in place", () => {
    const map = new Map<string, string[]>();
    pushToMultiMap(map, "e1::2026-12-01", "bp1");
    pushToMultiMap(map, "e1::2026-12-01", "bp2");
    pushToMultiMap(map, "e2::2026-12-01", "bp3");

    expect(map.get("e1::2026-12-01")).toEqual(["bp1", "bp2"]);
    expect(map.get("e2::2026-12-01")).toEqual(["bp3"]);
  });

  it("precomputes date metadata and summarizes cell assignments in O(k)", () => {
    const dates = getMonthDates(2026, 12);
    const holidays = new Map([
      ["2026-12-25", { date: "2026-12-25", name: "Christmas Day", isOptional: false }],
    ]);
    const dateMeta = buildDateMetaMap(dates, holidays, "2026-12-19");

    expect(dateMeta.get("2026-12-19")?.isToday).toBe(true);
    expect(dateMeta.get("2026-12-19")?.isWeekend).toBe(true); // Saturday
    expect(dateMeta.get("2026-12-25")?.holiday?.name).toBe("Christmas Day");
    expect(dateMeta.get("2026-12-21")?.isWeekend).toBe(false); // Monday

    const bpMap = new Map([
      [
        "bp1",
        {
          id: "bp1",
          workloadWeight: 2,
          processName: "Customer Support",
          brandName: "GlowSkin Botanics",
        },
      ],
      [
        "bp2",
        {
          id: "bp2",
          workloadWeight: 1,
          processName: "NDR",
          brandName: "GlowSkin Botanics",
        },
      ],
    ]);

    const summary = summarizeEmployeeDayAssignments(["bp1", "bp2"], bpMap);
    expect(summary.totalUnits).toBe(3);
    expect(summary.labelText).toBe(
      "Customer Support at GlowSkin Botanics, NDR at GlowSkin Botanics"
    );
  });
});
