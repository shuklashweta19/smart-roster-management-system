"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Play, RefreshCw, AlertTriangle, UserCheck, X } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { HandoverCard, HandoverBrandData } from "@/components/HandoverCard";
import { useViewMode } from "@/components/ViewModeContext";
import { formatDateISO } from "@/lib/validators";

interface ConflictItem {
  id?: string;
  date: string;
  conflictType: string;
  severity: "GAP" | "AT_RISK" | "INFO";
  brandProcessId?: string | null;
  employeeId?: string | null;
  title: string;
  explanation: string;
  brandProcess?: {
    id: string;
    brand: { name: string };
    process: { code: string; name: string };
  } | null;
  employee?: { id: string; name: string } | null;
}

interface RosterSummary {
  exists: boolean;
  monthKey?: string;
  roster?: {
    id: string;
    monthKey: string;
    status: "DRAFT" | "PUBLISHED";
    generatedAt: string | null;
    conflicts: ConflictItem[];
    _count: {
      dayStatuses: number;
      brandAssignments: number;
      conflicts: number;
    };
  };
}

interface SuggestionItem {
  employeeId: string;
  employeeName: string;
  score: number;
  currentLoad: number;
  projectedLoad: number;
  dailyWorkloadLimit: number;
  currentStatus: string;
  requiresWoSwap: boolean;
  reasons: string[];
}

