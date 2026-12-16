"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { History, Clock, RotateCcw, X, ChevronDown, ChevronRight, Layers } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { formatHumanText } from "@/lib/humanText";
import {
  fetchJsonCached,
  getCached,
  invalidateCacheDomains,
} from "@/lib/clientCache";

interface HistoryEntry {
  id: string;
  actorRole: string;
  actorName: string;
  actionType: string;
  entityType: string | null;
  summary: string;
  reason: string | null;
  affectedDates: string[];
  hasUndoSnapshot?: boolean;
  beforeSnapshot?: unknown;
  isUndone: boolean;
  undoneAt: string | null;
  createdAt: string;
  rosterMonth: { monthKey: string; status: string } | null;
}

interface PaginatedHistoryResponse {
  entries: HistoryEntry[];
  hasMore: boolean;
}

function humanActionLabel(type: string) {
  switch (type) {
    case "GENERATE_ROSTER":
      return "Schedule built";
    case "MANUAL_EDIT":
      return "Shift edited";
    case "PUBLISH_ROSTER":
      return "Schedule published";
    case "REOPEN_DRAFT":
      return "Reopened as draft";
    case "SICK_DAY":
      return "Sick day cover";
    case "REPLACE_ASSIGNMENT":
      return "Cover assigned";
    case "TARGETED_REPAIR":
      return "Auto-repaired dates";
    case "BRAND_CREATED":
      return "Brand added";
    case "BRAND_ALLOCATION":
      return "Brand assigned";
    default:
      return "Change saved";
  }
}

