"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Play, RefreshCw, AlertTriangle, UserCheck, CheckCircle2 } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { HandoverCard, HandoverBrandData } from "@/components/HandoverCard";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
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

function humanConflictLabel(type: string) {
  switch (type) {
    case "NO_ONE_AVAILABLE":
      return "Nobody covering";
    case "UNDERSTAFFED":
      return "Needs one more person";
    case "EXCESS_WORKLOAD":
      return "Over daily workload limit";
    case "LEAVE_CLASH":
      return "Away on approved leave";
    case "WEEKLY_OFF_VIOLATION":
      return "Needs a weekly rest day";
    case "PREFERENCE_BROKEN":
      return "Scheduled on preferred day off";
    case "NO_BACKUP_RISK":
      return "Only one person trained";
    default:
      return "Needs attention";
  }
}

export default function ConflictsPage() {
  const { viewMode, selectedEmployeeId, selectedMonth } = useViewMode();
  const [monthKey, setMonthKey] = useState(selectedMonth || "2026-12");
  const [data, setData] = useState<RosterSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<"ALL" | "GAP" | "AT_RISK" | "INFO">(
    "ALL"
  );
  const [selectedIdx, setSelectedIdx] = useState<number>(0);

  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [handover, setHandover] = useState<HandoverBrandData | null>(null);
  const [loadingCover, setLoadingCover] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);

  const loadRosterSummary = useCallback(async (targetMonth: string) => {
    setError(null);
    try {
      const res = await fetch(`/api/roster?month=${encodeURIComponent(targetMonth)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not load items.");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load items.");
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
        if (active) setError("Could not reach the schedule service.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [monthKey]);

  const rawConflicts = data?.roster?.conflicts ?? [];
  const scopedConflicts =
    viewMode === "EMPLOYEE" && selectedEmployeeId
      ? rawConflicts.filter((c) => c.employee?.id === selectedEmployeeId)
      : rawConflicts;

  const filtered = scopedConflicts.filter((c) => {
    if (severityFilter !== "ALL" && c.severity !== severityFilter) return false;
    return true;
  });

  const activeItem = filtered[selectedIdx] ?? filtered[0] ?? null;

  useEffect(() => {
    let active = true;
    (async () => {
      await Promise.resolve();
      if (!active) return;
      if (!activeItem) {
        setSuggestions([]);
        setHandover(null);
        return;
      }
      const bpId = activeItem.brandProcessId ?? activeItem.brandProcess?.id;
      if (!bpId) {
        setSuggestions([]);
        setHandover(null);
        return;
      }
      const dateStr = formatDateISO(activeItem.date);
      setLoadingCover(true);
      try {
        const res = await fetch(
          `/api/roster/suggestions?month=${encodeURIComponent(
            monthKey
          )}&brandProcessId=${encodeURIComponent(bpId)}&date=${encodeURIComponent(dateStr)}`
        );
        const json = await res.json();
        if (!active) return;
        setSuggestions(json.candidates ?? []);
        const h = json.brandProcess?.handover;
        setHandover(
          h
            ? {
                id: h.brandId,
                name: h.brandName,
                contactName: h.contactName,
                contactChannel: h.contactChannel,
                handoverTasks: h.handoverTasks,
                pendingItems: h.pendingItems,
                notes: h.notes,
              }
            : null
        );
      } finally {
        if (active) setLoadingCover(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeItem, monthKey]);

  const handleGenerate = async () => {
    setRunning(true);
    setError(null);
    setNotice(null);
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
      if (!res.ok) throw new Error(json.error ?? "Could not build schedule.");
      setNotice(
        Number(json.totalConflicts ?? 0) > 0
          ? `Schedule ready. ${json.totalConflicts} item(s) need your attention.`
          : "Schedule ready. Everything is covered."
      );
      await loadRosterSummary(monthKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build schedule.");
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
      if (!res.ok) throw new Error("Check failed.");
      await loadRosterSummary(monthKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check failed.");
    } finally {
      setRunning(false);
    }
  };

  const applyCover = async (replacementEmployeeId: string) => {
    if (!activeItem) return;
    const bpId = activeItem.brandProcessId ?? activeItem.brandProcess?.id;
    if (!bpId) return;
    setApplyingId(replacementEmployeeId);
    setError(null);
    try {
      const removeEmpId =
        activeItem.conflictType === "LEAVE_CLASH"
          ? activeItem.employeeId ?? null
          : null;
      const res = await fetch("/api/roster/replace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: "Manager",
          actorName: "Operations Manager",
          monthKey,
          brandProcessId: bpId,
          date: formatDateISO(activeItem.date),
          replacementEmployeeId,
          removeEmployeeId: removeEmpId,
          reason: `Assigned cover for ${humanConflictLabel(activeItem.conflictType)}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not assign cover.");
      setNotice("Cover assigned and schedule updated.");
      await loadRosterSummary(monthKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assign cover.");
    } finally {
      setApplyingId(null);
    }
  };

  const gapCount = scopedConflicts.filter((c) => c.severity === "GAP").length;
  const riskCount = scopedConflicts.filter((c) => c.severity === "AT_RISK").length;
  const infoCount = scopedConflicts.filter((c) => c.severity === "INFO").length;

  return (
    <div className="space-y-6">
      <PageHeaderConfig
        title="Needs attention"
        subtitle="Plain-English list of days with nobody covering, thin backup or rule clashes."
        helpAnchor="needs-attention"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              aria-label="Schedule month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white"
            />
            {viewMode === "MANAGER" && (
              <>
                <button
                  type="button"
                  disabled={running}
                  onClick={handleRevalidate}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh check
                </button>
                <button
                  type="button"
                  disabled={running}
                  onClick={handleGenerate}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90"
                >
                  <Play className="h-3.5 w-3.5" />
                  Build this month&apos;s schedule
                </button>
              </>
            )}
          </div>
        }
      />

      {notice && (
        <div className="rounded-2xl border border-emerald-200 bg-[var(--status-covered-bg)] px-4 py-3 text-sm font-medium text-[var(--status-covered-text)]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-2xl border border-red-200 bg-[var(--status-gap-bg)] px-4 py-3 text-sm text-[var(--status-gap-text)]">
          {error}
        </div>
      )}

      {/* 3 KPI Summary Cards */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="surface-card p-5">
          <p className="text-xs font-semibold text-[var(--text-muted)]">
            Nobody covering / urgent gaps
          </p>
          <p className="mt-2 text-3xl font-light text-[var(--status-gap)]">{gapCount}</p>
        </div>
        <div className="surface-card p-5">
          <p className="text-xs font-semibold text-[var(--text-muted)]">
            At risk (no named backup)
          </p>
          <p className="mt-2 text-3xl font-light text-[var(--status-risk)]">{riskCount}</p>
        </div>
        <div className="surface-card p-5">
          <p className="text-xs font-semibold text-[var(--text-muted)]">
            Soft preference notes
          </p>
          <p className="mt-2 text-3xl font-light text-[var(--text-main)]">{infoCount}</p>
        </div>
      </section>

      {/* Active Filter Pill Tabs */}
      <div className="surface-card p-2.5 flex flex-wrap items-center gap-2">
        {[
          { id: "ALL" as const, label: `All (${scopedConflicts.length})` },
          { id: "GAP" as const, label: `Urgent (${gapCount})` },
          { id: "AT_RISK" as const, label: `At risk (${riskCount})` },
          { id: "INFO" as const, label: `Notes (${infoCount})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setSeverityFilter(t.id);
              setSelectedIdx(0);
            }}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
              severityFilter === t.id
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                : "bg-[var(--accent-soft)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Split Layout: Left Dark Issue List + Right Slate-Blue Detail Panel */}
      {loading ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-muted)]">
          Checking schedule...
        </div>
      ) : !data?.exists ? (
        <div className="surface-card border-dashed p-10 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-[var(--status-risk)]" />
          <p className="mt-3 text-base font-medium text-[var(--text-main)]">
            No schedule built for {monthKey} yet
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Click <strong>Build this month&apos;s schedule</strong> above to scan for gaps.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface-card p-10 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-[var(--status-covered)]" />
          <p className="mt-3 text-base font-medium text-[var(--text-main)]">
            Nothing needs attention here
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            All filtered days are covered cleanly.
          </p>
        </div>
      ) : (
        <section className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Left Dark Issue List */}
          <div className="lg:col-span-5 panel-dark p-4 space-y-2.5 max-h-[700px] overflow-y-auto">
            <div className="px-1 pb-1 flex items-center justify-between text-xs text-[var(--text-on-dark-muted)]">
              <span>{filtered.length} item(s)</span>
              <span>Click one to review</span>
            </div>
            {filtered.map((item, idx) => {
              const isSelected = activeItem === item;
              return (
                <button
                  key={`${item.date}-${item.conflictType}-${idx}`}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className={`w-full text-left rounded-2xl border p-4 transition-all space-y-1.5 ${
                    isSelected
                      ? "border-[var(--accent-primary)] bg-white/12 ring-1 ring-[var(--accent-primary)]"
                      : "border-white/10 bg-white/5 hover:bg-white/10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge
                      status={
                        item.severity === "GAP"
                          ? "gap"
                          : item.severity === "AT_RISK"
                            ? "at_risk"
                            : "info"
                      }
                      label={humanConflictLabel(item.conflictType)}
                    />
                    <span className="text-xs font-semibold text-[var(--text-on-dark-muted)]">
                      {formatDateISO(item.date)}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-[var(--text-on-dark)]">
                    {item.brandProcess
                      ? `${item.brandProcess.brand.name} · ${item.brandProcess.process.code}`
                      : item.employee?.name ?? item.title}
                  </p>
                  <p className="text-xs text-[var(--text-on-dark-muted)] line-clamp-2">
                    {item.explanation}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Right Slate-Blue Detail & Cover Suggestions Panel */}
          <div className="lg:col-span-7 panel-slate p-6 space-y-5">
            {activeItem && (
              <>
                <div className="space-y-2 pb-4 border-b border-[var(--text-on-slate)]/15">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      status={
                        activeItem.severity === "GAP"
                          ? "gap"
                          : activeItem.severity === "AT_RISK"
                            ? "at_risk"
                            : "info"
                      }
                      label={humanConflictLabel(activeItem.conflictType)}
                    />
                    <span className="text-xs font-semibold text-[var(--text-on-slate)]">
                      {formatDateISO(activeItem.date)}
                    </span>
                  </div>
                  <h2 className="text-lg font-medium text-[var(--text-on-slate)]">
                    {activeItem.brandProcess
                      ? `${activeItem.brandProcess.brand.name} (${activeItem.brandProcess.process.name})`
                      : activeItem.employee?.name ?? activeItem.title}
                  </h2>
                  <p className="text-sm text-[var(--text-on-slate)]/90">
                    {activeItem.explanation}
                  </p>
                </div>

                {activeItem.brandProcessId || activeItem.brandProcess?.id ? (
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-on-slate)]">
                      Best people to cover this shift
                    </h3>
                    {loadingCover ? (
                      <p className="rounded-2xl bg-[var(--bg-card-solid)] p-4 text-xs text-[var(--text-muted)]">
                        Finding qualified team members...
                      </p>
                    ) : suggestions.length === 0 ? (
                      <p className="rounded-2xl bg-[var(--bg-card-solid)] p-4 text-xs text-[var(--text-main)]">
                        Everyone trained for this process is away or at full daily capacity.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {suggestions.slice(0, 5).map((s) => {
                          const freeUnder70 =
                            Math.round((s.currentLoad / Math.max(1, s.dailyWorkloadLimit)) * 100) <
                            70;
                          return (
                            <div
                              key={s.employeeId}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--bg-card-solid)] p-3.5 text-xs shadow-xs"
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-[var(--text-main)] text-sm">
                                    {s.employeeName}
                                  </span>
                                  {freeUnder70 && (
                                    <span className="rounded-full bg-[var(--status-covered-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-covered-text)]">
                                      Free to assign
                                    </span>
                                  )}
                                  <span className="text-[var(--text-muted)]">
                                    {s.currentLoad}/{s.dailyWorkloadLimit} → {s.projectedLoad}/
                                    {s.dailyWorkloadLimit} load
                                  </span>
                                </div>
                                <p className="text-[var(--text-muted)]">{s.reasons.join(" · ")}</p>
                              </div>

                              {viewMode === "MANAGER" && (
                                <button
                                  type="button"
                                  disabled={applyingId === s.employeeId}
                                  onClick={() => void applyCover(s.employeeId)}
                                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
                                >
                                  <UserCheck className="h-3.5 w-3.5" />
                                  {applyingId === s.employeeId ? "Assigning..." : "Assign cover"}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null}

                {handover && (
                  <HandoverCard
                    brand={handover}
                    canEdit={viewMode === "MANAGER"}
                    onUpdated={() => void loadRosterSummary(monthKey)}
                  />
                )}
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