export default function ConflictsPage() {
  const { viewMode, selectedEmployeeId } = useViewMode();
  const [monthKey, setMonthKey] = useState("2026-12");
  const [data, setData] = useState<RosterSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<"ALL" | "GAP" | "AT_RISK" | "INFO">("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");

  // Ranked Replacement Drawer State
  const [coverModal, setCoverModal] = useState<{
    conflict: ConflictItem;
    dateStr: string;
    brandProcessId: string;
    suggestions: SuggestionItem[];
    handover: HandoverBrandData | null;
    loading: boolean;
    applyingId: string | null;
  } | null>(null);

  const loadRosterSummary = useCallback(async (targetMonth: string) => {
    setError(null);
    try {
      const res = await fetch(`/api/roster?month=${encodeURIComponent(targetMonth)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to load conflicts.");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load conflicts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/roster?month=${encodeURIComponent(monthKey)}`)
      .then((r) => r.json())
      .then((json) => {
        if (active) setData(json);
      })
      .catch(() => {
        if (active) setError("Could not load roster conflicts.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [monthKey]);

  const handleGenerate = async () => {
    setRunning(true);
    setError(null);
    try {
      const [yStr, mStr] = monthKey.split("-");
      const res = await fetch("/api/roster/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: viewMode === "MANAGER" ? "Manager" : "Employee",
          year: Number(yStr),
          month: Number(mStr),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Generation failed.");
      await loadRosterSummary(monthKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed.");
    } finally {
      setRunning(false);
    }
  };

  const handleRevalidate = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/roster/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthKey }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Validation failed.");
      await loadRosterSummary(monthKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Validation failed.");
    } finally {
      setRunning(false);
    }
  };

  const openFindCover = async (c: ConflictItem) => {
    const bpId = c.brandProcessId ?? c.brandProcess?.id;
    if (!bpId) return;
    const dateStr = formatDateISO(c.date);

    setCoverModal({
      conflict: c,
      dateStr,
      brandProcessId: bpId,
      suggestions: [],
      handover: null,
      loading: true,
      applyingId: null,
    });

    try {
      const res = await fetch(
        `/api/roster/suggestions?month=${encodeURIComponent(monthKey)}&brandProcessId=${encodeURIComponent(bpId)}&date=${encodeURIComponent(dateStr)}`
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to fetch suggestions.");
      const h = json.brandProcess?.handover;
      setCoverModal((prev) =>
        prev
          ? {
              ...prev,
              loading: false,
              suggestions: json.candidates ?? [],
              handover: h
                ? {
                    id: h.brandId,
                    name: h.brandName,
                    contactName: h.contactName,
                    contactChannel: h.contactChannel,
                    handoverTasks: h.handoverTasks,
                    pendingItems: h.pendingItems,
                    notes: h.notes,
                  }
                : null,
            }
          : null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load suggestions.");
      setCoverModal(null);
    }
  };

  const applyCover = async (replacementEmployeeId: string) => {
    if (!coverModal) return;
    setCoverModal((prev) =>
      prev ? { ...prev, applyingId: replacementEmployeeId } : null
    );
    setError(null);
    try {
      const removeEmpId =
        coverModal.conflict.conflictType === "LEAVE_CLASH"
          ? coverModal.conflict.employeeId ?? null
          : null;

      const res = await fetch("/api/roster/replace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: "Manager",
          actorName: "Operations Manager",
          monthKey,
          brandProcessId: coverModal.brandProcessId,
          date: coverModal.dateStr,
          replacementEmployeeId,
          removeEmployeeId: removeEmpId,
          reason: `Resolved ${coverModal.conflict.conflictType}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to apply cover.");
      setCoverModal(null);
      await loadRosterSummary(monthKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to apply cover.");
      setCoverModal((prev) => (prev ? { ...prev, applyingId: null } : null));
    }
  };

  const rawConflicts = data?.roster?.conflicts ?? [];
  const scopedConflicts =
    viewMode === "EMPLOYEE" && selectedEmployeeId
      ? rawConflicts.filter((c) => c.employee?.id === selectedEmployeeId)
      : rawConflicts;

  const filteredConflicts = scopedConflicts.filter((c) => {
    if (severityFilter !== "ALL" && c.severity !== severityFilter) return false;
    if (typeFilter !== "ALL" && c.conflictType !== typeFilter) return false;
    return true;
  });

  const gapCount = scopedConflicts.filter((c) => c.severity === "GAP").length;
  const riskCount = scopedConflicts.filter((c) => c.severity === "AT_RISK").length;
  const infoCount = scopedConflicts.filter((c) => c.severity === "INFO").length;
  const conflictTypes = Array.from(new Set(scopedConflicts.map((c) => c.conflictType)));
  const isPublished = data?.roster?.status === "PUBLISHED";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Conflicts &amp; Ranked Cover Suggestions
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Plain-English conflict explanations with ranked replacement recommendations and one-click apply.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div>
            <label htmlFor="conflict-month" className="visually-hidden">
              Select Month
            </label>
            <input
              id="conflict-month"
              type="month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
            />
          </div>

          {viewMode === "MANAGER" && (
            <>
              <button
                type="button"
                disabled={running || isPublished}
                onClick={handleGenerate}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#111111] px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                {running ? "Running..." : "Generate Roster & Detect"}
              </button>
              {data?.exists && (
                <button
                  type="button"
                  disabled={running}
                  onClick={handleRevalidate}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Re-Validate
                </button>
              )}
            </>
          )}
        </div>
      </div>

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
          Loading roster diagnostics...
        </div>
      ) : !data?.exists ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-600" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            No roster generated yet for {monthKey}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Click <strong>Generate Roster &amp; Detect</strong> to run the deterministic scheduler and inspect all coverage gaps, risks, and rule checks.
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Assignments Generated
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {data.roster?._count.brandAssignments ?? 0}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                State: {data.roster?.status ?? "DRAFT"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Hard Gaps
              </p>
              <p className="mt-1 text-2xl font-bold text-red-700">{gapCount}</p>
              <div className="mt-1">
                <StatusBadge
                  status={gapCount > 0 ? "gap" : "covered"}
                  label={gapCount > 0 ? "Needs Cover" : "Zero Gaps"}
                />
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Backup Risks
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-700">{riskCount}</p>
              <div className="mt-1">
                <StatusBadge
                  status={riskCount > 0 ? "at_risk" : "covered"}
                  label={riskCount > 0 ? "No Backup" : "Backed Up"}
                />
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Soft Preferences Overridden
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-800">{infoCount}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                Coverage prioritized over off preference
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label htmlFor="sev-filter" className="visually-hidden">
                Filter by severity
              </label>
              <select
                id="sev-filter"
                value={severityFilter}
                onChange={(e) =>
                  setSeverityFilter(e.target.value as "ALL" | "GAP" | "AT_RISK" | "INFO")
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ALL">All Severities ({scopedConflicts.length})</option>
                <option value="GAP">Gaps Only ({gapCount})</option>
                <option value="AT_RISK">At Risk Only ({riskCount})</option>
                <option value="INFO">Preferences / Info ({infoCount})</option>
              </select>
            </div>

            <div>
              <label htmlFor="type-filter" className="visually-hidden">
                Filter by conflict type
              </label>
              <select
                id="type-filter"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ALL">All Conflict Types</option>
                {conflictTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredConflicts.length === 0 ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center text-sm text-emerald-900">
              No conflicts match your filter for {monthKey}.
            </div>
          ) : (
            <ul className="space-y-3">
              {filteredConflicts.map((c, idx) => {
                const badgeKind =
                  c.severity === "GAP"
                    ? "gap"
                    : c.severity === "AT_RISK"
                      ? "at_risk"
                      : "info";
                const canSuggestCover =
                  viewMode === "MANAGER" &&
                  !isPublished &&
                  Boolean(c.brandProcessId ?? c.brandProcess?.id) &&
                  (c.conflictType === "NO_ONE_AVAILABLE" ||
                    c.conflictType === "UNDERSTAFFED" ||
                    c.conflictType === "LEAVE_CLASH");

                return (
                  <li
                    key={c.id ?? `${c.date}-${c.conflictType}-${idx}`}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={badgeKind} label={c.conflictType} />
                        <span className="text-xs font-semibold text-slate-500">
                          {formatDateISO(c.date)}
                        </span>
                        <h2 className="text-sm font-semibold text-slate-900">
                          {c.title}
                        </h2>
                      </div>
                      <div className="flex items-center gap-2">
                        {c.brandProcess && (
                          <span className="rounded bg-teal-50 px-2 py-0.5 text-xs font-medium text-[#065F46]">
                            {c.brandProcess.brand.name} · {c.brandProcess.process.code}
                          </span>
                        )}
                        {canSuggestCover && (
                          <button
                            type="button"
                            onClick={() => openFindCover(c)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#111111] px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-800"
                          >
                            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            Find Cover
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="mt-2 text-sm text-slate-700">{c.explanation}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {/* Ranked Cover Suggestions Modal */}
      {coverModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cover-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 id="cover-modal-title" className="text-lg font-semibold text-slate-900">
                  Ranked Replacement Suggestions
                </h2>
                <p className="text-xs text-slate-500">
                  {coverModal.conflict.title} · {coverModal.dateStr}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCoverModal(null)}
                aria-label="Close modal"
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {coverModal.loading ? (
              <p className="py-6 text-center text-sm text-slate-500">
                Scoring eligible qualified replacements...
              </p>
            ) : coverModal.suggestions.length === 0 ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
                No qualified employee has spare daily workload capacity and a valid weekly off on {coverModal.dateStr}.
              </div>
            ) : (
              <ul className="space-y-2.5">
                {coverModal.suggestions.slice(0, 6).map((s, idx) => (
                  <li
                    key={s.employeeId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-teal-50 px-1.5 py-0.5 text-xs font-bold text-[#065F46]">
                          #{idx + 1}
                        </span>
                        <span className="text-sm font-semibold text-slate-900">
                          {s.employeeName}
                        </span>
                        <span className="text-xs text-slate-500">
                          Score {s.score} · Load {s.projectedLoad}/{s.dailyWorkloadLimit}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {s.reasons.join(" · ")}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={coverModal.applyingId !== null}
                      onClick={() => applyCover(s.employeeId)}
                      className="rounded-lg bg-[#111111] px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                    >
                      {coverModal.applyingId === s.employeeId
                        ? "Applying..."
                        : "Apply Cover"}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {coverModal.handover && (
              <HandoverCard
                brand={coverModal.handover}
                processesLabel={coverModal.conflict.brandProcess?.process.code}
                canEdit={true}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
