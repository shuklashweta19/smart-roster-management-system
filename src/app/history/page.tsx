"use client";

import React, { useCallback, useEffect, useState } from "react";
import { History, Clock, RotateCcw, X } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { useViewMode } from "@/components/ViewModeContext";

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
      if (!res.ok) throw new Error(json.error ?? "Failed to load change history.");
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
          setError(json.error ?? "Failed to load change history.");
        }
      })
      .catch(() => {
        if (active) setError("Could not reach /api/history.");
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
      if (!res.ok) throw new Error(json.error ?? "Undo failed.");
      setFeedback(
        `Change undone and ${json.monthKey} re-validated (${json.totalConflicts} active issue(s)).`
      );
      await loadHistory(monthFilter);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Undo failed.");
    } finally {
      setUndoingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Change History &amp; Transactional Undo
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Full audit trail (who, what, when, why) with one-click transactional Undo and automatic roster re-validation.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="history-month" className="text-xs font-medium text-slate-600">
            Filter month:
          </label>
          <input
            id="history-month"
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          />
          {monthFilter && (
            <button
              type="button"
              onClick={() => setMonthFilter("")}
              className="text-xs font-medium text-[#065F46] hover:underline"
            >
              All
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="rounded p-1 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="rounded p-1 hover:bg-red-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading audit history...
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <History className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            No history entries yet
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Generate or edit a roster to see a complete timeline of changes here.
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
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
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
                      label={entry.actionType}
                    />
                    {entry.isUndone && (
                      <StatusBadge status="info" label="Undone" />
                    )}
                    {entry.rosterMonth && (
                      <span className="rounded bg-teal-50 px-2 py-0.5 text-xs font-semibold text-[#065F46]">
                        {entry.rosterMonth.monthKey}
                      </span>
                    )}
                    <span className="text-xs font-medium text-slate-700">
                      {entry.actorName} ({entry.actorRole})
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <time
                      dateTime={entry.createdAt}
                      className="inline-flex items-center gap-1 text-xs text-slate-500"
                    >
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {new Date(entry.createdAt).toLocaleString()}
                    </time>
                    {isReversible && (
                      <button
                        type="button"
                        disabled={undoingId !== null}
                        onClick={() => handleUndo(entry.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        {undoingId === entry.id ? "Undoing..." : "Undo"}
                      </button>
                    )}
                  </div>
                </div>

                <p className="mt-2 text-sm font-medium text-slate-900">
                  {entry.summary}
                </p>

                {entry.reason && (
                  <p className="mt-1 text-xs text-slate-600">
                    <strong>Why:</strong> {entry.reason}
                  </p>
                )}

                {entry.affectedDates.length > 0 && (
                  <p className="mt-1 text-xs text-slate-500">
                    <strong>Affected date(s):</strong>{" "}
                    {entry.affectedDates.length > 5
                      ? `${entry.affectedDates[0]} .. ${
                          entry.affectedDates[entry.affectedDates.length - 1]
                        } (${entry.affectedDates.length} days)`
                      : entry.affectedDates.join(", ")}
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
