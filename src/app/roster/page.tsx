"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Play,
  RefreshCw,
  Lock,
  Unlock,
  AlertTriangle,
  Building2,
  Shield,
  Store,
  Layers,
  User,
  X,
  ArrowRight,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { EmployeeCalendar } from "@/components/EmployeeCalendar";
import {
  RosterKeyPopover,
  RosterStatusPill,
  ROSTER_STATUS_META,
} from "@/components/RosterStatusPill";
import {
  DayStatusCode,
  ModalBrandProcess,
  ModalConflict,
  ModalEmployee,
  RosterCellModal,
} from "@/components/RosterCellModal";
import { resolveBrandProcessDayRequirement } from "@/lib/scheduler/calendar";
import { DAY_NAMES } from "@/lib/types";
import type { SchedulerBrandProcess, SchedulerHoliday } from "@/lib/scheduler/types";

type RosterViewTab = "company" | "pod" | "brand" | "process" | "employee";

interface ApiRosterResponse {
  exists: boolean;
  monthKey?: string;
  roster?: {
    id: string;
    monthKey: string;
    status: "DRAFT" | "PUBLISHED";
    generatedAt: string | null;
    publishedAt: string | null;
    conflicts: ModalConflict[];
  };
  dates?: string[];
  dayStatuses?: Array<{
    employeeId: string;
    date: string;
    statusCode: DayStatusCode;
    isManualOverride: boolean;
    notes: string | null;
  }>;
  brandAssignments?: Array<{
    brandProcessId: string;
    employeeId: string;
    date: string;
    isReplacement: boolean;
    isManualOverride: boolean;
  }>;
  employees?: Array<{
    id: string;
    name: string;
    podId: string | null;
    pod: { id: string; name: string } | null;
    dailyWorkloadLimit: number;
    skills: Array<{ processId: string }>;
  }>;
  pods?: Array<{ id: string; name: string; leadId: string | null }>;
  processes?: Array<{ id: string; code: string; name: string }>;
  brands?: Array<{
    id: string;
    name: string;
    podId: string | null;
    pod: { id: string; name: string } | null;
    brandProcesses: Array<{
      id: string;
      brandId: string;
      processId: string;
      calendarType: "DAYS_365" | "DAILY_EXCEPT_HOLIDAYS" | "OFF_SUNDAYS_AND_HOLIDAYS";
      minStaff: number;
      workloadWeight: number;
      isActive: boolean;
      process: { id: string; code: string; name: string };
      overrides: Array<{
        date: string;
        isOpen: boolean;
        minStaffOverride: number | null;
        reason: string | null;
      }>;
      assignments: Array<{
        employeeId: string;
        assignmentType: "PRIMARY" | "BACKUP";
        priority: number;
      }>;
    }>;
  }>;
  holidays?: SchedulerHoliday[];
}

