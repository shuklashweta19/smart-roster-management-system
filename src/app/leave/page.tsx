"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Check,
  XCircle,
  Trash2,
  CalendarOff,
  Award,
  CalendarCheck,
  Sparkles,
  CalendarDays,
  X,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { PillTabs } from "@/components/PillTabs";
import { CollapsibleSection, SidePanel } from "@/components/SidePanel";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { MagneticWrap } from "@/components/MotionEffects";
import {
  EmployeeCalendar,
  type EmployeeCalendarDayInfo,
} from "@/components/EmployeeCalendar";
import { LEAVE_STATUS_LABELS, LEAVE_TYPE_LABELS } from "@/lib/types";
import { formatDateISO } from "@/lib/validators";
import { formatHumanText } from "@/lib/humanText";
import {
  fetchJsonCached,
  getCached,
  invalidateCacheDomains,
} from "@/lib/clientCache";

interface LeaveItem {
  id: string;
  employeeId: string;
  startDate: string;
  endDate: string;
  leaveType: "PLANNED" | "SICK" | "EMERGENCY" | "COMP_OFF";
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  reason: string | null;
  employee: {
    id: string;
    name: string;
    pod: { name: string } | null;
  };
  compOff: { id: string; earnedDate: string } | null;
}

interface CompOffItem {
  id: string;
  employeeId: string;
  earnedDate: string;
  expiresAt: string;
  reason: string;
  status: "AVAILABLE" | "USED" | "EXPIRED";
  usedDate: string | null;
  employee: { id: string; name: string };
}

interface HolidayItem {
  id: string;
  date: string;
  name: string;
  isOptional: boolean;
}

interface SimulationResult {
  rosterExists: boolean;
  monthKey: string;
  impactLevel: "SAFE" | "RISKY" | "BLOCKED";
  summary: string;
  affectedDates: string[];
  newGapsCount: number;
  newGaps: Array<{ date: string; title: string; explanation: string }>;
  coveredChanges: Array<{
    date: string;
    brandName: string;
    processCode: string;
    coveredBy: string;
  }>;
}

