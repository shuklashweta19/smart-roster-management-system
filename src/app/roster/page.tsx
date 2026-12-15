"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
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
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { useViewMode } from "@/components/ViewModeContext";
import { EmployeeCalendar } from "@/components/EmployeeCalendar";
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

const CODE_STYLES: Record<DayStatusCode, string> = {
  W: "bg-emerald-50 text-emerald-900 border-emerald-200",
  WO: "bg-slate-100 text-slate-700 border-slate-300",
  L: "bg-amber-50 text-amber-900 border-amber-300",
  H: "bg-sky-50 text-sky-900 border-sky-200",
  CO: "bg-teal-50 text-teal-900 border-teal-300",
};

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
      if (!res.ok) throw new Error(json.error ?? "Failed to generate roster.");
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

  const dates = data?.dates ?? [];
  const conflicts = data?.roster?.conflicts ?? [];
  const gapCount = conflicts.filter((c) => c.severity === "GAP").length;
  const riskCount = conflicts.filter((c) => c.severity === "AT_RISK").length;

  const focusedEmployee =
    effectiveViewTab === "employee"
      ? filteredEmployees[0] ?? data?.employees?.[0] ?? null
      : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Monthly Roster
            </h1>
            {data?.exists && (
              <StatusBadge
                status={isPublished ? "covered" : "at_risk"}
                label={isPublished ? "Published (Locked)" : "Draft"}
              />
            )}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {viewMode === "MANAGER"
              ? "Click any cell to adjust status or brand coverage with instant re-validation."
              : "Read-only personal schedule and brand coverage assignments."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="roster-month" className="visually-hidden">
            Select Month
          </label>
          <input
            id="roster-month"
            type="month"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
          />

          {viewMode === "MANAGER" && (
            <>
              <button
                type="button"
                disabled={busy || isPublished}
                onClick={handleGenerate}
                title={
                  isPublished
                    ? "Move roster to Draft before regenerating"
                    : "Generate deterministic monthly draft"
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#111111] px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-45"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                {data?.exists ? "Regenerate Draft" : "Generate Roster"}
              </button>

              {data?.exists && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRevalidate}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    Re-Validate
                  </button>

                  {isPublished ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleStatusToggle("DRAFT")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100"
                    >
                      <Unlock className="h-4 w-4" aria-hidden="true" />
                      Reopen as Draft
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleStatusToggle("PUBLISHED")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                    >
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      Publish Roster
                    </button>
                  )}
                </>
              )}
            </>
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

      {/* 5 Views Switcher */}
      {viewMode === "MANAGER" && (
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist">
          {[
            { id: "company" as const, label: "Company", icon: Building2 },
            { id: "pod" as const, label: "Pod", icon: Shield },
            { id: "brand" as const, label: "Brand", icon: Store },
            { id: "process" as const, label: "Process", icon: Layers },
            { id: "employee" as const, label: "Employee", icon: User },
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
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium ${
                  active
                    ? "bg-[#111111] text-white"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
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
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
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
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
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
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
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
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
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
                  className="text-xs font-medium text-[#065F46] hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}

          {/* Legend & Conflict Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-slate-700">Legend:</span>
              <span className="rounded border px-2 py-0.5 font-semibold bg-emerald-50 text-emerald-900 border-emerald-200">
                W = Working
              </span>
              <span className="rounded border px-2 py-0.5 font-semibold bg-slate-100 text-slate-700 border-slate-300">
                WO = Weekly Off
              </span>
              <span className="rounded border px-2 py-0.5 font-semibold bg-amber-50 text-amber-900 border-amber-300">
                L = Leave
              </span>
              <span className="rounded border px-2 py-0.5 font-semibold bg-sky-50 text-sky-900 border-sky-200">
                H = Holiday
              </span>
              <span className="rounded border px-2 py-0.5 font-semibold bg-teal-50 text-teal-900 border-teal-300">
                CO = Comp-Off
              </span>
              <span className="inline-flex items-center gap-1 text-slate-600">
                <span className="h-2 w-2 rounded-full bg-[#111111]" /> Manual Edit
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowConflictsPanel((p) => !p)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50"
            >
              <StatusBadge
                status={gapCount > 0 ? "gap" : riskCount > 0 ? "at_risk" : "covered"}
                label={`${gapCount} Gaps · ${riskCount} At Risk`}
              />
              <span className="font-medium text-slate-700">
                {showConflictsPanel ? "Hide" : "Inspect"}
              </span>
            </button>
          </div>

          {showConflictsPanel && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 max-h-64 overflow-y-auto">
              <p className="text-xs font-semibold text-slate-800">
                Active Roster Conflicts ({conflicts.length})
              </p>
              {conflicts.length === 0 ? (
                <p className="text-xs text-emerald-700">
                  Zero conflicts detected for {monthKey}.
                </p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {conflicts.map((c, idx) => (
                    <li
                      key={`${c.date}-${c.conflictType}-${idx}`}
                      className="flex flex-wrap items-start gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2"
                    >
                      <StatusBadge
                        status={
                          c.severity === "GAP"
                            ? "gap"
                            : c.severity === "AT_RISK"
                              ? "at_risk"
                              : "info"
                        }
                        label={c.conflictType}
                      />
                      <span className="font-semibold text-slate-700">
                        {c.date.slice(0, 10)}
                      </span>
                      <span className="text-slate-700">{c.explanation}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading monthly roster...
        </div>
      ) : !data?.exists ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-600" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            No roster generated for {monthKey}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Click <strong>Generate Roster</strong> above to create the deterministic monthly schedule.
          </p>
        </div>
      ) : (
        <>
          {/* EMPLOYEE SINGLE-PERSON DETAIL VIEW */}
          {effectiveViewTab === "employee" && focusedEmployee && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      {focusedEmployee.name}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {focusedEmployee.pod?.name ?? "No Pod"} · Daily limit:{" "}
                      {focusedEmployee.dailyWorkloadLimit} units
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <div className="inline-flex rounded-xl bg-[#F5F6F5] p-1 mr-2">
                      <button
                        type="button"
                        onClick={() => setEmpCalMode("calendar")}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                          empCalMode === "calendar"
                            ? "bg-white text-zinc-900 shadow-xs"
                            : "text-zinc-500"
                        }`}
                      >
                        Clean Calendar
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmpCalMode("cards")}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                          empCalMode === "cards"
                            ? "bg-white text-zinc-900 shadow-xs"
                            : "text-zinc-500"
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
                        <span
                          key={code}
                          className={`rounded-md border px-2.5 py-1 font-semibold ${CODE_STYLES[code]}`}
                        >
                          {code}: {cnt}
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
                        <span className="text-xs font-semibold text-slate-800">
                          {d.slice(5)} ({dow})
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 text-xs font-bold ${CODE_STYLES[code]}`}
                        >
                          {code}
                        </span>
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

          {/* COMPANY & POD VIEWS: STICKY EMPLOYEE × DATE ROSTER GRID */}
          {(effectiveViewTab === "company" || effectiveViewTab === "pod") && (
            <div className="overflow-auto max-h-[70vh] rounded-xl border border-slate-200 bg-white shadow-2xs">
              <table className="border-collapse text-xs min-w-max w-full">
                <caption className="visually-hidden">
                  Monthly employee roster grid for {monthKey}
                </caption>
                <thead className="sticky top-0 z-20 bg-slate-50">
                  <tr>
                    <th
                      scope="col"
                      className="sticky left-0 z-30 min-w-52 border-b border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-left font-semibold text-slate-700"
                    >
                      Employee (Pod · Limit)
                    </th>
                    {dates.map((d) => {
                      const dowIdx = new Date(`${d}T00:00:00.000Z`).getUTCDay();
                      const hol = holidayMap.get(d);
                      const isSun = dowIdx === 0;
                      return (
                        <th
                          key={d}
                          scope="col"
                          title={hol ? hol.name : d}
                          className={`min-w-12 border-b border-r border-slate-200 px-1.5 py-2 text-center font-semibold ${
                            hol
                              ? "bg-sky-50 text-sky-900"
                              : isSun
                                ? "bg-slate-100 text-slate-700"
                                : "text-slate-700"
                          }`}
                        >
                          <div>{d.slice(8)}</div>
                          <div className="text-[10px] font-normal text-slate-500">
                            {DAY_NAMES[dowIdx]}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredEmployees.length === 0 ? (
                    <tr>
                      <td
                        colSpan={dates.length + 1}
                        className="p-8 text-center text-sm text-slate-500"
                      >
                        No employees match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredEmployees.map((emp) => (
                      <tr key={emp.id} className="hover:bg-slate-50/70">
                        <th
                          scope="row"
                          className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2 text-left font-medium text-slate-900"
                        >
                          <div className="truncate max-w-48 font-semibold">
                            {emp.name}
                          </div>
                          <div className="text-[11px] font-normal text-slate-500">
                            {emp.pod?.name ?? "No Pod"} · Max {emp.dailyWorkloadLimit}u
                          </div>
                        </th>
                        {dates.map((d) => {
                          const st = dayStatusMap.get(`${emp.id}::${d}`);
                          const code = st?.statusCode ?? "W";
                          const bpIds =
                            assignmentsByEmpDate.get(`${emp.id}::${d}`) ?? [];
                          const cellConflicts =
                            conflictsByEmpDate.get(`${emp.id}::${d}`) ?? [];
                          const hasGap = cellConflicts.some((c) => c.severity === "GAP");

                          return (
                            <td
                              key={d}
                              className="border-r border-slate-100 p-1 text-center align-middle"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingCell({ employee: emp, dateStr: d })
                                }
                                title={`${emp.name} on ${d}: ${code} (${bpIds.length} assignments)`}
                                className={`relative w-full rounded-md border px-1 py-1 text-[11px] font-semibold transition-transform hover:scale-105 ${
                                  CODE_STYLES[code]
                                } ${hasGap ? "ring-2 ring-red-500" : ""}`}
                              >
                                <div>{code}</div>
                                {code === "W" && (
                                  <div className="text-[10px] font-normal opacity-80">
                                    {bpIds.length}p
                                  </div>
                                )}
                                {st?.isManualOverride && (
                                  <span
                                    aria-label="Manual override"
                                    className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-[#111111]"
                                  />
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
            <div className="overflow-auto max-h-[70vh] rounded-xl border border-slate-200 bg-white shadow-2xs">
              <table className="border-collapse text-xs min-w-max w-full">
                <caption className="visually-hidden">
                  Brand-process daily coverage matrix for {monthKey}
                </caption>
                <thead className="sticky top-0 z-20 bg-slate-50">
                  <tr>
                    <th
                      scope="col"
                      className="sticky left-0 z-30 min-w-56 border-b border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-left font-semibold text-slate-700"
                    >
                      Brand · Process
                    </th>
                    {dates.map((d) => {
                      const dowIdx = new Date(`${d}T00:00:00.000Z`).getUTCDay();
                      const hol = holidayMap.get(d);
                      return (
                        <th
                          key={d}
                          scope="col"
                          className={`min-w-12 border-b border-r border-slate-200 px-1.5 py-2 text-center font-semibold ${
                            hol ? "bg-sky-50 text-sky-900" : "text-slate-700"
                          }`}
                        >
                          <div>{d.slice(8)}</div>
                          <div className="text-[10px] font-normal text-slate-500">
                            {DAY_NAMES[dowIdx]}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredBrandProcesses.map((bp) => {
                    const hasBackup = bp.assignments.some(
                      (a) => a.assignmentType === "BACKUP"
                    );
                    return (
                      <tr key={bp.id} className="hover:bg-slate-50/70">
                        <th
                          scope="row"
                          className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2 text-left font-medium text-slate-900"
                        >
                          <div className="font-semibold">{bp.brandName}</div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                            <span className="font-mono font-bold text-[#065F46]">
                              {bp.processCode}
                            </span>
                            <span>· Min {bp.minStaff}</span>
                            {!hasBackup && (
                              <span className="text-amber-700 font-medium">
                                · No backup
                              </span>
                            )}
                          </div>
                        </th>
                        {dates.map((d) => {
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
                                className="border-r border-slate-100 bg-slate-50 p-1 text-center text-[10px] text-slate-400"
                                title={req.reason}
                              >
                                Off
                              </td>
                            );
                          }

                          const isGap = assigned.length < req.requiredStaff;
                          const cellStyle = isGap
                            ? "bg-red-50 text-red-900 border-red-300"
                            : !hasBackup
                              ? "bg-amber-50 text-amber-900 border-amber-200"
                              : "bg-emerald-50 text-emerald-900 border-emerald-200";

                          return (
                            <td
                              key={d}
                              className="border-r border-slate-100 p-1 text-center"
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
                                className={`w-full rounded-md border px-1 py-1 text-[11px] font-semibold ${cellStyle}`}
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 id="bp-inspect-title" className="text-base font-semibold text-slate-900">
                  {inspectBpCell.brandName} ({inspectBpCell.processCode}) —{" "}
                  {inspectBpCell.dateStr}
                </h2>
                <p className="text-xs text-slate-500">
                  Required: {inspectBpCell.requiredStaff} · {inspectBpCell.reason}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectBpCell(null)}
                aria-label="Close modal"
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">Assigned Operators</p>
              {(
                assignmentsByBpDate.get(
                  `${inspectBpCell.bpId}::${inspectBpCell.dateStr}`
                ) ?? []
              ).map((a) => {
                const emp = empById.get(a.employeeId);
                return (
                  <div
                    key={a.employeeId}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-slate-900">
                      {emp?.name ?? a.employeeId}{" "}
                      {a.isReplacement && (
                        <span className="text-[#065F46]">(Cover)</span>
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
                        className="text-xs font-medium text-[#065F46] hover:underline"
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