export default function RosterPage() {
  const { viewMode, selectedEmployeeId } = useViewMode();
  const [monthKey, setMonthKey] = useState("2026-12");
  const [viewTab, setViewTab] = useState<RosterViewTab>("company");
  const [podFilter, setPodFilter] = useState("ALL");
  const [brandFilter, setBrandFilter] = useState("ALL");
  const [processFilter, setProcessFilter] = useState("ALL");
  const [employeeFilter, setEmployeeFilter] = useState("ALL");

  const [data, setData] = useState<ApiRosterResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showConflictsPanel, setShowConflictsPanel] = useState(false);
  const [empCalMode, setEmpCalMode] = useState<"calendar" | "cards">("calendar");
  const [horizon, setHorizon] = useState<"month" | "week" | "day">("month");
  const [horizonIndex, setHorizonIndex] = useState(0);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Modal state for editing an employee × date cell
  const [editingCell, setEditingCell] = useState<{
    employee: ModalEmployee;
    dateStr: string;
  } | null>(null);

  // Inspector state for Brand/Process coverage cell
  const [inspectBpCell, setInspectBpCell] = useState<{
    brandName: string;
    processCode: string;
    bpId: string;
    dateStr: string;
    requiredStaff: number;
    reason: string;
  } | null>(null);

  const loadRoster = useCallback(async (targetMonth: string) => {
    setError(null);
    try {
      const res = await fetch(
        `/api/roster?month=${encodeURIComponent(targetMonth)}&full=1`
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to load roster.");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load roster.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/roster?month=${encodeURIComponent(monthKey)}&full=1`)
      .then((r) => r.json())
      .then((json) => {
        if (active) setData(json);
      })
      .catch(() => {
        if (active) setError("Could not load roster data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [monthKey]);

  const effectiveViewTab: RosterViewTab =
    viewMode === "EMPLOYEE" ? "employee" : viewTab;

  const isPublished = data?.roster?.status === "PUBLISHED";
  const canEdit = viewMode === "MANAGER" && !isPublished;

  const handleGenerate = async () => {
    setBusy(true);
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
      if (!res.ok) throw new Error(json.error ?? "Could not build schedule.");
      const issueCount = Number(json.totalConflicts ?? 0);
      setSuccessNotice(
        issueCount > 0
          ? `Schedule ready. ${issueCount} item(s) need your attention.`
          : "Schedule ready. All days are covered."
      );
      await loadRoster(monthKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleRevalidate = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/roster/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthKey }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Re-validation failed.");
      await loadRoster(monthKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Re-validation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleStatusToggle = async (nextStatus: "DRAFT" | "PUBLISHED") => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/roster/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: viewMode === "MANAGER" ? "Manager" : "Employee",
          actorName: "Operations Manager",
          monthKey,
          status: nextStatus,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to change roster status.");
      await loadRoster(monthKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status change failed.");
    } finally {
      setBusy(false);
    }
  };

  // Fast lookups for grid rendering
  const dayStatusMap = useMemo(() => {
    const map = new Map<
      string,
      { statusCode: DayStatusCode; isManualOverride: boolean; notes: string | null }
    >();
    for (const ds of data?.dayStatuses ?? []) {
      map.set(`${ds.employeeId}::${ds.date}`, ds);
    }
    return map;
  }, [data?.dayStatuses]);

  const assignmentsByEmpDate = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const a of data?.brandAssignments ?? []) {
      const k = `${a.employeeId}::${a.date}`;
      map.set(k, [...(map.get(k) ?? []), a.brandProcessId]);
    }
    return map;
  }, [data?.brandAssignments]);

  const assignmentsByBpDate = useMemo(() => {
    const map = new Map<string, Array<{ employeeId: string; isReplacement: boolean }>>();
    for (const a of data?.brandAssignments ?? []) {
      const k = `${a.brandProcessId}::${a.date}`;
      map.set(k, [
        ...(map.get(k) ?? []),
        { employeeId: a.employeeId, isReplacement: a.isReplacement },
      ]);
    }
    return map;
  }, [data?.brandAssignments]);

  const holidayMap = useMemo(() => {
    return new Map((data?.holidays ?? []).map((h) => [h.date, h]));
  }, [data?.holidays]);

  const allBrandProcesses: ModalBrandProcess[] = useMemo(() => {
    const list: ModalBrandProcess[] = [];
    for (const b of data?.brands ?? []) {
      for (const bp of b.brandProcesses) {
        list.push({
          id: bp.id,
          brandId: b.id,
          brandName: b.name,
          processId: bp.processId,
          processCode: bp.process.code,
          processName: bp.process.name,
          workloadWeight: bp.workloadWeight,
        });
      }
    }
    return list;
  }, [data?.brands]);

  const schedulerBrandProcesses: SchedulerBrandProcess[] = useMemo(() => {
    const list: SchedulerBrandProcess[] = [];
    for (const b of data?.brands ?? []) {
      for (const bp of b.brandProcesses) {
        list.push({
          id: bp.id,
          brandId: b.id,
          brandName: b.name,
          brandPodId: b.podId,
          processId: bp.processId,
          processCode: bp.process.code,
          processName: bp.process.name,
          calendarType: bp.calendarType,
          minStaff: bp.minStaff,
          workloadWeight: bp.workloadWeight,
          isActive: bp.isActive,
          overrides: bp.overrides,
          assignments: bp.assignments,
        });
      }
    }
    return list;
  }, [data?.brands]);

  const conflictsByEmpDate = useMemo(() => {
    const map = new Map<string, ModalConflict[]>();
    for (const c of data?.roster?.conflicts ?? []) {
      if (c.employeeId) {
        const k = `${c.employeeId}::${c.date.slice(0, 10)}`;
        map.set(k, [...(map.get(k) ?? []), c]);
      }
    }
    return map;
  }, [data?.roster?.conflicts]);

  const conflictsByBpDate = useMemo(() => {
    const map = new Map<string, ModalConflict[]>();
    for (const c of data?.roster?.conflicts ?? []) {
      if (c.brandProcessId) {
        const k = `${c.brandProcessId}::${c.date.slice(0, 10)}`;
        map.set(k, [...(map.get(k) ?? []), c]);
      }
    }
    return map;
  }, [data?.roster?.conflicts]);

  const empById = useMemo(
    () => new Map((data?.employees ?? []).map((e) => [e.id, e])),
    [data?.employees]
  );

  // Filtered employee list for Company / Pod / Employee views
  const filteredEmployees = useMemo(() => {
    const all = data?.employees ?? [];
    if (viewMode === "EMPLOYEE" && selectedEmployeeId) {
      return all.filter((e) => e.id === selectedEmployeeId);
    }
    if (effectiveViewTab === "employee" && employeeFilter !== "ALL") {
      return all.filter((e) => e.id === employeeFilter);
    }
    return all.filter((e) => {
      if (podFilter !== "ALL" && e.podId !== podFilter) return false;
      if (employeeFilter !== "ALL" && e.id !== employeeFilter) return false;
      if (brandFilter !== "ALL") {
        const brand = data?.brands?.find((b) => b.id === brandFilter);
        const brandEmpIds = new Set(
          brand?.brandProcesses.flatMap((bp) =>
            bp.assignments.map((a) => a.employeeId)
          ) ?? []
        );
        if (!brandEmpIds.has(e.id)) return false;
      }
      if (processFilter !== "ALL") {
        if (!e.skills.some((s) => s.processId === processFilter)) return false;
      }
      return true;
    });
  }, [
    data?.employees,
    data?.brands,
    viewMode,
    selectedEmployeeId,
    effectiveViewTab,
    employeeFilter,
    podFilter,
    brandFilter,
    processFilter,
  ]);

  // Filtered brand-processes for Brand / Process / Pod views
  const filteredBrandProcesses = useMemo(() => {
    return schedulerBrandProcesses.filter((bp) => {
      if (podFilter !== "ALL" && bp.brandPodId !== podFilter) return false;
      if (brandFilter !== "ALL" && bp.brandId !== brandFilter) return false;
      if (processFilter !== "ALL" && bp.processId !== processFilter) return false;
      return true;
    });
  }, [schedulerBrandProcesses, podFilter, brandFilter, processFilter]);

  const dates = useMemo(() => data?.dates ?? [], [data?.dates]);
  const visibleDates = useMemo(() => {
    if (horizon === "month" || dates.length === 0) return dates;
    if (horizon === "week") {
      const start = Math.min(Math.max(0, horizonIndex * 7), Math.max(0, dates.length - 7));
      return dates.slice(start, start + 7);
    }
    const idx = Math.min(Math.max(0, horizonIndex), dates.length - 1);
    return [dates[idx]];
  }, [dates, horizon, horizonIndex]);
  const conflicts = data?.roster?.conflicts ?? [];
  const gapCount = conflicts.filter((c) => c.severity === "GAP").length;
  const riskCount = conflicts.filter((c) => c.severity === "AT_RISK").length;
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const focusedEmployee =
    effectiveViewTab === "employee"
      ? filteredEmployees[0] ?? data?.employees?.[0] ?? null
      : null;

  return (
    <div className="space-y-5">
      <PageHeaderConfig
        title="Roster"
        subtitle={
          viewMode === "MANAGER"
            ? "Build this month's schedule, tap any day to edit and review coverage."
            : "Your monthly shift schedule and assigned brands."
        }
        helpAnchor="roster"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="roster-month" className="visually-hidden">
              Select Month
            </label>
            <input
              id="roster-month"
              type="month"
              value={monthKey}
              onChange={(e) => {
                setMonthKey(e.target.value);
                setHorizonIndex(0);
              }}
              className="rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white"
            />
            <RosterKeyPopover darkTrigger />

            {viewMode === "MANAGER" && (
              <>
                <button
                  type="button"
                  disabled={busy || isPublished}
                  onClick={handleGenerate}
                  title={
                    isPublished
                      ? "Reopen as a draft before rebuilding"
                      : "Build this month's schedule"
                  }
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-45"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {data?.exists ? "Rebuild draft schedule" : "Build this month's schedule"}
                </button>

                {data?.exists &&
                  (isPublished ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleStatusToggle("DRAFT")}
                      className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-500/20 px-3.5 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-500/30"
                    >
                      <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                      Reopen draft
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleStatusToggle("PUBLISHED")}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30"
                    >
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      Publish schedule
                    </button>
                  ))}

                <button
                  type="button"
                  onClick={() => setShowMoreOptions((o) => !o)}
                  className="rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20"
                >
                  {showMoreOptions ? "Hide options" : "More options"}
                </button>
              </>
            )}
          </div>
        }
      />

      {successNotice && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-[var(--status-covered-bg)] px-4 py-3 text-sm font-medium text-[var(--status-covered-text)]">
          <span>{successNotice}</span>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Status & Horizon Bar */}
      <div className="surface-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {data?.exists && (
            <StatusBadge
              status={isPublished ? "covered" : "at_risk"}
              label={isPublished ? "Published (Locked)" : "Draft"}
            />
          )}
          {viewMode === "MANAGER" && data?.exists && showMoreOptions && (
            <button
              type="button"
              disabled={busy}
              onClick={handleRevalidate}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-main)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Check rules again
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Month / Week / Day Toggle */}
          {data?.exists && effectiveViewTab !== "employee" && (
            <div className="inline-flex rounded-full bg-[var(--accent-soft)] p-1">
              {(["month", "week", "day"] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => {
                    setHorizon(h);
                    setHorizonIndex(0);
                  }}
                  className={`rounded-full px-3.5 py-1 text-xs font-semibold capitalize transition-colors ${
                    horizon === h
                      ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  }`}
                >
                  {h}
                </button>
              ))}
            </div>
          )}

          {horizon !== "month" && dates.length > 0 && effectiveViewTab !== "employee" && (
            <div className="inline-flex items-center gap-1 text-xs">
              <button
                type="button"
                onClick={() => setHorizonIndex((i) => Math.max(0, i - 1))}
                className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1 font-medium hover:bg-[var(--bg-page)]"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={() =>
                  setHorizonIndex((i) =>
                    horizon === "week"
                      ? Math.min(Math.floor((dates.length - 1) / 7), i + 1)
                      : Math.min(dates.length - 1, i + 1)
                  )
                }
                className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1 font-medium hover:bg-[var(--bg-page)]"
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>

      {isPublished && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          <span className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Published Roster:</strong> Modifications and automatic repairs are locked to protect the finalized schedule.
              {viewMode === "MANAGER" && " Click Reopen as Draft if edits are required."}
            </span>
          </span>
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

      {/* 5 Views Switcher (Pill Tabs) */}
      {viewMode === "MANAGER" && (
        <div className="flex flex-wrap gap-2" role="tablist">
          {[
            { id: "company" as const, label: "Everyone", icon: Building2 },
            { id: "pod" as const, label: "By pod", icon: Shield },
            { id: "brand" as const, label: "By brand", icon: Store },
            { id: "process" as const, label: "By process", icon: Layers },
            { id: "employee" as const, label: "One person", icon: User },
          ].map((item) => {
            const Icon = item.icon;
            const active = effectiveViewTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setViewTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                    : "bg-[var(--bg-card)] text-[var(--text-main)] border border-[var(--border-subtle)] hover:bg-[var(--accent-soft)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Filters + Legend + Conflict Strip */}
      {data?.exists && (
        <div className="space-y-3">
          {viewMode === "MANAGER" && (
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filter by pod"
                value={podFilter}
                onChange={(e) => setPodFilter(e.target.value)}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-main)]"
              >
                <option value="ALL">All Pods</option>
                {(data.pods ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by brand"
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-main)]"
              >
                <option value="ALL">All Brands</option>
                {(data.brands ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by process"
                value={processFilter}
                onChange={(e) => setProcessFilter(e.target.value)}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-main)]"
              >
                <option value="ALL">All Processes</option>
                {(data.processes ?? []).map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    {pr.code} — {pr.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by employee"
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-main)]"
              >
                <option value="ALL">All Employees</option>
                {(data.employees ?? []).map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </select>

              {(podFilter !== "ALL" ||
                brandFilter !== "ALL" ||
                processFilter !== "ALL" ||
                employeeFilter !== "ALL") && (
                <button
                  type="button"
                  onClick={() => {
                    setPodFilter("ALL");
                    setBrandFilter("ALL");
                    setProcessFilter("ALL");
                    setEmployeeFilter("ALL");
                  }}
                  className="text-xs font-semibold text-[var(--status-covered)] hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}

          {/* Compact Issues Strip (Side Panel Toggle) */}
          <div className="surface-card flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
            <span className="text-[var(--text-muted)]">
              Tap any day to edit status or coverage · Hover for plain-English details
            </span>

            <button
              type="button"
              onClick={() => setShowConflictsPanel((p) => !p)}
              className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-1 hover:bg-[var(--accent-soft)]"
            >
              <StatusBadge
                status={gapCount > 0 ? "gap" : riskCount > 0 ? "at_risk" : "covered"}
                label={
                  gapCount > 0
                    ? `${gapCount} nobody covering · ${riskCount} at risk`
                    : riskCount > 0
                    ? `${riskCount} at risk`
                    : "All covered"
                }
              />
              <span className="font-semibold text-[var(--text-main)]">
                {showConflictsPanel ? "Hide side panel" : "Gap details"}
              </span>
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-muted)]">
          Loading schedule...
        </div>
      ) : !data?.exists ? (
        <div className="surface-card border-dashed p-10 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-[var(--status-risk)]" aria-hidden="true" />
          <h2 className="mt-3 text-base font-medium text-[var(--text-main)]">
            No schedule built for {monthKey} yet
          </h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Click <strong>Build this month&apos;s schedule</strong> in the header above to plan every team member and brand.
          </p>
        </div>
      ) : (
        <>
          {/* EMPLOYEE SINGLE-PERSON DETAIL VIEW */}
          {effectiveViewTab === "employee" && focusedEmployee && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-zinc-900">
                      {focusedEmployee.name}
                    </h2>
                    <p className="text-xs text-zinc-500">
                      {focusedEmployee.pod?.name ?? "No Pod"} · Daily limit:{" "}
                      {focusedEmployee.dailyWorkloadLimit} units
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <div className="inline-flex rounded-full bg-[var(--accent-soft)] p-1 mr-2">
                      <button
                        type="button"
                        onClick={() => setEmpCalMode("calendar")}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                          empCalMode === "calendar"
                            ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        Calendar
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmpCalMode("cards")}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                          empCalMode === "cards"
                            ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        Day Editor
                      </button>
                    </div>
                    {(["W", "WO", "L", "H", "CO"] as DayStatusCode[]).map((code) => {
                      const cnt = dates.filter(
                        (d) =>
                          dayStatusMap.get(`${focusedEmployee.id}::${d}`)
                            ?.statusCode === code
                      ).length;
                      return (
                        <span key={code} className="inline-flex items-center gap-1">
                          <RosterStatusPill code={code} />
                          <span className="font-bold text-zinc-700">{cnt}</span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>

              {empCalMode === "calendar" ? (
                <EmployeeCalendar
                  monthKey={monthKey}
                  onMonthChange={setMonthKey}
                  title={`${focusedEmployee.name} — Monthly Schedule`}
                  days={dates.map((d) => {
                    const st = dayStatusMap.get(`${focusedEmployee.id}::${d}`);
                    const bpIds =
                      assignmentsByEmpDate.get(`${focusedEmployee.id}::${d}`) ?? [];
                    const brandsForDay = bpIds
                      .map((id) => allBrandProcesses.find((x) => x.id === id))
                      .filter(Boolean)
                      .map((bp) => ({
                        brandName: bp!.brandName,
                        processCode: bp!.processCode,
                      }));
                    const workloadPts = bpIds.reduce((sum, id) => {
                      const bp = allBrandProcesses.find((x) => x.id === id);
                      return sum + (bp?.workloadWeight ?? 1);
                    }, 0);
                    return {
                      date: d,
                      rosterStatus: st?.statusCode ?? null,
                      brands: brandsForDay,
                      workloadPoints: workloadPts,
                      dailyWorkloadLimit: focusedEmployee.dailyWorkloadLimit,
                      holidayName: holidayMap.get(d)?.name ?? null,
                      notes: st?.notes ?? null,
                    };
                  })}
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {dates.map((d) => {
                  const st = dayStatusMap.get(`${focusedEmployee.id}::${d}`);
                  const code = st?.statusCode ?? "W";
                  const bpIds =
                    assignmentsByEmpDate.get(`${focusedEmployee.id}::${d}`) ?? [];
                  const dayConflicts =
                    conflictsByEmpDate.get(`${focusedEmployee.id}::${d}`) ?? [];
                  const dow = DAY_NAMES[new Date(`${d}T00:00:00.000Z`).getUTCDay()];
                  const hol = holidayMap.get(d);

                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() =>
                        setEditingCell({ employee: focusedEmployee, dateStr: d })
                      }
                      className={`text-left rounded-xl border bg-white p-3.5 transition-shadow hover:shadow-sm ${
                        dayConflicts.some((c) => c.severity === "GAP")
                          ? "border-red-400 ring-1 ring-red-200"
                          : "border-slate-200"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-zinc-800">
                          {d.slice(5)} ({dow})
                        </span>
                        <RosterStatusPill
                          code={code}
                          hasManualEdit={Boolean(st?.isManualOverride)}
                        />
                      </div>
                      {hol && (
                        <p className="mt-1 text-[11px] font-medium text-sky-700">
                          Holiday: {hol.name}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-1">
                        {bpIds.map((bpId) => {
                          const bp = allBrandProcesses.find((x) => x.id === bpId);
                          return (
                            <span
                              key={bpId}
                              className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700"
                            >
                              {bp?.brandName.split(" ")[0]} · {bp?.processCode}
                            </span>
                          );
                        })}
                        {bpIds.length === 0 && code === "W" && (
                          <span className="text-[11px] text-slate-400">
                            Standby / no brand slot
                          </span>
                        )}
                      </div>
                      {dayConflicts.length > 0 && (
                        <p className="mt-2 text-[11px] font-medium text-red-700">
                          ⚠ {dayConflicts[0].title}
                        </p>
                      )}
                    </button>
                  );
                })}
                </div>
              )}
            </div>
          )}

          {/* COMPANY & POD VIEWS + BRAND/PROCESS MATRIX WITH OPTIONAL SIDE PANEL */}
          {effectiveViewTab !== "employee" && (
            <div className={showConflictsPanel ? "grid gap-5 lg:grid-cols-12 items-start" : ""}>
              <div className={showConflictsPanel ? "lg:col-span-8 min-w-0" : ""}>
                {/* COMPANY & POD VIEWS: STICKY EMPLOYEE × DATE ROSTER GRID */}
                {(effectiveViewTab === "company" || effectiveViewTab === "pod") && (
                  <div className="surface-card overflow-auto max-h-[70vh]">
                    <table className="border-collapse text-xs min-w-max w-full">
                      <caption className="visually-hidden">
                        Monthly employee roster grid for {monthKey}
                      </caption>
                      <thead className="sticky top-0 z-20 bg-[var(--bg-card-solid)]">
                        <tr>
                          <th
                            scope="col"
                            className="sticky left-0 z-30 min-w-52 border-b border-r border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2.5 text-left font-semibold text-[var(--text-main)]"
                          >
                            Employee (Pod · Limit)
                          </th>
                          {visibleDates.map((d) => {
                            const dowIdx = new Date(`${d}T00:00:00.000Z`).getUTCDay();
                            const hol = holidayMap.get(d);
                            const isWeekend = dowIdx === 0 || dowIdx === 6;
                            const isToday = d === todayIso;
                            return (
                              <th
                                key={d}
                                scope="col"
                                title={hol ? hol.name : isToday ? `Today (${d})` : d}
                                className={`min-w-12 border-b border-r border-[var(--border-subtle)] px-1.5 py-2 text-center font-semibold ${
                                  isToday
                                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                                    : hol
                                      ? "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)]"
                                      : isWeekend
                                        ? "bg-[var(--accent-soft)] text-[var(--text-main)]"
                                        : "text-[var(--text-main)]"
                                }`}
                              >
                                <div>{d.slice(8)}</div>
                                <div className="text-[10px] font-normal opacity-80">
                                  {isToday ? "Today" : DAY_NAMES[dowIdx]}
                                </div>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {filteredEmployees.length === 0 ? (
                          <tr>
                            <td
                              colSpan={visibleDates.length + 1}
                              className="p-8 text-center text-sm text-[var(--text-muted)]"
                            >
                              No team members match these filters.
                            </td>
                          </tr>
                        ) : (
                          filteredEmployees.map((emp) => (
                            <tr key={emp.id} className="hover:bg-[var(--accent-soft)]/35">
                              <th
                                scope="row"
                                className="sticky left-0 z-10 border-r border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2 text-left font-medium text-[var(--text-main)]"
                              >
                                <div className="truncate max-w-48 font-semibold">
                                  {emp.name}
                                </div>
                                <div className="text-[11px] font-normal text-[var(--text-muted)]">
                                  {emp.pod?.name ?? "No Pod"} · Max {emp.dailyWorkloadLimit}u
                                </div>
                              </th>
                              {visibleDates.map((d) => {
                                const dowIdx = new Date(`${d}T00:00:00.000Z`).getUTCDay();
                                const isWeekend = dowIdx === 0 || dowIdx === 6;
                                const isToday = d === todayIso;
                                const st = dayStatusMap.get(`${emp.id}::${d}`);
                                const code = st?.statusCode ?? "W";
                                const bpIds =
                                  assignmentsByEmpDate.get(`${emp.id}::${d}`) ?? [];
                                const cellConflicts =
                                  conflictsByEmpDate.get(`${emp.id}::${d}`) ?? [];
                                const hasGap = cellConflicts.some((c) => c.severity === "GAP");
                                const bpNames = bpIds
                                  .map((id) => {
                                    const found = allBrandProcesses.find((x) => x.id === id);
                                    return found
                                      ? `${found.processName} at ${found.brandName}`
                                      : "";
                                  })
                                  .filter(Boolean)
                                  .join(", ");
                                const plainTooltip =
                                  code === "W"
                                    ? `${ROSTER_STATUS_META.W.label}${
                                        bpNames ? ` — ${bpNames}` : " (standby)"
                                      }`
                                    : `${ROSTER_STATUS_META[code].label} — ${ROSTER_STATUS_META[code].description}`;

                                return (
                                  <td
                                    key={d}
                                    className={`border-r border-[var(--border-subtle)] p-1 text-center align-middle ${
                                      isToday
                                        ? "bg-[#f4fcce]"
                                        : isWeekend
                                          ? "bg-[var(--accent-soft)]/50"
                                          : ""
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingCell({ employee: emp, dateStr: d })
                                      }
                                      title={`${emp.name} on ${d}: ${plainTooltip}`}
                                      className={`inline-flex flex-col items-center justify-center rounded-xl p-1 transition-transform hover:scale-105 ${
                                        hasGap ? "ring-2 ring-[var(--status-gap)]" : ""
                                      }`}
                                    >
                                      <RosterStatusPill
                                        code={code}
                                        compact={horizon !== "day"}
                                        hasManualEdit={Boolean(st?.isManualOverride)}
                                        tooltip={plainTooltip}
                                      />
                                      {code === "W" && bpIds.length > 0 && (
                                        <span className="mt-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                                          {horizon === "day"
                                            ? bpNames || `${bpIds.length} brand(s)`
                                            : `${bpIds.length}p`}
                                        </span>
                                      )}
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* BRAND & PROCESS VIEWS: COVERAGE MATRIX */}
                {(effectiveViewTab === "brand" || effectiveViewTab === "process") && (
                  <div className="surface-card overflow-auto max-h-[70vh]">
                    <table className="border-collapse text-xs min-w-max w-full">
                      <caption className="visually-hidden">
                        Brand-process daily coverage matrix for {monthKey}
                      </caption>
                      <thead className="sticky top-0 z-20 bg-[var(--bg-card-solid)]">
                        <tr>
                          <th
                            scope="col"
                            className="sticky left-0 z-30 min-w-56 border-b border-r border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2.5 text-left font-semibold text-[var(--text-main)]"
                          >
                            Brand · Process
                          </th>
                          {visibleDates.map((d) => {
                            const dowIdx = new Date(`${d}T00:00:00.000Z`).getUTCDay();
                            const hol = holidayMap.get(d);
                            const isWeekend = dowIdx === 0 || dowIdx === 6;
                            const isToday = d === todayIso;
                            return (
                              <th
                                key={d}
                                scope="col"
                                title={hol ? hol.name : isToday ? `Today (${d})` : d}
                                className={`min-w-12 border-b border-r border-[var(--border-subtle)] px-1.5 py-2 text-center font-semibold ${
                                  isToday
                                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                                    : hol
                                      ? "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)]"
                                      : isWeekend
                                        ? "bg-[var(--accent-soft)] text-[var(--text-main)]"
                                        : "text-[var(--text-main)]"
                                }`}
                              >
                                <div>{d.slice(8)}</div>
                                <div className="text-[10px] font-normal opacity-80">
                                  {isToday ? "Today" : DAY_NAMES[dowIdx]}
                                </div>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {filteredBrandProcesses.map((bp) => {
                          const hasBackup = bp.assignments.some(
                            (a) => a.assignmentType === "BACKUP"
                          );
                          return (
                            <tr key={bp.id} className="hover:bg-[var(--accent-soft)]/35">
                              <th
                                scope="row"
                                className="sticky left-0 z-10 border-r border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2 text-left font-medium text-[var(--text-main)]"
                              >
                                <div className="font-semibold">{bp.brandName}</div>
                                <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                                  <span className="font-mono font-bold text-[var(--status-covered)]">
                                    {bp.processCode}
                                  </span>
                                  <span>· Min {bp.minStaff}</span>
                                  {!hasBackup && (
                                    <span className="text-[var(--status-risk-text)] font-medium">
                                      · No backup
                                    </span>
                                  )}
                                </div>
                              </th>
                              {visibleDates.map((d) => {
                                const dowIdx = new Date(`${d}T00:00:00.000Z`).getUTCDay();
                                const isWeekend = dowIdx === 0 || dowIdx === 6;
                                const isToday = d === todayIso;
                                const req = resolveBrandProcessDayRequirement(
                                  bp,
                                  d,
                                  holidayMap
                                );
                                const assigned =
                                  assignmentsByBpDate.get(`${bp.id}::${d}`) ?? [];
                                const bpConflicts =
                                  conflictsByBpDate.get(`${bp.id}::${d}`) ?? [];

                                if (!req.isOpen) {
                                  return (
                                    <td
                                      key={d}
                                      className={`border-r border-[var(--border-subtle)] p-1 text-center text-[10px] text-[var(--text-muted)] ${
                                        isToday ? "bg-[#f4fcce]" : "bg-[var(--accent-soft)]/50"
                                      }`}
                                      title={req.reason}
                                    >
                                      Off
                                    </td>
                                  );
                                }

                                const isGap = assigned.length < req.requiredStaff;
                                const cellStyle = isGap
                                  ? "bg-[var(--status-gap-bg)] text-[var(--status-gap-text)] border-[var(--status-gap)]/40"
                                  : !hasBackup
                                    ? "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)] border-[var(--status-risk)]/40"
                                    : "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)] border-[var(--status-covered)]/40";

                                return (
                                  <td
                                    key={d}
                                    className={`border-r border-[var(--border-subtle)] p-1 text-center ${
                                      isToday
                                        ? "bg-[#f4fcce]"
                                        : isWeekend
                                          ? "bg-[var(--accent-soft)]/40"
                                          : ""
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setInspectBpCell({
                                          brandName: bp.brandName,
                                          processCode: bp.processCode,
                                          bpId: bp.id,
                                          dateStr: d,
                                          requiredStaff: req.requiredStaff,
                                          reason: req.reason,
                                        })
                                      }
                                      title={
                                        bpConflicts[0]?.explanation ??
                                        `${assigned.length}/${req.requiredStaff} covered`
                                      }
                                      className={`w-full rounded-full border px-1.5 py-1 text-[11px] font-semibold ${cellStyle}`}
                                    >
                                      {assigned.length}/{req.requiredStaff}
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {showConflictsPanel && (
                <aside
                  aria-label="Gap details side panel"
                  className="lg:col-span-4 panel-dark p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-medium text-[var(--text-on-dark)]">
                        Gap details
                      </h2>
                      <p className="text-xs text-[var(--text-on-dark-muted)]">
                        {conflicts.length} item(s) for {monthKey}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowConflictsPanel(false)}
                      aria-label="Close gap details side panel"
                      className="rounded-full p-1 text-[var(--text-on-dark-muted)] hover:bg-white/10"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="panel-slate p-3.5 space-y-2 max-h-[58vh] overflow-y-auto">
                    {conflicts.length === 0 ? (
                      <p className="rounded-2xl bg-[var(--bg-card-solid)] p-4 text-xs font-medium text-[var(--status-covered)]">
                        Everything looks healthy for {monthKey}.
                      </p>
                    ) : (
                      conflicts.slice(0, 25).map((c, idx) => (
                        <div
                          key={`${c.date}-${c.conflictType}-${idx}`}
                          className="rounded-2xl bg-[var(--bg-card-solid)] p-3 space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <StatusBadge
                              status={
                                c.severity === "GAP"
                                  ? "gap"
                                  : c.severity === "AT_RISK"
                                    ? "at_risk"
                                    : "info"
                              }
                              label={
                                c.severity === "GAP"
                                  ? "Nobody covering"
                                  : c.severity === "AT_RISK"
                                    ? "At risk"
                                    : "Note"
                              }
                            />
                            <span className="font-semibold text-[var(--text-muted)]">
                              {c.date.slice(0, 10)}
                            </span>
                          </div>
                          <p className="text-[var(--text-main)] leading-relaxed">
                            {c.explanation}
                          </p>
                        </div>
                      ))
                    )}
                  </div>

                  <Link
                    href="/conflicts"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-primary-text)] hover:opacity-90"
                  >
                    Open Needs attention <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </aside>
              )}
            </div>
          )}
        </>
      )}

      {/* Employee Cell Edit Modal */}
      {editingCell && (
        <RosterCellModal
          monthKey={monthKey}
          dateStr={editingCell.dateStr}
          employee={editingCell.employee}
          initialStatus={
            dayStatusMap.get(
              `${editingCell.employee.id}::${editingCell.dateStr}`
            )?.statusCode ?? "W"
          }
          initialNotes={
            dayStatusMap.get(
              `${editingCell.employee.id}::${editingCell.dateStr}`
            )?.notes ?? ""
          }
          isManualOverride={
            dayStatusMap.get(
              `${editingCell.employee.id}::${editingCell.dateStr}`
            )?.isManualOverride ?? false
          }
          initialAssignedBpIds={
            assignmentsByEmpDate.get(
              `${editingCell.employee.id}::${editingCell.dateStr}`
            ) ?? []
          }
          allBrandProcesses={allBrandProcesses}
          conflictsForCell={
            conflictsByEmpDate.get(
              `${editingCell.employee.id}::${editingCell.dateStr}`
            ) ?? []
          }
          canEdit={canEdit}
          isPublished={isPublished}
          onClose={() => setEditingCell(null)}
          onSaved={() => loadRoster(monthKey)}
        />
      )}

      {/* Brand/Process Cell Inspector Modal */}
      {inspectBpCell && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bp-inspect-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h2 id="bp-inspect-title" className="text-base font-medium text-[var(--text-main)]">
                  {inspectBpCell.brandName} ({inspectBpCell.processCode}) —{" "}
                  {inspectBpCell.dateStr}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Required: {inspectBpCell.requiredStaff} · {inspectBpCell.reason}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectBpCell(null)}
                aria-label="Close modal"
                className="rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--accent-soft)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--text-main)]">Assigned Operators</p>
              {(
                assignmentsByBpDate.get(
                  `${inspectBpCell.bpId}::${inspectBpCell.dateStr}`
                ) ?? []
              ).map((a) => {
                const emp = empById.get(a.employeeId);
                return (
                  <div
                    key={a.employeeId}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-[var(--text-main)]">
                      {emp?.name ?? a.employeeId}{" "}
                      {a.isReplacement && (
                        <span className="text-[var(--status-covered)]">(Cover)</span>
                      )}
                    </span>
                    {emp && canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setInspectBpCell(null);
                          setEditingCell({
                            employee: emp,
                            dateStr: inspectBpCell.dateStr,
                          });
                        }}
                        className="text-xs font-semibold text-[var(--status-covered)] hover:underline"
                      >
                        Edit Employee Cell
                      </button>
                    )}
                  </div>
                );
              })}
              {(
                assignmentsByBpDate.get(
                  `${inspectBpCell.bpId}::${inspectBpCell.dateStr}`
                ) ?? []
              ).length === 0 && (
                <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  No operator assigned on this date!
                </p>
              )}
            </div>

            {(
              conflictsByBpDate.get(
                `${inspectBpCell.bpId}::${inspectBpCell.dateStr}`
              ) ?? []
            ).length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
                {(
                  conflictsByBpDate.get(
                    `${inspectBpCell.bpId}::${inspectBpCell.dateStr}`
                  ) ?? []
                ).map((c, idx) => (
                  <p key={idx}>{c.explanation}</p>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
