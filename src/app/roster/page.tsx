"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  SlidersHorizontal,
  ChevronDown,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { EmployeeCalendar } from "@/components/EmployeeCalendar";
import { MagneticWrap } from "@/components/MotionEffects";
import { FloatingPopover } from "@/components/FloatingPopover";
import { formatHumanText } from "@/lib/humanText";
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
import {
  classifyRosterConflicts,
  COVERAGE_GAP_CONFLICT_TYPES,
  RULE_WARNING_CONFLICT_TYPES,
} from "@/lib/workforce";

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
  const [monthKey, setMonthKey] = useState(() => {
    if (typeof window !== "undefined") {
      const m = new URLSearchParams(window.location.search).get("month");
      if (m && /^\d{4}-\d{2}$/.test(m)) return m;
    }
    return "2026-12";
  });
  const [viewTab, setViewTab] = useState<RosterViewTab>(() => {
    if (typeof window !== "undefined") {
      if (new URLSearchParams(window.location.search).get("employeeId")) {
        return "employee";
      }
    }
    return "company";
  });
  const [podFilter, setPodFilter] = useState("ALL");
  const [brandFilter, setBrandFilter] = useState("ALL");
  const [processFilter, setProcessFilter] = useState("ALL");
  const [employeeFilter, setEmployeeFilter] = useState(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("employeeId") ?? "ALL";
    }
    return "ALL";
  });

  const [data, setData] = useState<ApiRosterResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflictsOnly, setConflictsOnly] = useState(false);
  const [showConflictsPanel, setShowConflictsPanel] = useState(false);
  const [horizon, setHorizon] = useState<"month" | "week" | "day">("month");
  const [horizonIndex, setHorizonIndex] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const moreMenuBtnRef = useRef<HTMLButtonElement>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [lastUpdatedCellKey, setLastUpdatedCellKey] = useState<string | null>(null);

  useEffect(() => {
    if (!lastUpdatedCellKey) return;
    const t = window.setTimeout(() => setLastUpdatedCellKey(null), 1100);
    return () => window.clearTimeout(t);
  }, [lastUpdatedCellKey]);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setInspectBpCell(null);
        setShowConflictsPanel(false);
        setShowFilters(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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
      const generatedList: Array<{
        conflictType: string;
        brandProcessId?: string | null;
        brandProcess?: { brand?: { id?: string; name?: string } } | null;
        title?: string;
      }> = Array.isArray(json.conflicts) ? json.conflicts : [];
      const classifiedGen = classifyRosterConflicts(generatedList);
      const genGapCount = classifiedGen.coverageGaps.length;
      const genRuleCount = classifiedGen.ruleIssues.length;
      const genBackupBrandCount = new Set(
        classifiedGen.backupWarnings.map(
          (c) =>
            c.brandProcess?.brand?.id ??
            c.brandProcess?.brand?.name ??
            (c.title
              ? c.title.replace(/^No backup:\s*/i, "").replace(/\s*\([^)]+\)$/, "")
              : c.brandProcessId ?? "unknown")
        )
      ).size;
      if (genGapCount > 0 || genRuleCount > 0) {
        setSuccessNotice(
          `Schedule ready: ${genGapCount} ${genGapCount === 1 ? "gap" : "gaps"}, ${genRuleCount} rule ${genRuleCount === 1 ? "issue" : "issues"}, and ${genBackupBrandCount} ${genBackupBrandCount === 1 ? "brand" : "brands"} without backup.`
        );
      } else if (genBackupBrandCount > 0) {
        setSuccessNotice(
          `Schedule ready: 100% days covered, with ${genBackupBrandCount} ${genBackupBrandCount === 1 ? "brand" : "brands"} without backup.`
        );
      } else {
        setSuccessNotice("Schedule ready. Every day and brand has backup cover.");
      }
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

  const empConflictIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of data?.roster?.conflicts ?? []) {
      if (
        c.employeeId &&
        (COVERAGE_GAP_CONFLICT_TYPES.has(c.conflictType) ||
          RULE_WARNING_CONFLICT_TYPES.has(c.conflictType))
      ) {
        ids.add(c.employeeId);
      }
    }
    return ids;
  }, [data?.roster?.conflicts]);

  const bpConflictIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of data?.roster?.conflicts ?? []) {
      if (
        c.brandProcessId &&
        (COVERAGE_GAP_CONFLICT_TYPES.has(c.conflictType) ||
          RULE_WARNING_CONFLICT_TYPES.has(c.conflictType))
      ) {
        ids.add(c.brandProcessId);
      }
    }
    return ids;
  }, [data?.roster?.conflicts]);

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
      if (conflictsOnly && !empConflictIds.has(e.id)) return false;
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
    conflictsOnly,
    empConflictIds,
  ]);

  // Filtered brand-processes for Brand / Process / Pod views
  const filteredBrandProcesses = useMemo(() => {
    return schedulerBrandProcesses.filter((bp) => {
      if (conflictsOnly && !bpConflictIds.has(bp.id)) return false;
      if (podFilter !== "ALL" && bp.brandPodId !== podFilter) return false;
      if (brandFilter !== "ALL" && bp.brandId !== brandFilter) return false;
      if (processFilter !== "ALL" && bp.processId !== processFilter) return false;
      return true;
    });
  }, [
    schedulerBrandProcesses,
    podFilter,
    brandFilter,
    processFilter,
    conflictsOnly,
    bpConflictIds,
  ]);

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
  const conflicts = useMemo(() => data?.roster?.conflicts ?? [], [data?.roster?.conflicts]);
  const classifiedConflicts = useMemo(
    () => classifyRosterConflicts(conflicts),
    [conflicts]
  );
  const gapCount = classifiedConflicts.coverageGaps.length;
  const ruleIssueCount = classifiedConflicts.ruleIssues.length;
  const bpIdToBrandName = useMemo(() => {
    const m = new Map<string, string>();
    for (const bp of allBrandProcesses) m.set(bp.id, bp.brandName);
    return m;
  }, [allBrandProcesses]);
  const backupWarningCount = useMemo(() => {
    const brandKeys = new Set<string>();
    for (const c of classifiedConflicts.backupWarnings) {
      const bpId = c.brandProcessId;
      const brandName = bpId ? bpIdToBrandName.get(bpId) : undefined;
      brandKeys.add(brandName ?? bpId ?? c.title);
    }
    return brandKeys.size;
  }, [classifiedConflicts.backupWarnings, bpIdToBrandName]);
  const riskCount = backupWarningCount;
  const activeFilterCount =
    (podFilter !== "ALL" ? 1 : 0) +
    (brandFilter !== "ALL" ? 1 : 0) +
    (processFilter !== "ALL" ? 1 : 0) +
    (employeeFilter !== "ALL" ? 1 : 0);
  const orderedPanelConflicts = useMemo(
    () => [
      ...classifiedConflicts.coverageGaps,
      ...classifiedConflicts.ruleIssues,
      ...classifiedConflicts.backupWarnings,
      ...classifiedConflicts.preferenceNotes,
    ],
    [classifiedConflicts]
  );
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const focusedEmployee =
    effectiveViewTab === "employee"
      ? filteredEmployees[0] ?? data?.employees?.[0] ?? null
      : null;

  return (
    <div className="space-y-5">
      <PageHeaderConfig
        title={viewMode === "MANAGER" ? "Roster" : "My Schedule"}
        subtitle={
          viewMode === "MANAGER"
            ? "Build this month's schedule, tap any day to edit and review coverage."
            : "Your monthly shifts, leave days and assigned brands."
        }
        helpAnchor="roster"
        actions={
          viewMode === "EMPLOYEE" ? (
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
                className="rounded-full border border-white/20 bg-white/10 px-4 py-2 text-[13px] font-semibold text-white"
              />
            </div>
          ) : undefined
        }
      />

      {successNotice && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-[var(--status-covered-bg)] px-4 py-3 text-[15px] font-medium text-[var(--status-covered-text)]">
          <span>{successNotice}</span>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            className="text-[13px] font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Part 4: ONE Row Manager Toolbar + Filters Panel + Status Chips Strip */}
      {viewMode === "MANAGER" && (
        <div className="surface-card p-3.5 space-y-3">
          {/* ONE Toolbar Row */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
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
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-2 text-[13px] font-semibold text-[var(--text-primary)]"
              />

              <div
                role="tablist"
                aria-label="Roster views"
                className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--accent-soft)]/70 p-1"
              >
                {(
                  [
                    { id: "company", label: "Company", icon: Building2 },
                    { id: "pod", label: "Pod", icon: Shield },
                    { id: "brand", label: "Brand", icon: Store },
                    { id: "process", label: "Process", icon: Layers },
                    { id: "employee", label: "Employee", icon: User },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  const active = effectiveViewTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setViewTab(t.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                        active
                          ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)] shadow-xs"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-expanded={showFilters}
                onClick={() => {
                  setShowFilters((f) => !f);
                  setShowMoreMenu(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-colors ${
                  showFilters || activeFilterCount > 0
                    ? "border-[var(--bg-dark)] bg-[var(--bg-dark)] text-[var(--text-on-dark)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-card-solid)] text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</span>
              </button>

              {data?.exists && (
                <div className="relative">
                  <button
                    ref={moreMenuBtnRef}
                    type="button"
                    aria-expanded={showMoreMenu}
                    onClick={() => setShowMoreMenu((m) => !m)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-2 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                  >
                    <span>More</span>
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  <FloatingPopover
                    open={showMoreMenu}
                    onClose={() => setShowMoreMenu(false)}
                    anchorRef={moreMenuBtnRef}
                    align="left"
                    widthClass="w-64"
                    className="p-3 space-y-2.5 text-[13px]"
                    ariaLabel="More roster options"
                  >
                    {isPublished ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setShowMoreMenu(false);
                          void handleStatusToggle("DRAFT");
                        }}
                        className="flex w-full items-center gap-2 rounded-xl border border-[var(--status-risk-border)] bg-[var(--status-risk-bg)] px-3 py-2 font-semibold text-[var(--status-risk-text)]"
                      >
                        <Unlock className="h-4 w-4" aria-hidden="true" />
                        Reopen draft
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setShowMoreMenu(false);
                          void handleStatusToggle("PUBLISHED");
                        }}
                        className="flex w-full items-center gap-2 rounded-xl border border-[var(--status-covered-border)] bg-[var(--status-covered-bg)] px-3 py-2 font-semibold text-[var(--status-covered-text)]"
                      >
                        <Lock className="h-4 w-4" aria-hidden="true" />
                        Publish schedule
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setShowMoreMenu(false);
                        void handleRevalidate();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2 font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      Check rules again
                    </button>

                    {effectiveViewTab !== "employee" && (
                      <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                        <p className="text-[12px] font-semibold text-[var(--text-muted)]">
                          View span
                        </p>
                        <div className="grid grid-cols-3 gap-1 rounded-full bg-[var(--accent-soft)] p-1">
                          {(["month", "week", "day"] as const).map((h) => (
                            <button
                              key={h}
                              type="button"
                              onClick={() => {
                                setHorizon(h);
                                setHorizonIndex(0);
                              }}
                              className={`rounded-full px-2.5 py-1 text-[12px] font-semibold capitalize ${
                                horizon === h
                                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                                  : "text-[var(--text-muted)]"
                              }`}
                            >
                              {h}
                            </button>
                          ))}
                        </div>
                        {horizon !== "month" && dates.length > 0 && (
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setHorizonIndex((i) => Math.max(0, i - 1))}
                              className="flex-1 rounded-full border border-[var(--border-subtle)] py-1 text-[12px] font-semibold hover:bg-[var(--accent-soft)]"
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
                              className="flex-1 rounded-full border border-[var(--border-subtle)] py-1 text-[12px] font-semibold hover:bg-[var(--accent-soft)]"
                            >
                              Next
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </FloatingPopover>
                </div>
              )}
            </div>

            <MagneticWrap>
              <button
                type="button"
                disabled={busy || isPublished}
                onClick={handleGenerate}
                title={
                  isPublished
                    ? "Reopen as a draft before rebuilding"
                    : "Build this month's schedule"
                }
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[13px] font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-45"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                {data?.exists ? "Rebuild draft" : "Build this month's schedule"}
              </button>
            </MagneticWrap>
          </div>

          {/* Expandable Filters Panel (Pod, Brand, Process, Employee) */}
          {showFilters && data?.exists && (
            <div className="pt-3 border-t border-[var(--border-subtle)] grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <select
                aria-label="Filter by pod"
                value={podFilter}
                onChange={(e) => setPodFilter(e.target.value)}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-2 text-[13px] font-medium"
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
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-2 text-[13px] font-medium"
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
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-2 text-[13px] font-medium"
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
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-2 text-[13px] font-medium"
              >
                <option value="ALL">All Employees</option>
                {(data.employees ?? []).map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Status Chips & Key Row (NO inline legend row!) */}
          {data?.exists && (
            <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  status={isPublished ? "covered" : "at_risk"}
                  label={isPublished ? "Published (Locked)" : "Draft"}
                />

                {effectiveViewTab !== "employee" && (
                  <>
                    <button
                      type="button"
                      aria-pressed={conflictsOnly}
                      onClick={() => {
                        setConflictsOnly((v) => !v);
                        setShowConflictsPanel((v) => !v);
                      }}
                      className={`inline-flex min-h-[36px] items-center gap-2 rounded-full border px-3.5 py-1 text-[13px] font-semibold transition-colors ${
                        conflictsOnly
                          ? "bg-[var(--status-gap-bg)] border-[var(--status-gap-border)] text-[var(--status-gap-text)]"
                          : "bg-[var(--bg-card-solid)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                      }`}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Gaps &amp; rules</span>
                      <span className="rounded-full bg-white/80 px-2 py-0.5 text-[12px] font-bold">
                        {gapCount + ruleIssueCount}
                      </span>
                    </button>

                    {riskCount > 0 && (
                      <button
                        type="button"
                        title={`${riskCount} ${riskCount === 1 ? "brand" : "brands"} without backup`}
                        onClick={() => setShowConflictsPanel((v) => !v)}
                        className="inline-flex min-h-[36px] items-center gap-2 rounded-full border border-[var(--status-risk-border)] bg-[var(--status-risk-bg)] px-3.5 py-1 text-[13px] font-semibold text-[var(--status-risk-text)] hover:opacity-90"
                      >
                        <span>Backup warnings</span>
                        <span className="rounded-full bg-white/80 px-2 py-0.5 text-[12px] font-bold">
                          {riskCount}
                        </span>
                      </button>
                    )}
                  </>
                )}

                {effectiveViewTab === "employee" && (
                  <select
                    aria-label="Choose team member"
                    value={focusedEmployee?.id ?? ""}
                    onChange={(e) => setEmployeeFilter(e.target.value)}
                    className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-1.5 text-[13px] font-medium"
                  >
                    {(data.employees ?? []).map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {effectiveViewTab !== "employee" && <RosterKeyPopover />}
            </div>
          )}
        </div>
      )}

      {isPublished && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--status-covered-border)] bg-[var(--status-covered-bg)] px-4 py-3 text-[13px] text-[var(--status-covered-text)]">
          <span className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Published schedule:</strong> Edits and repairs are locked. Open <strong>More</strong> to reopen as draft.
            </span>
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-2xl border border-[var(--status-gap-border)] bg-[var(--status-gap-bg)] px-4 py-3 text-[15px] text-[var(--status-gap-text)]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="rounded-full p-1"
          >
            <X className="h-4 w-4" />
          </button>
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
          {/* EMPLOYEE SINGLE-PERSON DETAIL VIEW: show only the calendar */}
          {effectiveViewTab === "employee" && focusedEmployee && (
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
          )}

          {/* COMPANY & POD VIEWS + BRAND/PROCESS MATRIX WITH OPTIONAL SIDE PANEL */}
          {effectiveViewTab !== "employee" && (
            <div className={showConflictsPanel ? "grid gap-5 lg:grid-cols-12 items-start" : ""}>
              <div className={showConflictsPanel ? "lg:col-span-8 min-w-0" : ""}>
                {/* COMPANY & POD VIEWS: STICKY EMPLOYEE × DATE ROSTER GRID */}
                {(effectiveViewTab === "company" || effectiveViewTab === "pod") && (
                  <div className="surface-card no-hover-lift overflow-auto max-h-[70vh]">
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
                                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)] border-b-2 border-b-[var(--bg-dark)]"
                                    : hol
                                      ? "bg-[var(--priority-normal-bg)] text-[var(--priority-normal-text)]"
                                      : isWeekend
                                        ? "bg-[#dce5f2] text-[var(--text-primary)]"
                                        : "bg-[var(--bg-card-solid)] text-[var(--text-main)]"
                                }`}
                              >
                                <div>{d.slice(8)}</div>
                                <div className="text-xs font-normal opacity-80">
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
                                <div className="font-semibold leading-snug">
                                  {emp.name}
                                </div>
                                <div className="text-xs font-normal text-[var(--text-muted)]">
                                  {emp.pod?.name ?? "No Pod"} · {emp.dailyWorkloadLimit} units max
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
                                const hasGap = cellConflicts.some(
                                  (c) =>
                                    c.conflictType === "NO_ONE_AVAILABLE" ||
                                    c.conflictType === "UNDERSTAFFED"
                                );
                                const hasRuleIssue =
                                  !hasGap &&
                                  cellConflicts.some(
                                    (c) =>
                                      c.conflictType === "WEEKLY_OFF_VIOLATION" ||
                                      c.conflictType === "EXCESS_WORKLOAD" ||
                                      c.conflictType === "LEAVE_CLASH"
                                  );
                                const dayWorkloadUnits =
                                  code === "W"
                                    ? bpIds.reduce((sum, id) => {
                                        const bp = allBrandProcesses.find((x) => x.id === id);
                                        return sum + (bp?.workloadWeight ?? 1);
                                      }, 0)
                                    : 0;
                                const bpNames = bpIds
                                  .map((id) => {
                                    const found = allBrandProcesses.find((x) => x.id === id);
                                    return found
                                      ? `${found.processName} at ${found.brandName}`
                                      : "";
                                  })
                                  .filter(Boolean)
                                  .join(", ");
                                const workloadText =
                                  code === "W"
                                    ? ` · Workload: ${dayWorkloadUnits} of ${emp.dailyWorkloadLimit} units`
                                    : "";
                                const plainTooltip = hasGap
                                  ? `Gap: ${cellConflicts[0]?.explanation ?? "Nobody covers a process on this day"}${workloadText}`
                                  : hasRuleIssue
                                    ? `Rule issue: ${cellConflicts[0]?.explanation ?? "Rule warning on this day"}${workloadText}`
                                    : code === "W"
                                      ? `${ROSTER_STATUS_META.W.label}${
                                          bpNames ? ` — ${bpNames}` : " (standby)"
                                        }${workloadText}`
                                      : `${ROSTER_STATUS_META[code].label} — ${ROSTER_STATUS_META[code].description}`;

                                return (
                                  <td
                                    key={d}
                                    className={`border-b border-r border-[var(--border-subtle)] p-1.5 text-center align-middle ${
                                      lastUpdatedCellKey === `${emp.id}::${d}`
                                        ? "cell-flash"
                                        : isToday
                                          ? "bg-[var(--accent-primary)]/25 border-x-2 border-x-[var(--accent-primary)]"
                                          : isWeekend
                                            ? "bg-[#e4ecf6]"
                                            : "bg-[var(--bg-card-solid)]"
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingCell({ employee: emp, dateStr: d })
                                      }
                                      title={`${emp.name} on ${d}: ${plainTooltip}`}
                                      className="inline-flex items-center justify-center rounded-xl"
                                    >
                                      <RosterStatusPill
                                        code={code}
                                        variant="grid"
                                        hasGap={hasGap}
                                        hasRuleIssue={hasRuleIssue}
                                        hasManualEdit={Boolean(st?.isManualOverride)}
                                        tooltip={plainTooltip}
                                      />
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
                  <div className="surface-card no-hover-lift overflow-auto max-h-[70vh]">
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
                                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)] border-b-2 border-b-[var(--bg-dark)]"
                                    : hol
                                      ? "bg-[var(--priority-normal-bg)] text-[var(--priority-normal-text)]"
                                      : isWeekend
                                        ? "bg-[#dce5f2] text-[var(--text-primary)]"
                                        : "bg-[var(--bg-card-solid)] text-[var(--text-main)]"
                                }`}
                              >
                                <div>{d.slice(8)}</div>
                                <div className="text-xs font-normal opacity-80">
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
                                <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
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
                                      className={`border-b border-r border-[var(--border-subtle)] p-1.5 text-center align-middle ${
                                        isToday ? "bg-[var(--accent-primary)]/25 border-x-2 border-x-[var(--accent-primary)]" : "bg-[#e4ecf6]"
                                      }`}
                                      title={req.reason}
                                    >
                                      <span className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--priority-low-border)] bg-[var(--priority-low-bg)] px-2 py-1 text-xs font-medium text-[var(--priority-low-text)]">
                                        Off
                                      </span>
                                    </td>
                                  );
                                }

                                const isGap = assigned.length < req.requiredStaff;
                                const cellStyle = isGap
                                  ? "bg-[var(--status-gap-bg)] text-[var(--status-gap-text)] border-[var(--status-gap-border)]"
                                  : !hasBackup
                                    ? "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)] border-[var(--status-risk-border)]"
                                    : "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)] border-[var(--status-covered-border)]";

                                return (
                                  <td
                                    key={d}
                                    className={`border-b border-r border-[var(--border-subtle)] p-1.5 text-center align-middle ${
                                      isToday
                                        ? "bg-[var(--accent-primary)]/25 border-x-2 border-x-[var(--accent-primary)]"
                                        : isWeekend
                                          ? "bg-[#e4ecf6]"
                                          : "bg-[var(--bg-card-solid)]"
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
                                      className={`w-full rounded-xl border px-2 py-1 text-xs font-semibold ${cellStyle}`}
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
                        Coverage &amp; warnings
                      </h2>
                      <p className="text-xs text-[var(--text-on-dark-muted)]">
                        {gapCount} {gapCount === 1 ? "gap" : "gaps"} · {ruleIssueCount} rule{" "}
                        {ruleIssueCount === 1 ? "issue" : "issues"} · {backupWarningCount}{" "}
                        {backupWarningCount === 1 ? "brand" : "brands"} without backup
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
                    {orderedPanelConflicts.length === 0 ? (
                      <p className="rounded-2xl bg-[var(--bg-card-solid)] p-4 text-xs font-medium text-[var(--status-covered)]">
                        Everything looks healthy for {monthKey}.
                      </p>
                    ) : (
                      orderedPanelConflicts.slice(0, 25).map((c, idx) => (
                        <div
                          key={`${c.date}-${c.conflictType}-${idx}`}
                          className="rounded-2xl bg-[var(--bg-card-solid)] p-3 space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <StatusBadge
                              status={
                                c.conflictType === "NO_ONE_AVAILABLE" ||
                                c.conflictType === "UNDERSTAFFED"
                                  ? "gap"
                                  : c.severity === "GAP" || c.severity === "AT_RISK"
                                    ? "at_risk"
                                    : "info"
                              }
                              label={
                                c.conflictType === "NO_ONE_AVAILABLE" ||
                                c.conflictType === "UNDERSTAFFED"
                                  ? "Gap"
                                  : c.severity === "GAP"
                                    ? "Rule issue"
                                    : c.conflictType === "NO_BACKUP_RISK"
                                      ? "Backup warning"
                                      : c.severity === "AT_RISK"
                                        ? "At risk"
                                        : "Note"
                              }
                            />
                            <span className="font-semibold text-[var(--text-muted)]">
                              {c.conflictType === "NO_BACKUP_RISK"
                                ? "Standing risk"
                                : c.date.slice(0, 10)}
                            </span>
                          </div>
                          <p className="text-[var(--text-main)] leading-relaxed">
                            {formatHumanText(c.explanation)}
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
          onSaved={async () => {
            if (editingCell) {
              setLastUpdatedCellKey(`${editingCell.employee.id}::${editingCell.dateStr}`);
            }
            await loadRoster(monthKey);
          }}
        />
      )}

      {/* Brand/Process Cell Inspector Side Panel */}
      {inspectBpCell && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bp-inspect-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectBpCell(null);
          }}
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
        >
          <div className="h-full w-full max-w-md overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-6 shadow-2xl space-y-5">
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
