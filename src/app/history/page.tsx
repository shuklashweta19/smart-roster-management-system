"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { History, Clock, RotateCcw, X } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";

interface HistoryEntry {
  id: string;
  actorRole: string;
  actorName: string;
  actionType: string;
  entityType: string | null;
  summary: string;
  reason: string | null;
  affectedDates: string[];
  beforeSnapshot: unknown;
  isUndone: boolean;
  undoneAt: string | null;
  createdAt: string;
  rosterMonth: { monthKey: string; status: string } | null;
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

export default function HistoryPage() {
  const { viewMode } = useViewMode();
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [monthFilter, setMonthFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async (month: string) => {
    setError(null);
    try {
      const query = month ? `?month=${encodeURIComponent(month)}` : "";
      const res = await fetch(`/api/history${query}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not load history.");
      setEntries(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const query = monthFilter ? `?month=${encodeURIComponent(monthFilter)}` : "";
    fetch(`/api/history${query}`)
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        if (Array.isArray(json)) {
          setEntries(json);
        } else {
          setError(json.error ?? "Could not load history.");
        }
      })
      .catch(() => {
        if (active) setError("Could not reach history service.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [monthFilter]);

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
      setFeedback(
        `Change undone and ${json.monthKey} re-checked (${json.totalConflicts} item(s) need attention).`
      );
      await loadHistory(monthFilter);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not undo change.");
    } finally {
      setUndoingId(null);
    }
  };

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
            <input
              id="history-month"
              type="month"
              aria-label="Filter month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-[13px] font-semibold text-white"
            />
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
          {entries.map((entry) => {
            const isReversible =
              viewMode === "MANAGER" &&
              Boolean(entry.beforeSnapshot) &&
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
                <p className="mt-2.5 text-sm font-bold text-zinc-900">{entry.summary}</p>
                {entry.reason && (
                  <p className="mt-1 text-xs text-zinc-600">
                    Reason: {entry.reason}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