export default function LeavePage() {
  const { viewMode, selectedEmployeeId, employees } = useViewMode();
  const [tab, setTab] = useState<"leaves" | "calendar" | "holidays" | "compoffs">(
    "leaves"
  );
  const [leaves, setLeaves] = useState<LeaveItem[]>(
    () => getCached<LeaveItem[]>("leaves:all") ?? []
  );
  const [compOffs, setCompOffs] = useState<CompOffItem[]>(
    () => getCached<CompOffItem[]>("compOffs:all") ?? []
  );
  const [holidays, setHolidays] = useState<HolidayItem[]>(
    () => getCached<HolidayItem[]>("holidays:all") ?? []
  );
  const [loading, setLoading] = useState(() => !getCached<LeaveItem[]>("leaves:all"));
  const [error, setError] = useState<string | null>(null);

  // Leave modal
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    employeeId: "",
    startDate: "2026-12-22",
    endDate: "2026-12-22",
    leaveType: "PLANNED" as "PLANNED" | "SICK" | "EMERGENCY" | "COMP_OFF",
    compOffId: "",
    reason: "",
  });

  // Read-Only What-If Preview Panel (triggered directly from a Leave Request)
  const [previewTargetLeave, setPreviewTargetLeave] = useState<LeaveItem | null>(null);
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  // Leave-Friendly Calendar State
  const [calMonth, setCalMonth] = useState("2026-12");
  const [calEmployeeId, setCalEmployeeId] = useState("");
  const [richCalDays, setRichCalDays] = useState<EmployeeCalendarDayInfo[]>([]);
  const [calExists, setCalExists] = useState(true);
  const [calLoading, setCalLoading] = useState(false);

  // Holiday quick add
  const [holidayForm, setHolidayForm] = useState({
    date: "",
    name: "",
    isOptional: false,
  });

  // Comp-off quick grant
  const [compOffForm, setCompOffForm] = useState({
    employeeId: "",
    earnedDate: "",
    reason: "",
  });

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!leaveModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLeaveModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [leaveModalOpen]);

  const loadLeaves = useCallback(async (forceRefresh = false) => {
    setError(null);
    const cached = !forceRefresh ? getCached<LeaveItem[]>("leaves:all") : undefined;
    if (cached) {
      setLeaves(cached);
      setLoading(false);
    }
    try {
      const lData = await fetchJsonCached<LeaveItem[]>("/api/leaves", {
        key: "leaves:all",
        staleAfterMs: 120_000,
        forceRefresh,
        onBackgroundUpdate: setLeaves,
      });
      setLeaves(lData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load leave requests.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHolidays = useCallback(async (forceRefresh = false) => {
    try {
      const hData = await fetchJsonCached<HolidayItem[]>("/api/holidays", {
        key: "holidays:all",
        staleAfterMs: 180_000,
        forceRefresh,
        onBackgroundUpdate: setHolidays,
      });
      setHolidays(hData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load holidays.");
    }
  }, []);

  const loadCompOffs = useCallback(async (forceRefresh = false) => {
    try {
      const cData = await fetchJsonCached<CompOffItem[]>("/api/comp-offs", {
        key: "compOffs:all",
        staleAfterMs: 120_000,
        forceRefresh,
        onBackgroundUpdate: setCompOffs,
      });
      setCompOffs(cData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load comp-offs.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadLeaves(false);
    });
    return () => {
      active = false;
    };
  }, [loadLeaves]);

  useEffect(() => {
    if (tab !== "holidays" && tab !== "compoffs" && !leaveModalOpen) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      if (tab === "holidays") {
        void loadHolidays(false);
      } else if (tab === "compoffs" || leaveModalOpen) {
        void loadCompOffs(false);
      }
    });
    return () => {
      active = false;
    };
  }, [tab, leaveModalOpen, loadHolidays, loadCompOffs]);

  const effectiveCalEmployee =
    viewMode === "EMPLOYEE" && selectedEmployeeId
      ? selectedEmployeeId
      : calEmployeeId || employees[0]?.id || "";

  useEffect(() => {
    if (tab !== "calendar" || !effectiveCalEmployee) return;
    let active = true;
    const calKey = `leaveCalendar:${effectiveCalEmployee}:${calMonth}`;

    (async () => {
      await Promise.resolve();
      if (!active) return;
      const cachedCal = getCached<{ rosterExists: boolean; richDays: EmployeeCalendarDayInfo[] }>(
        calKey
      );
      if (cachedCal) {
        setCalExists(Boolean(cachedCal.rosterExists));
        setRichCalDays(cachedCal.richDays ?? []);
        setCalLoading(false);
      } else {
        setCalLoading(true);
      }
      try {
        const json = await fetchJsonCached<{
          rosterExists: boolean;
          richDays: EmployeeCalendarDayInfo[];
        }>(
          `/api/leaves/calendar?employeeId=${encodeURIComponent(effectiveCalEmployee)}&month=${encodeURIComponent(calMonth)}`,
          {
            key: calKey,
            staleAfterMs: 120_000,
            onBackgroundUpdate: (updated) => {
              if (!active) return;
              setCalExists(Boolean(updated.rosterExists));
              setRichCalDays(updated.richDays ?? []);
            },
          }
        );
        if (!active) return;
        setCalExists(Boolean(json.rosterExists));
        setRichCalDays(json.richDays ?? []);
      } catch {
        if (active) setError("Failed to load leave-friendly calendar.");
      } finally {
        if (active) setCalLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [tab, effectiveCalEmployee, calMonth]);

  const runSimulation = async (payload: {
    employeeId: string;
    startDate: string;
    endDate: string;
    leaveType: "PLANNED" | "SICK" | "EMERGENCY" | "COMP_OFF";
  }) => {
    setSimLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/leaves/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Simulation failed.");
      setSimResult(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simulation failed.");
    } finally {
      setSimLoading(false);
    }
  };

  const openLeaveModal = () => {
    const defaultEmp =
      viewMode === "EMPLOYEE" && selectedEmployeeId
        ? selectedEmployeeId
        : employees[0]?.id ?? "";
    setLeaveForm({
      employeeId: defaultEmp,
      startDate: "2026-12-22",
      endDate: "2026-12-22",
      leaveType: "PLANNED",
      compOffId: "",
      reason: "",
    });
    setLeaveModalOpen(true);
  };

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...leaveForm,
          endDate:
            leaveForm.leaveType === "COMP_OFF"
              ? leaveForm.startDate
              : leaveForm.endDate,
          status: "PENDING",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to submit leave request.");
      setLeaveModalOpen(false);
      invalidateCacheDomains([
        "leaves",
        "compOffs",
        "leaveCalendar",
        "overview",
        "roster",
        "insights",
        "bandwidth",
        "history",
      ]);
      await loadLeaves(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit leave.");
    } finally {
      setSaving(false);
    }
  };

  const updateLeaveStatus = async (
    id: string,
    status: "APPROVED" | "REJECTED" | "CANCELLED"
  ) => {
    setError(null);
    const res = await fetch(`/api/leaves/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to update leave status.");
      return;
    }
    invalidateCacheDomains([
      "leaves",
      "compOffs",
      "leaveCalendar",
      "overview",
      "roster",
      "insights",
      "bandwidth",
      "history",
    ]);
    await loadLeaves(true);
  };

  const deleteLeave = async (id: string) => {
    if (!confirm("Delete this leave request?")) return;
    const res = await fetch(`/api/leaves/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setError("Failed to delete leave request.");
      return;
    }
    invalidateCacheDomains([
      "leaves",
      "compOffs",
      "leaveCalendar",
      "overview",
      "roster",
      "insights",
      "bandwidth",
      "history",
    ]);
    await loadLeaves(true);
  };

  const addHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/holidays", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(holidayForm),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to add public holiday.");
      return;
    }
    setHolidayForm({ date: "", name: "", isOptional: false });
    invalidateCacheDomains(["holidays", "roster", "overview", "insights", "leaveCalendar"]);
    await loadHolidays(true);
  };

  const deleteHoliday = async (id: string) => {
    const res = await fetch(`/api/holidays/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setError("Failed to delete holiday.");
      return;
    }
    invalidateCacheDomains(["holidays", "roster", "overview", "insights", "leaveCalendar"]);
    await loadHolidays(true);
  };

  const addCompOff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/comp-offs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(compOffForm),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to add comp-off.");
      return;
    }
    setCompOffForm({ employeeId: "", earnedDate: "", reason: "" });
    invalidateCacheDomains(["compOffs", "leaves", "roster", "overview"]);
    await loadCompOffs(true);
  };

  const visibleLeaves =
    viewMode === "EMPLOYEE" && selectedEmployeeId
      ? leaves.filter((l) => l.employeeId === selectedEmployeeId)
      : leaves;

  const visibleCompOffs =
    viewMode === "EMPLOYEE" && selectedEmployeeId
      ? compOffs.filter((c) => c.employeeId === selectedEmployeeId)
      : compOffs;

  const availableCompOffsForForm = compOffs.filter(
    (c) => c.employeeId === leaveForm.employeeId && c.status === "AVAILABLE"
  );

  return (
    <div className="space-y-6">
      <PageHeaderConfig
        title="Leave"
        subtitle={
          viewMode === "MANAGER"
            ? "Preview leave impact before approving and manage comp-offs & holidays."
            : "Check safe days for time off, submit requests and view holidays."
        }
        helpAnchor="leave"
        actions={
          <MagneticWrap>
            <button
              type="button"
              onClick={openLeaveModal}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Request time off
            </button>
          </MagneticWrap>
        }
      />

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

      <PillTabs
        ariaLabel="Leave and time off sections"
        value={tab}
        onChange={(next) => setTab(next as typeof tab)}
        items={[
          {
            id: "leaves",
            label: "Requests",
            count: visibleLeaves.length,
            icon: CalendarOff,
          },
          {
            id: "calendar",
            label: "Calendar",
            icon: CalendarDays,
          },
          {
            id: "holidays",
            label: "Holidays",
            count: holidays.length > 0 ? holidays.length : undefined,
            icon: CalendarCheck,
          },
          {
            id: "compoffs",
            label: "Comp-offs",
            count: visibleCompOffs.length > 0 ? visibleCompOffs.length : undefined,
            icon: Award,
          },
        ]}
      />

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading records...
        </div>
      ) : (
        <>
          {/* LEAVE REQUESTS TAB */}
          {tab === "leaves" && (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
                {visibleLeaves.length === 0 ? (
                  <p className="p-8 text-center text-sm text-slate-500">
                    No leave requests found.
                  </p>
                ) : (
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <caption className="visually-hidden">Leave requests</caption>
                    <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-600">
                      <tr>
                        <th scope="col" className="px-4 py-3">Employee</th>
                        <th scope="col" className="px-4 py-3">Dates</th>
                        <th scope="col" className="px-4 py-3">Type</th>
                        <th scope="col" className="px-4 py-3">Reason</th>
                        <th scope="col" className="px-4 py-3">Status</th>
                        <th scope="col" className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {visibleLeaves.map((leave) => {
                        const badgeStatus =
                          leave.status === "APPROVED"
                            ? "covered"
                            : leave.status === "PENDING"
                              ? "at_risk"
                              : "info";
                        return (
                          <tr key={leave.id}>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">
                                {leave.employee.name}
                              </p>
                              <p className="text-xs text-slate-500">
                                {leave.employee.pod?.name ?? "No Pod"}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                              {formatDateISO(leave.startDate)}
                              {formatDateISO(leave.startDate) !==
                              formatDateISO(leave.endDate)
                                ? ` → ${formatDateISO(leave.endDate)}`
                                : ""}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-700">
                              {LEAVE_TYPE_LABELS[leave.leaveType]}
                              {leave.compOff && (
                                <span className="block text-xs text-[var(--status-covered)]">
                                  Earned {formatDateISO(leave.compOff.earnedDate)}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 max-w-xs">
                              {leave.reason ?? "—"}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge
                                status={badgeStatus}
                                label={LEAVE_STATUS_LABELS[leave.status]}
                              />
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                              {viewMode === "MANAGER" && leave.status === "PENDING" && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPreviewTargetLeave(leave);
                                      void runSimulation({
                                        employeeId: leave.employeeId,
                                        startDate: formatDateISO(leave.startDate),
                                        endDate: formatDateISO(leave.endDate),
                                        leaveType: leave.leaveType,
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--text-main)] hover:opacity-85"
                                  >
                                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                                    Preview impact
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateLeaveStatus(leave.id, "APPROVED")}
                                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                                  >
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateLeaveStatus(leave.id, "REJECTED")}
                                    className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                                  >
                                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                    Reject
                                  </button>
                                </>
                              )}
                              {leave.status !== "CANCELLED" && (
                                <button
                                  type="button"
                                  onClick={() => updateLeaveStatus(leave.id, "CANCELLED")}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                                >
                                  Cancel
                                </button>
                              )}
                              {viewMode === "MANAGER" && (
                                <button
                                  type="button"
                                  onClick={() => deleteLeave(leave.id)}
                                  aria-label={`Delete leave for ${leave.employee.name}`}
                                  className="inline-flex items-center rounded-md border border-red-200 p-1 text-red-700 hover:bg-red-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Side / Slide-Over Read-Only Preview Panel */}
              {previewTargetLeave && (
                <SidePanel
                  title="Preview impact"
                  subtitle={`Read-only check for ${previewTargetLeave.employee.name} (${formatDateISO(previewTargetLeave.startDate)} → ${formatDateISO(previewTargetLeave.endDate)})`}
                  badges={
                    simResult ? (
                      <StatusBadge
                        status={
                          simResult.impactLevel === "SAFE"
                            ? "covered"
                            : simResult.impactLevel === "RISKY"
                            ? "at_risk"
                            : "gap"
                        }
                        label={
                          simResult.impactLevel === "SAFE"
                            ? "Safe"
                            : simResult.impactLevel === "RISKY"
                            ? "Risky"
                            : "Blocked"
                        }
                      />
                    ) : undefined
                  }
                  summaryFacts={[
                    { label: "Month", value: simResult?.monthKey ?? "..." },
                    {
                      label: "New gaps",
                      value: simResult ? String(simResult.newGapsCount) : "—",
                    },
                    {
                      label: "Cover shifts",
                      value: simResult ? String(simResult.coveredChanges.length) : "—",
                    },
                  ]}
                  maxWidthClass="max-w-lg"
                  onClose={() => setPreviewTargetLeave(null)}
                  secondaryFooter={
                    viewMode === "MANAGER" && previewTargetLeave.status === "PENDING" ? (
                      <button
                        type="button"
                        onClick={() => {
                          void updateLeaveStatus(previewTargetLeave.id, "REJECTED");
                          setPreviewTargetLeave(null);
                        }}
                        className="rounded-full border border-[var(--status-gap-border)] px-4 py-2 text-[14px] font-semibold text-[var(--status-gap-text)] hover:bg-[var(--status-gap-bg)]"
                      >
                        Reject
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPreviewTargetLeave(null)}
                        className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-[14px] font-semibold text-[var(--text-primary)]"
                      >
                        Close
                      </button>
                    )
                  }
                  primaryFooter={
                    viewMode === "MANAGER" && previewTargetLeave.status === "PENDING" ? (
                      <button
                        type="button"
                        onClick={() => {
                          void updateLeaveStatus(previewTargetLeave.id, "APPROVED");
                          setPreviewTargetLeave(null);
                        }}
                        className="rounded-full bg-[var(--accent-primary)] px-5 py-2.5 text-[14px] font-bold text-[var(--accent-primary-text)] hover:opacity-90"
                      >
                        Approve request
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPreviewTargetLeave(null)}
                        className="rounded-full bg-[var(--accent-primary)] px-5 py-2.5 text-[14px] font-bold text-[var(--accent-primary-text)]"
                      >
                        Done
                      </button>
                    )
                  }
                >
                  {simLoading ? (
                    <p className="py-8 text-center text-[15px] text-[var(--text-muted)]">
                      Checking schedule impact...
                    </p>
                  ) : simResult ? (
                    <>
                      <CollapsibleSection title="Overview" defaultOpen>
                        <p className="text-[15px] text-[var(--text-primary)]">
                          {formatHumanText(simResult.summary)}
                        </p>
                      </CollapsibleSection>

                      <CollapsibleSection
                        title="Coverage impact & cover shifts"
                        badge={simResult.newGaps.length + simResult.coveredChanges.length}
                        defaultOpen={false}
                      >
                        {simResult.newGaps.length === 0 && simResult.coveredChanges.length === 0 ? (
                          <p className="text-[15px] text-[var(--status-covered-text)]">
                            No coverage gaps or replacement shifts needed.
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {simResult.newGaps.length > 0 && (
                              <div className="rounded-2xl border border-[var(--status-gap-border)] bg-[var(--status-gap-bg)] p-4 space-y-1.5 text-[14px] text-[var(--status-gap-text)]">
                                <p className="font-semibold">New coverage gaps created:</p>
                                {simResult.newGaps.map((g, idx) => (
                                  <p key={idx}>
                                    <strong>{g.date}:</strong> {formatHumanText(g.explanation)}
                                  </p>
                                ))}
                              </div>
                            )}

                            {simResult.coveredChanges.length > 0 && (
                              <div className="rounded-2xl border border-[var(--status-risk-border)] bg-[var(--status-risk-bg)] p-4 space-y-1.5 text-[14px] text-[var(--status-risk-text)]">
                                <p className="font-semibold">Cover reassignments needed:</p>
                                <ul className="space-y-1">
                                  {simResult.coveredChanges.map((ch, idx) => (
                                    <li key={idx}>
                                      <strong>{ch.date}:</strong> {ch.brandName} ({ch.processCode}) →{" "}
                                      {ch.coveredBy}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        )}
                      </CollapsibleSection>
                    </>
                  ) : null}
                </SidePanel>
              )}
            </div>
          )}

          {/* LEAVE-FRIENDLY CALENDAR TAB */}
          {tab === "calendar" && (
            <div className="space-y-4">
              {viewMode === "MANAGER" && (
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E9EBEA] bg-white p-4">
                  <label htmlFor="cal-emp" className="text-xs font-semibold text-zinc-700">
                    Viewing Calendar For:
                  </label>
                  <select
                    id="cal-emp"
                    value={effectiveCalEmployee}
                    onChange={(e) => setCalEmployeeId(e.target.value)}
                    className="rounded-xl border border-[#E9EBEA] bg-white px-3 py-1.5 text-sm"
                  >
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {calLoading ? (
                <div className="rounded-2xl border border-[#E9EBEA] bg-white p-8 text-center text-sm text-zinc-500">
                  Loading schedule &amp; leave readiness...
                </div>
              ) : !calExists ? (
                <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-600">
                  No roster exists yet for {calMonth}. Generate a roster on the Roster page first.
                </div>
              ) : (
                <EmployeeCalendar
                  monthKey={calMonth}
                  onMonthChange={setCalMonth}
                  days={richCalDays}
                  showLeaveSafety
                  title="Schedule & Leave-Friendly Calendar"
                />
              )}
            </div>
          )}

          {/* COMP-OFFS TAB */}
          {tab === "compoffs" && (
            <div className="space-y-4">
              {viewMode === "MANAGER" && (
                <form
                  onSubmit={addCompOff}
                  className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div>
                    <label htmlFor="co-emp" className="block text-xs font-medium text-slate-700">
                      Employee
                    </label>
                    <select
                      id="co-emp"
                      required
                      value={compOffForm.employeeId}
                      onChange={(e) =>
                        setCompOffForm({ ...compOffForm, employeeId: e.target.value })
                      }
                      className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    >
                      <option value="">Select employee...</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="co-date" className="block text-xs font-medium text-slate-700">
                      Date Worked (Off / Holiday)
                    </label>
                    <input
                      id="co-date"
                      type="date"
                      required
                      value={compOffForm.earnedDate}
                      onChange={(e) =>
                        setCompOffForm({ ...compOffForm, earnedDate: e.target.value })
                      }
                      className="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div className="flex-1 min-w-48">
                    <label htmlFor="co-reason" className="block text-xs font-medium text-slate-700">
                      Reason
                    </label>
                    <input
                      id="co-reason"
                      required
                      placeholder="e.g. Covered Sunday shift"
                      value={compOffForm.reason}
                      onChange={(e) =>
                        setCompOffForm({ ...compOffForm, reason: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-full bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--accent-primary-text)] hover:opacity-90"
                  >
                    Grant Comp-Off
                  </button>
                </form>
              )}

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <caption className="visually-hidden">Comp-off ledger</caption>
                  <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-600">
                    <tr>
                      <th scope="col" className="px-4 py-3">Employee</th>
                      <th scope="col" className="px-4 py-3">Earned Date</th>
                      <th scope="col" className="px-4 py-3">Expires On</th>
                      <th scope="col" className="px-4 py-3">Reason</th>
                      <th scope="col" className="px-4 py-3">Used On</th>
                      <th scope="col" className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {visibleCompOffs.map((co) => (
                      <tr key={co.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {co.employee.name}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-800">
                          {formatDateISO(co.earnedDate)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {formatDateISO(co.expiresAt)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {co.reason}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {co.usedDate ? formatDateISO(co.usedDate) : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            status={
                              co.status === "AVAILABLE"
                                ? "covered"
                                : co.status === "USED"
                                  ? "info"
                                  : "gap"
                            }
                            label={
                              co.status === "AVAILABLE"
                                ? "Available"
                                : co.status === "USED"
                                ? "Used"
                                : "Expired"
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PUBLIC HOLIDAYS TAB */}
          {tab === "holidays" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--text-main)]">
                <strong>Important Rule:</strong> Public holidays do not automatically make every employee off. Only brand-processes configured as{" "}
                <em>Daily Except Public Holidays</em> or <em>Off Sundays &amp; Holidays</em> close on these dates. Employees working on a 365-day brand during a holiday earn a Comp-Off.
              </div>

              {viewMode === "MANAGER" && (
                <form
                  onSubmit={addHoliday}
                  className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div>
                    <label htmlFor="hol-date" className="block text-xs font-medium text-slate-700">
                      Date
                    </label>
                    <input
                      id="hol-date"
                      type="date"
                      required
                      value={holidayForm.date}
                      onChange={(e) =>
                        setHolidayForm({ ...holidayForm, date: e.target.value })
                      }
                      className="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div className="flex-1 min-w-48">
                    <label htmlFor="hol-name" className="block text-xs font-medium text-slate-700">
                      Holiday Name
                    </label>
                    <input
                      id="hol-name"
                      required
                      placeholder="e.g. Diwali"
                      value={holidayForm.name}
                      onChange={(e) =>
                        setHolidayForm({ ...holidayForm, name: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-full bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--accent-primary-text)] hover:opacity-90"
                  >
                    Add Holiday
                  </button>
                </form>
              )}

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <caption className="visually-hidden">Company public holidays</caption>
                  <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-600">
                    <tr>
                      <th scope="col" className="px-4 py-3">Date</th>
                      <th scope="col" className="px-4 py-3">Holiday</th>
                      {viewMode === "MANAGER" && (
                        <th scope="col" className="px-4 py-3 text-right">Actions</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {holidays.map((hol) => (
                      <tr key={hol.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {formatDateISO(hol.date)}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{hol.name}</td>
                        {viewMode === "MANAGER" && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => deleteHoliday(hol.id)}
                              aria-label={`Delete ${hol.name}`}
                              className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Remove
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* REQUEST LEAVE MODAL */}
      {leaveModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLeaveModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <form
            onSubmit={submitLeave}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 id="leave-dialog-title" className="text-lg font-semibold text-slate-900">
                Request Leave
              </h2>
              <button
                type="button"
                onClick={() => setLeaveModalOpen(false)}
                aria-label="Close modal"
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label htmlFor="lv-emp" className="block text-xs font-medium text-slate-700">
                Employee *
              </label>
              <select
                id="lv-emp"
                required
                disabled={viewMode === "EMPLOYEE"}
                value={leaveForm.employeeId}
                onChange={(e) =>
                  setLeaveForm({ ...leaveForm, employeeId: e.target.value, compOffId: "" })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="lv-type" className="block text-xs font-medium text-slate-700">
                Leave Type *
              </label>
              <select
                id="lv-type"
                value={leaveForm.leaveType}
                onChange={(e) =>
                  setLeaveForm({
                    ...leaveForm,
                    leaveType: e.target.value as
                      | "PLANNED"
                      | "SICK"
                      | "EMERGENCY"
                      | "COMP_OFF",
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {Object.entries(LEAVE_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            {leaveForm.leaveType === "COMP_OFF" && (
              <div>
                <label htmlFor="lv-compoff" className="block text-xs font-medium text-slate-700">
                  Select Available Comp-Off Credit *
                </label>
                <select
                  id="lv-compoff"
                  required
                  value={leaveForm.compOffId}
                  onChange={(e) =>
                    setLeaveForm({ ...leaveForm, compOffId: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Choose credit...</option>
                  {availableCompOffsForForm.map((co) => (
                    <option key={co.id} value={co.id}>
                      Earned {formatDateISO(co.earnedDate)} (expires{" "}
                      {formatDateISO(co.expiresAt)})
                    </option>
                  ))}
                </select>
                {availableCompOffsForForm.length === 0 && (
                  <p className="mt-1 text-xs text-amber-700">
                    No available comp-off credits for this employee.
                  </p>
                )}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="lv-start" className="block text-xs font-medium text-slate-700">
                  Start Date *
                </label>
                <input
                  id="lv-start"
                  type="date"
                  required
                  value={leaveForm.startDate}
                  onChange={(e) =>
                    setLeaveForm({ ...leaveForm, startDate: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              {leaveForm.leaveType !== "COMP_OFF" && (
                <div>
                  <label htmlFor="lv-end" className="block text-xs font-medium text-slate-700">
                    End Date *
                  </label>
                  <input
                    id="lv-end"
                    type="date"
                    required
                    value={leaveForm.endDate}
                    onChange={(e) =>
                      setLeaveForm({ ...leaveForm, endDate: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
            </div>

            <div>
              <label htmlFor="lv-reason" className="block text-xs font-medium text-slate-700">
                Reason
              </label>
              <textarea
                id="lv-reason"
                rows={2}
                value={leaveForm.reason}
                onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setLeaveModalOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
              >
                {saving ? "Submitting..." : "Submit Request"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