function formatMonthOption(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return ym;
  const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${label} (${ym})`;
}

export default function HistoryPage() {
  const { viewMode, selectedMonth } = useViewMode();
  const [monthFilter, setMonthFilter] = useState("");
  const historyCacheKey = `history:${monthFilter || "all"}:30`;
  const [entries, setEntries] = useState<HistoryEntry[]>(
    () => getCached<PaginatedHistoryResponse>(historyCacheKey)?.entries ?? []
  );
  const [hasMore, setHasMore] = useState(
    () => getCached<PaginatedHistoryResponse>(historyCacheKey)?.hasMore ?? false
  );
  const [loadingMore, setLoadingMore] = useState(false);
  const [knownMonths, setKnownMonths] = useState<string[]>([]);
  const [expandedBuildGroups, setExpandedBuildGroups] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(
    () => !getCached<PaginatedHistoryResponse>(historyCacheKey)
  );
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async (month: string, forceRefresh = false) => {
    setError(null);
    const key = `history:${month || "all"}:30`;
    const cached = !forceRefresh
      ? getCached<PaginatedHistoryResponse>(key)
      : undefined;
    if (cached) {
      setEntries(cached.entries);
      setHasMore(cached.hasMore);
      setLoading(false);
    } else {
      setLoading(true);
    }

    try {
      const qs = new URLSearchParams({ paginated: "1", limit: "30", offset: "0" });
      if (month) qs.set("month", month);
      const json = await fetchJsonCached<PaginatedHistoryResponse>(
        `/api/history?${qs.toString()}`,
        {
          key,
          staleAfterMs: 120_000,
          forceRefresh,
          onBackgroundUpdate: (updated) => {
            setEntries(updated.entries);
            setHasMore(updated.hasMore);
          },
        }
      );
      setEntries(json.entries);
      setHasMore(json.hasMore);
      const discovered = json.entries
        .map((e) => e.rosterMonth?.monthKey)
        .filter((v): v is string => Boolean(v));
      if (discovered.length > 0) {
        setKnownMonths((prev) =>
          Array.from(new Set([...prev, ...discovered])).sort().reverse()
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load history.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMoreHistory = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const qs = new URLSearchParams({
        paginated: "1",
        limit: "30",
        offset: String(entries.length),
      });
      if (monthFilter) qs.set("month", monthFilter);
      const res = await fetch(`/api/history?${qs.toString()}`);
      const json = (await res.json()) as PaginatedHistoryResponse & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not load older entries.");
      setEntries((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const next = json.entries.filter((item) => !seen.has(item.id));
        return [...prev, ...next];
      });
      setHasMore(Boolean(json.hasMore));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load older entries.");
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadHistory(monthFilter, false);
    });
    return () => {
      active = false;
    };
  }, [monthFilter, loadHistory]);

  const handleUndo = async (id: string) => {
    setUndoingId(id);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/history/${id}/undo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: viewMode === "MANAGER" ? "Manager" : "Employee",
          actorName: "Operations Manager",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not undo change.");
      const count = Number(json.toFixCount ?? json.totalConflicts ?? 0);
      const notes = Number(json.notesCount ?? 0);
      setFeedback(
        `Change undone and ${json.monthKey} re-checked (${count} to fix${
          notes > 0 ? `, ${notes} ${notes === 1 ? "note" : "notes"}` : ""
        }).`
      );
      invalidateCacheDomains(["all"]);
      await loadHistory(monthFilter, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not undo change.");
    } finally {
      setUndoingId(null);
    }
  };

  const monthOptions = useMemo(
    () =>
      Array.from(new Set([selectedMonth, ...knownMonths].filter(Boolean)))
        .sort()
        .reverse(),
    [selectedMonth, knownMonths]
  );

  // Group repeated older "Schedule built" (GENERATE_ROSTER) runs cleanly while keeping the newest one visible
  const timelineBlocks = useMemo(() => {
    const seenLatestBuildMonths = new Set<string>();
    const blocks: Array<
      | { type: "single"; entry: HistoryEntry }
      | { type: "build_group"; id: string; monthKey: string; items: HistoryEntry[] }
    > = [];

    for (const entry of entries) {
      if (entry.actionType === "GENERATE_ROSTER") {
        const mKey = entry.rosterMonth?.monthKey ?? "Schedule";
        if (!seenLatestBuildMonths.has(mKey)) {
          seenLatestBuildMonths.add(mKey);
          blocks.push({ type: "single", entry });
        } else {
          const prev = blocks[blocks.length - 1];
          if (prev && prev.type === "build_group" && prev.monthKey === mKey) {
            prev.items.push(entry);
          } else {
            blocks.push({
              type: "build_group",
              id: `grp-${entry.id}`,
              monthKey: mKey,
              items: [entry],
            });
          }
        }
      } else {
        blocks.push({ type: "single", entry });
      }
    }
    return blocks;
  }, [entries]);

  const latestReversible = entries.find(
    (entry) =>
      viewMode === "MANAGER" && Boolean(entry.beforeSnapshot) && !entry.isUndone
  );

  if (viewMode === "EMPLOYEE") {
    return (
      <div className="surface-card p-8 text-center space-y-4">
        <PageHeaderConfig
          title="History"
          subtitle="Change history and undo tools are for Managers."
          helpAnchor="roster"
        />
        <History className="mx-auto h-8 w-8 text-[var(--text-muted)]" aria-hidden="true" />
        <p className="text-[15px] text-[var(--text-muted)]">
          Open My Schedule to view your monthly shifts and assigned brands.
        </p>
        <Link
          href="/roster"
          className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 py-2.5 text-[14px] font-bold text-[var(--accent-primary-text)]"
        >
          Open My Schedule
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeaderConfig
        title="History"
        subtitle="See who changed what, when and why — with safe one-click undo."
        helpAnchor="history"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {latestReversible && (
              <button
                type="button"
                disabled={undoingId === latestReversible.id}
                onClick={() => handleUndo(latestReversible.id)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[13px] font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {undoingId === latestReversible.id ? "Undoing..." : "Undo last change"}
              </button>
            )}
            <label htmlFor="history-month" className="visually-hidden">
              Filter by month
            </label>
            <select
              id="history-month"
              aria-label="Filter by month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="rounded-full border border-white/20 bg-white/10 px-4 py-2 text-[13px] font-semibold text-white [&>option]:text-zinc-900"
            >
              <option value="">Filter by month: All months</option>
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {formatMonthOption(m)}
                </option>
              ))}
            </select>
            {monthFilter && (
              <button
                type="button"
                onClick={() => setMonthFilter("")}
                className="rounded-full bg-white/15 px-3 py-2 text-[13px] font-semibold text-white hover:bg-white/25"
              >
                Show all
              </button>
            )}
          </div>
        }
      />

      {feedback && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-[var(--status-covered-bg)] px-4 py-3 text-sm font-medium text-[var(--status-covered-text)]">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="rounded-full p-1 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-2xl border border-red-200 bg-[var(--status-gap-bg)] px-4 py-3 text-sm text-[var(--status-gap-text)]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="rounded-full p-1 hover:bg-red-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-8 text-center text-sm text-zinc-500">
          Loading history...
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-10 text-center">
          <History className="mx-auto h-8 w-8 text-zinc-400" aria-hidden="true" />
          <h2 className="mt-3 text-base font-bold text-zinc-900">
            No changes logged yet
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Build or edit a schedule to track every update here.
          </p>
        </div>
      ) : (
        <ol className="space-y-3">
          {timelineBlocks.map((block) => {
            if (block.type === "build_group") {
              const isOpen = Boolean(expandedBuildGroups[block.id]);
              return (
                <li
                  key={block.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-white/80 overflow-hidden"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setExpandedBuildGroups((prev) => ({
                        ...prev,
                        [block.id]: !prev[block.id],
                      }))
                    }
                    className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-[var(--accent-soft)]/50 transition-colors"
                  >
                    <div className="flex flex-wrap items-center gap-2.5 text-xs">
                      <Layers className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                      <span className="font-semibold text-[var(--text-primary)]">
                        {block.items.length} earlier schedule{" "}
                        {block.items.length === 1 ? "build" : "builds"}
                      </span>
                      <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--text-main)]">
                        {block.monthKey}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-muted)]">
                      {isOpen ? "Hide" : "Show"}
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
                      {block.items.map((entry) => (
                        <div key={entry.id} className="px-5 py-3.5 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[var(--text-muted)]">
                              {entry.actorName} ({entry.actorRole})
                            </span>
                            <span className="inline-flex items-center gap-1 text-zinc-500">
                              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                              {new Date(entry.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-zinc-900">
                            {formatHumanText(entry.summary)}
                          </p>
                          {entry.reason && (
                            <p className="text-xs text-zinc-600">
                              Reason: {formatHumanText(entry.reason)}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </li>
              );
            }

            const entry = block.entry;
            const isReversible =
              viewMode === "MANAGER" &&
              Boolean(entry.hasUndoSnapshot ?? entry.beforeSnapshot) &&
              !entry.isUndone;

            return (
              <li
                key={entry.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      status={
                        entry.isUndone
                          ? "info"
                          : entry.actionType === "PUBLISH_ROSTER"
                          ? "covered"
                          : entry.actionType === "MANUAL_EDIT" ||
                            entry.actionType === "SICK_DAY"
                          ? "at_risk"
                          : "info"
                      }
                      label={humanActionLabel(entry.actionType)}
                    />
                    {entry.isUndone && <StatusBadge status="info" label="Undone" />}
                    {entry.rosterMonth && (
                      <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-main)]">
                        {entry.rosterMonth.monthKey}
                      </span>
                    )}
                    <span className="text-xs font-semibold text-[var(--text-muted)]">
                      {entry.actorName} ({entry.actorRole})
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {isReversible && (
                      <button
                        type="button"
                        disabled={undoingId === entry.id}
                        onClick={() => handleUndo(entry.id)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-3.5 py-1 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        {undoingId === entry.id ? "Undoing..." : "Undo this change"}
                      </button>
                    )}
                    <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {new Date(entry.createdAt).toLocaleString()}
                    </span>
                  </div>
                </div>
                <p className="mt-2.5 text-sm font-bold text-zinc-900">
                  {formatHumanText(entry.summary)}
                </p>
                {entry.reason && (
                  <p className="mt-1 text-xs text-zinc-600">
                    Reason: {formatHumanText(entry.reason)}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {!loading && hasMore && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadMoreHistory()}
            className="rounded-full border border-[var(--border-subtle)] bg-white px-5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
          >
            {loadingMore ? "Loading..." : "Load more history"}
          </button>
        </div>
      )}
    </div>
  );
}
