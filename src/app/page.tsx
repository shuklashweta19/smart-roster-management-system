"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  Store,
  CalendarOff,
  CheckSquare,
  ArrowUpRight,
  Database,
  Thermometer,
  AlertTriangle,
  Plus,
  Clock,
  CheckCircle2,
  ClipboardCheck,
  MessageSquare,
  ChevronDown,
  Play,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { SickDayModal } from "@/components/SickDayModal";
import { TaskDurationChart } from "@/components/TaskDurationChart";
import { RosterStatusPill, type RosterCode } from "@/components/RosterStatusPill";
import {
  EmployeeCalendar,
  type EmployeeCalendarDayInfo,
} from "@/components/EmployeeCalendar";
import { formatMinutesAsHours } from "@/lib/workforce";

interface OverviewData {
  connected: boolean;
  employeeCount?: number;
  podCount?: number;
  brandCount?: number;
  pendingLeaves?: number;
  holidaysCount?: number;
  atRiskBrandCount?: number;
  atRiskBrands?: string[];
  rosterStatus?: "DRAFT" | "PUBLISHED" | null;
  todayGapsCount?: number;
  monthGapsCount?: number;
  employeeSummary?: {
    podName: string;
    dailyWorkloadLimit: number;
    assignedBrandsCount: number;
    assignedProcessCount: number;
    activeLeavesCount: number;
    availableCompOffsCount: number;
  } | null;
  managerAnalytics?: {
    totalEmployees: number;
    activeEmployees: number;
    employeesOnLeaveToday: number;
    availableBandwidthCount: number;
    freeToAssignCount?: number;
    activeBrands: number;
    brandStatusBreakdown: {
      NOT_STARTED: number;
      ONGOING: number;
      ON_HOLD: number;
      COMPLETED: number;
      INACTIVE: number;
    };
    taskCounts: {
      total: number;
      ongoing: number;
      pending: number;
      overdue: number;
      urgent: number;
      completed: number;
    };
    podBreakdown: Array<{
      id: string;
      name: string;
      totalEmployees: number;
      activeCount: number;
      onLeaveCount: number;
      brandCount: number;
      totalTasks: number;
      completedTasks: number;
      completionRate: number;
    }>;
    attendanceSummary: {
      date: string;
      totalActive: number;
      present: number;
      absent: number;
      late: number;
      halfDay: number;
      onApprovedLeave: number;
      unmarked: number;
    };
    priorityAttention: {
      urgentTasks: Array<{
        id: string;
        title: string;
        brandName: string;
        deadline: string | null;
        status: string;
        assignees: string[];
      }>;
      overdueTasks: Array<{
        id: string;
        title: string;
        brandName: string;
        deadline: string | null;
        priority: string;
        assignees: string[];
      }>;
      overloadedEmployees: Array<{
        id: string;
        name: string;
        employeeCode: string | null;
        activeWorkload: number;
        dailyWorkloadLimit: number;
        occupiedPercent: number;
      }>;
    };
    recentActivity: Array<{
      id: string;
      actorName: string;
      actorRole: string;
      actionType: string;
      summary: string;
      createdAt: string;
    }>;
    employeePreview: Array<{
      id: string;
      employeeCode: string | null;
      name: string;
      roleTitle: string;
      podName: string;
      joiningDate: string | null;
      availabilityStatus: string;
      occupiedPercent: number;
      availablePercent?: number;
      isFreeToAssign?: boolean;
    }>;
  };
  employeeDashboard?: {
    todayIso: string;
    todayAttendance: { status: string; checkInNote: string | null } | null;
    todayRosterStatus: string | null;
    tasks: {
      all: EmployeeTaskItem[];
      urgent: EmployeeTaskItem[];
      dueToday: EmployeeTaskItem[];
      overdue: EmployeeTaskItem[];
      inProgress: EmployeeTaskItem[];
      upcoming: EmployeeTaskItem[];
      recentlyCompleted: EmployeeTaskItem[];
    };
    assignedBrands: Array<{
      id: string;
      name: string;
      status: string;
      processes: string[];
    }>;
    upcomingSchedule: Array<{
      date: string;
      rosterStatus: string | null;
      holidayName: string | null;
    }>;
    recentFeedback: Array<{
      id: string;
      title: string;
      description: string;
      category: string;
      feedbackDate: string;
      rating: number | null;
      authorName: string;
    }>;
    monthlyAttendanceSummary?: {
      monthKey: string;
      presentCount: number;
      absentCount: number;
      leaveCount: number;
      days: EmployeeCalendarDayInfo[];
    };
    unreadNotifications: Array<{
      id: string;
      title: string;
      message: string;
      type: string;
      linkUrl: string | null;
    }>;
  } | null;
  error?: string;
}

interface EmployeeTaskItem {
  id: string;
  title: string;
  priority: string;
  status: string;
  startDate: string | null;
  deadline: string | null;
  estimatedMinutes: number;
  actualMinutes: number;
  remainingMinutes: number | null;
  createdByName: string;
  brand: { id: string; name: string } | null;
  process: { code: string; name: string } | null;
}

interface BrandRiskItem {
  brandId: string;
  brandName: string;
  riskLevel: "HIGH" | "MEDIUM" | "LOW";
  riskScore: number;
  reasons: string[];
}

function mapFeedbackHumanLabel(cat: string) {
  if (cat === "APPRECIATION") return "Praise";
  if (cat === "IMPROVEMENT_REQUIRED") return "Improvement";
  return "General";
}

function AvailabilityPill({
  status,
  isFreeToAssign,
}: {
  status: string;
  isFreeToAssign?: boolean;
}) {
  if (isFreeToAssign) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-covered-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-covered-text)]">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        Free to assign
      </span>
    );
  }
  if (status === "ON_LEAVE") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-risk-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-risk-text)]">
        Away on leave
      </span>
    );
  }
  if (status === "FULLY_OCCUPIED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-700">
        Full
      </span>
    );
  }
  if (status === "PARTIALLY_AVAILABLE") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-lavender-soft)] px-2.5 py-0.5 text-xs font-semibold text-[#1C1C21]">
        Busy (70%+)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-gap-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-gap-text)]">
      Inactive
    </span>
  );
}

export default function DashboardPage() {
  const { viewMode, selectedEmployeeId, employees, selectedMonth } = useViewMode();
  const [data, setData] = useState<OverviewData | null>(null);
  const [risks, setRisks] = useState<BrandRiskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [sickDayOpen, setSickDayOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [bottomTab, setBottomTab] = useState<"attention" | "directory" | "activity">(
    "attention"
  );
  const [checkInBusy, setCheckInBusy] = useState(false);
  const [startingTaskId, setStartingTaskId] = useState<string | null>(null);
  const [dismissedUrgentIds, setDismissedUrgentIds] = useState<string[]>([]);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [attMonth, setAttMonth] = useState(selectedMonth);

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId);

  const refreshDashboard = useCallback(async () => {
    const params = new URLSearchParams({ month: attMonth });
    if (viewMode === "EMPLOYEE" && selectedEmployeeId) {
      params.set("employeeId", selectedEmployeeId);
    }
    try {
      const [ovRes, inRes] = await Promise.all([
        fetch(`/api/overview?${params.toString()}`),
        fetch(`/api/insights?month=${encodeURIComponent(selectedMonth)}`),
      ]);
      const ovJson = await ovRes.json();
      setData(ovJson);
      if (inRes.ok) {
        const inJson = await inRes.json();
        setRisks(inJson.brandRisks ?? []);
      }
    } catch {
      setData({ connected: false, error: "Could not load your dashboard right now." });
    } finally {
      setLoading(false);
    }
  }, [viewMode, selectedEmployeeId, selectedMonth, attMonth]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ month: attMonth });
    if (viewMode === "EMPLOYEE" && selectedEmployeeId) {
      params.set("employeeId", selectedEmployeeId);
    }
    Promise.all([
      fetch(`/api/overview?${params.toString()}`).then((r) => r.json()),
      fetch(`/api/insights?month=${encodeURIComponent(selectedMonth)}`)
        .then((r) => (r.ok ? r.json() : { brandRisks: [] }))
        .catch(() => ({ brandRisks: [] })),
    ])
      .then(([ov, ins]) => {
        if (!active) return;
        setData(ov);
        setRisks(ins.brandRisks ?? []);
      })
      .catch(() => {
        if (active) {
          setData({ connected: false, error: "Could not load your dashboard right now." });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [viewMode, selectedEmployeeId, selectedMonth, attMonth]);

  const handleEmployeeCheckIn = async (status: "PRESENT" | "LATE") => {
    if (!selectedEmployeeId) return;
    setCheckInBusy(true);
    setActionMsg(null);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: selectedEmployeeId,
          date: todayIso,
          status,
          checkInNote: "Checked in from dashboard",
          actorRole: "Employee",
          actorEmployeeId: selectedEmployeeId,
          actorName: selectedEmployee?.name ?? "Employee",
        }),
      });
      if (res.ok) {
        setActionMsg(`Checked in as ${status === "PRESENT" ? "Present" : "Late"} for today.`);
        await refreshDashboard();
      }
    } finally {
      setCheckInBusy(false);
    }
  };

  const handleStartUrgentTask = async (taskId: string) => {
    if (!selectedEmployeeId) return;
    setStartingTaskId(taskId);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: "Employee",
          actorEmployeeId: selectedEmployeeId,
          actorName: selectedEmployee?.name ?? "Employee",
          status: "IN_PROGRESS",
          note: "Started working on urgent task",
        }),
      });
      if (res.ok) {
        setActionMsg("Task started! Progress updated to In progress.");
        await refreshDashboard();
      }
    } finally {
      setStartingTaskId(null);
    }
  };

  const todayDisplay = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  // Memoized header actions for Manager / Employee views
  const headerActions = useMemo(() => {
    if (viewMode === "EMPLOYEE") {
      const checkedIn = Boolean(data?.employeeDashboard?.todayAttendance);
      return (
        <div className="flex flex-wrap items-center gap-2">
          {checkedIn ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-3.5 py-2 text-xs font-semibold text-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
              Checked in ({data?.employeeDashboard?.todayAttendance?.status})
            </span>
          ) : (
            <button
              type="button"
              disabled={checkInBusy}
              onClick={() => void handleEmployeeCheckIn("PRESENT")}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-lavender)] px-4 py-2 text-xs font-bold text-[#1C1C21] hover:opacity-90 disabled:opacity-50"
            >
              <ClipboardCheck className="h-4 w-4" />
              {checkInBusy ? "Checking in..." : "Check in now"}
            </button>
          )}
          <Link
            href="/tasks"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
          >
            All my tasks
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      );
    }

    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSickDayOpen(true)}
          className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
        >
          <Thermometer className="h-4 w-4 text-amber-300" aria-hidden="true" />
          Someone out sick?
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setQuickMenuOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
          >
            More options
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
          {quickMenuOpen && (
            <div className="absolute right-0 mt-2 w-52 rounded-2xl border border-[var(--border-subtle)] bg-white p-1.5 shadow-xl z-40 text-xs text-zinc-900">
              <Link
                href="/team?action=new"
                onClick={() => setQuickMenuOpen(false)}
                className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-lavender-soft)]"
              >
                + Add team member
              </Link>
              <Link
                href="/brands?action=new"
                onClick={() => setQuickMenuOpen(false)}
                className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-lavender-soft)]"
              >
                + Add brand
              </Link>
              <Link
                href="/tasks?action=new"
                onClick={() => setQuickMenuOpen(false)}
                className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-lavender-soft)]"
              >
                + Assign task
              </Link>
              <Link
                href="/conflicts"
                onClick={() => setQuickMenuOpen(false)}
                className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-lavender-soft)]"
              >
                See what needs attention
              </Link>
            </div>
          )}
        </div>

        <Link
          href="/roster"
          className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-lavender)] px-4 py-2 text-xs font-bold text-[#1C1C21] hover:opacity-90"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Build this month&apos;s schedule
        </Link>
      </div>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, data?.employeeDashboard?.todayAttendance, checkInBusy, quickMenuOpen]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-white"
            />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 h-72 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-white" />
          <div className="lg:col-span-5 h-72 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-white" />
        </div>
      </div>
    );
  }

  if (data && !data.connected) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-white p-6">
        <div className="flex items-start gap-3">
          <Database className="h-5 w-5 text-amber-600 mt-0.5 shrink-0" />
          <div>
            <p className="text-base font-semibold text-zinc-900">
              We couldn&apos;t reach the database
            </p>
            <p className="mt-1 text-sm text-zinc-600">{data.error}</p>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // EMPLOYEE PERSONAL DASHBOARD
  // =========================================================================
  if (viewMode === "EMPLOYEE") {
    const empDash = data?.employeeDashboard;
    const summary = data?.employeeSummary;
    const urgentTasks = empDash?.tasks.urgent ?? [];
    const unstartedUrgent = urgentTasks.find(
      (t) => t.status === "NOT_STARTED" && !dismissedUrgentIds.includes(t.id)
    );
    const assignedToYou = [
      ...(empDash?.tasks.inProgress ?? []),
      ...(empDash?.tasks.upcoming ?? []),
      ...(empDash?.tasks.overdue ?? []),
    ].filter((t, idx, arr) => arr.findIndex((x) => x.id === t.id) === idx);
    const monthAtt = empDash?.monthlyAttendanceSummary;

    return (
      <div className="space-y-6">
        <PageHeaderConfig
          title={`Hi, ${selectedEmployee?.name ?? "there"}`}
          subtitle={`${summary?.podName ?? "Team member"} · ${todayDisplay} · Your schedule, tasks and attendance`}
          helpAnchor="overview"
          actions={headerActions}
        />

        {/* Urgent Task Pop-Up Modal on next visit until started */}
        {unstartedUrgent && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Urgent task waiting for you"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          >
            <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-white p-6 shadow-2xl space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--status-gap-bg)] text-[var(--status-gap-text)]">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <span className="inline-flex rounded-full bg-[var(--status-gap-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--status-gap-text)]">
                    Urgent task assigned
                  </span>
                  <h2 className="mt-1.5 text-lg font-bold text-zinc-900">
                    {unstartedUrgent.title}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-600">
                    {unstartedUrgent.brand?.name ?? "Operations"} · Assigned by{" "}
                    {unstartedUrgent.createdByName}
                    {unstartedUrgent.deadline
                      ? ` · Due ${unstartedUrgent.deadline.slice(0, 10)}`
                      : ""}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setDismissedUrgentIds((p) => [...p, unstartedUrgent.id])
                  }
                  className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-[var(--bg-page)]"
                >
                  View later
                </button>
                <button
                  type="button"
                  disabled={startingTaskId === unstartedUrgent.id}
                  onClick={() => void handleStartUrgentTask(unstartedUrgent.id)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-lavender)] px-5 py-2 text-xs font-bold text-[#1C1C21] hover:opacity-90"
                >
                  <Play className="h-3.5 w-3.5" />
                  {startingTaskId === unstartedUrgent.id ? "Starting..." : "Start now"}
                </button>
              </div>
            </div>
          </div>
        )}

        {actionMsg && (
          <div className="rounded-2xl border border-emerald-200 bg-[var(--status-covered-bg)] px-4 py-3 text-sm font-medium text-[var(--status-covered-text)]">
            {actionMsg}
          </div>
        )}

        {/* Persistent Urgent Task Banner until started */}
        {urgentTasks.some((t) => t.status === "NOT_STARTED") && (
          <section
            aria-label="Urgent tasks waiting to start"
            className="rounded-2xl border border-red-200 bg-white p-5 shadow-xs"
          >
            {(() => {
              const t = urgentTasks.find((x) => x.status === "NOT_STARTED")!;
              return (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--status-gap-bg)] text-[var(--status-gap-text)]">
                      <AlertTriangle className="h-5 w-5" />
                    </div>
                    <div>
                      <span className="rounded-full bg-[var(--status-gap-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--status-gap-text)]">
                        Needs a quick start
                      </span>
                      <p className="mt-1 text-base font-bold text-zinc-900">{t.title}</p>
                      <p className="text-xs text-zinc-600">
                        {t.brand?.name ?? "Operations"}
                        {t.deadline ? ` · Due ${t.deadline.slice(0, 10)}` : ""}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={startingTaskId === t.id}
                    onClick={() => void handleStartUrgentTask(t.id)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1C1C21] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                  >
                    <Play className="h-3.5 w-3.5 text-[var(--accent-lavender)]" />
                    Start now
                  </button>
                </div>
              );
            })()}
          </section>
        )}

        {/* 4 Colourful Summary Cards */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--accent-lavender-soft)] p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#1C1C21]">
              <span>Assigned to you</span>
              <CheckSquare className="h-4 w-4" />
            </div>
            <p className="mt-3 text-3xl font-bold text-[#1C1C21]">
              {assignedToYou.length}
            </p>
            <p className="mt-1.5 text-xs text-zinc-700">
              {empDash?.tasks.inProgress.length ?? 0} in progress ·{" "}
              {empDash?.tasks.overdue.length ?? 0} past due
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
              <span>Today&apos;s attendance</span>
              <ClipboardCheck className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-3 text-2xl font-bold text-zinc-900">
              {empDash?.todayAttendance?.status === "PRESENT"
                ? "Present"
                : empDash?.todayAttendance?.status === "LATE"
                ? "Late"
                : "Not checked in"}
            </p>
            <p className="mt-1.5 text-xs text-zinc-500">
              {monthAtt?.presentCount ?? 0} present · {monthAtt?.absentCount ?? 0} absent ·{" "}
              {monthAtt?.leaveCount ?? 0} leave this month
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
              <span>Your brands</span>
              <Store className="h-4 w-4 text-zinc-400" />
            </div>
            <p className="mt-3 text-3xl font-bold text-zinc-900">
              {summary?.assignedBrandsCount ?? 0}
            </p>
            <p className="mt-1.5 text-xs text-zinc-500">
              {summary?.assignedProcessCount ?? 0} processes · Daily cap{" "}
              {summary?.dailyWorkloadLimit ?? 5}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
              <span>Today&apos;s shift plan</span>
              <CalendarOff className="h-4 w-4 text-zinc-400" />
            </div>
            <div className="mt-3">
              {empDash?.todayRosterStatus ? (
                <RosterStatusPill
                  code={empDash.todayRosterStatus as RosterCode}
                />
              ) : (
                <span className="text-sm font-semibold text-zinc-500">
                  No schedule yet
                </span>
              )}
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              {summary?.availableCompOffsCount ?? 0} comp-off credit(s) available
            </p>
          </div>
        </section>

        {/* Assigned To You + Attendance Mini-Calendar & Feedback */}
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-6">
            {/* Assigned to you */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-6">
              <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
                <div>
                  <h2 className="text-base font-bold text-zinc-900">Assigned to you</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Tap any task to mark progress, report a blocker or log hours.
                  </p>
                </div>
                <Link
                  href="/tasks"
                  className="rounded-full bg-[var(--accent-lavender-soft)] px-3 py-1 text-xs font-semibold text-[#1C1C21]"
                >
                  Open tasks
                </Link>
              </div>

              {assignedToYou.length === 0 ? (
                <div className="py-10 text-center text-sm text-zinc-500">
                  All caught up! No active tasks assigned right now.
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {assignedToYou.slice(0, 5).map((task) => (
                    <div
                      key={task.id}
                      className="rounded-2xl border border-[var(--border-subtle)] p-4 hover:border-zinc-300 transition-colors space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          href={`/tasks?taskId=${task.id}`}
                          className="text-sm font-bold text-zinc-900 hover:underline"
                        >
                          {task.title}
                        </Link>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              task.priority === "URGENT"
                                ? "bg-[var(--status-gap-bg)] text-[var(--status-gap-text)]"
                                : task.priority === "HIGH"
                                ? "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)]"
                                : "bg-zinc-100 text-zinc-700"
                            }`}
                          >
                            {task.priority === "MEDIUM"
                              ? "Normal"
                              : task.priority.charAt(0) +
                                task.priority.slice(1).toLowerCase()}
                          </span>
                          {task.status === "NOT_STARTED" && (
                            <button
                              type="button"
                              disabled={startingTaskId === task.id}
                              onClick={() => void handleStartUrgentTask(task.id)}
                              className="rounded-full bg-[var(--accent-lavender)] px-3 py-1 text-[11px] font-bold text-[#1C1C21] hover:opacity-90"
                            >
                              I&apos;m working on this
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-[var(--text-muted)]">
                        {task.brand?.name ?? "Operations"} · Planned{" "}
                        {formatMinutesAsHours(task.estimatedMinutes)} · Logged{" "}
                        {formatMinutesAsHours(task.actualMinutes)}
                      </p>
                      <TaskDurationChart
                        status={task.status as "NOT_STARTED" | "IN_PROGRESS" | "BLOCKED" | "UNDER_REVIEW" | "COMPLETED"}
                        estimatedMinutes={task.estimatedMinutes}
                        actualMinutes={task.actualMinutes}
                        remainingMinutes={task.remainingMinutes}
                        startDate={task.startDate}
                        deadline={task.deadline}
                        compact
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Upcoming 7-Day Shift Plan */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-6">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
                <h2 className="text-base font-bold text-zinc-900">
                  Your next 7 days
                </h2>
                <Link
                  href="/roster"
                  className="text-xs font-semibold text-zinc-700 hover:underline"
                >
                  Full month →
                </Link>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {(empDash?.upcomingSchedule ?? []).map((day) => (
                  <div
                    key={day.date}
                    className="flex items-center justify-between rounded-xl bg-[var(--bg-page)] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-zinc-900">{day.date}</p>
                      {day.holidayName && (
                        <p className="text-[11px] text-zinc-500">{day.holidayName}</p>
                      )}
                    </div>
                    {day.rosterStatus ? (
                      <RosterStatusPill code={day.rosterStatus as RosterCode} />
                    ) : (
                      <span className="text-zinc-400">Not set</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            {/* Compact Monthly Attendance Calendar (Separate from Roster) */}
            <EmployeeCalendar
              monthKey={monthAtt?.monthKey ?? attMonth}
              onMonthChange={setAttMonth}
              days={monthAtt?.days ?? []}
              mode="attendance"
              compact
              title="This month's attendance"
            />

            {/* Private Feedback from Manager */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-6">
              <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-subtle)]">
                <MessageSquare className="h-4 w-4 text-zinc-500" />
                <h2 className="text-base font-bold text-zinc-900">
                  Feedback from your manager
                </h2>
              </div>
              {(empDash?.recentFeedback ?? []).length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500">
                  No feedback notes shared yet.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {(empDash?.recentFeedback ?? []).slice(0, 4).map((fb) => (
                    <div
                      key={fb.id}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-page)]/60 p-3.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-zinc-900">{fb.title}</p>
                        <span className="rounded-full bg-[var(--accent-lavender-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[#1C1C21]">
                          {mapFeedbackHumanLabel(fb.category)}
                        </span>
                      </div>
                      <p className="text-zinc-600 leading-relaxed">{fb.description}</p>
                      <p className="text-[11px] text-zinc-400">
                        {fb.authorName} · {fb.feedbackDate.slice(0, 10)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    );
  }

  // =========================================================================
  // MANAGER DASHBOARD
  // =========================================================================
  const ma = data?.managerAnalytics;
  const att = ma?.attendanceSummary;
  const highRisks = risks.filter((r) => r.riskLevel === "HIGH");
  const maxPodSize = Math.max(
    1,
    ...(ma?.podBreakdown ?? []).map((p) => p.totalEmployees)
  );

  const C = 326.72;
  const attTotal = Math.max(
    1,
    (att?.present ?? 0) +
      (att?.onApprovedLeave ?? 0) +
      (att?.absent ?? 0) +
      (att?.late ?? 0) +
      (att?.halfDay ?? 0) +
      (att?.unmarked ?? 0)
  );
  const segPresent = ((att?.present ?? 0) / attTotal) * C;
  const segUnmarked =
    (((att?.unmarked ?? 0) + (att?.late ?? 0) + (att?.halfDay ?? 0)) / attTotal) * C;
  const segLeave = ((att?.onApprovedLeave ?? 0) / attTotal) * C;
  const segAbsent = ((att?.absent ?? 0) / attTotal) * C;

  const urgentCount =
    (ma?.priorityAttention.urgentTasks.length ?? 0) +
    (ma?.priorityAttention.overdueTasks.length ?? 0) +
    highRisks.length;

  return (
    <div className="space-y-6">
      <PageHeaderConfig
        title="Dashboard"
        subtitle={`Overview for ${todayDisplay} · Active schedule month ${selectedMonth}`}
        helpAnchor="overview"
        actions={headerActions}
      />

      {/* 4 Colourful Summary Cards overlapping onto #F4F4F6 */}
      <section aria-label="Today at a glance" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--accent-lavender-soft)] p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#1C1C21]">
            <span>Active team</span>
            <Users className="h-4 w-4" />
          </div>
          <p className="mt-3 text-3xl font-bold text-[#1C1C21]">
            {ma?.activeEmployees ?? data?.employeeCount ?? 0}
          </p>
          <p className="mt-2 text-xs text-zinc-700 font-medium">
            {ma?.freeToAssignCount ?? ma?.availableBandwidthCount ?? 0} free to assign (&lt;70% load)
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
            <span>Away today</span>
            <CalendarOff className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-3 text-3xl font-bold text-zinc-900">
            {ma?.employeesOnLeaveToday ?? 0}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-zinc-500">Approved time off</span>
            <Link
              href="/leave"
              className="rounded-full bg-[var(--status-risk-bg)] px-2.5 py-0.5 font-semibold text-[var(--status-risk-text)]"
            >
              {data?.pendingLeaves ?? 0} waiting review
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
            <span>Brands covered</span>
            <Store className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-3 text-3xl font-bold text-zinc-900">
            {ma?.activeBrands ?? data?.brandCount ?? 0}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-zinc-500">
              {data?.atRiskBrandCount ?? 0} need a backup
            </span>
            <StatusBadge
              status={(data?.todayGapsCount ?? 0) > 0 ? "gap" : "covered"}
              label={
                (data?.todayGapsCount ?? 0) > 0
                  ? `${data?.todayGapsCount} nobody covering`
                  : "All covered"
              }
            />
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
            <span>Open tasks</span>
            <CheckSquare className="h-4 w-4 text-zinc-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-zinc-900">
            {(ma?.taskCounts.ongoing ?? 0) + (ma?.taskCounts.pending ?? 0)}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-zinc-500">
              {ma?.taskCounts.completed ?? 0} done
            </span>
            {(ma?.taskCounts.overdue ?? 0) > 0 ? (
              <Link
                href="/tasks"
                className="rounded-full bg-[var(--status-gap-bg)] px-2.5 py-0.5 font-semibold text-[var(--status-gap-text)]"
              >
                {ma?.taskCounts.overdue} past due
              </Link>
            ) : (
              <span className="rounded-full bg-[var(--status-covered-bg)] px-2.5 py-0.5 font-semibold text-[var(--status-covered-text)]">
                On schedule
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Row 2: Pod Capacity + Brand & Task Progress */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-[var(--border-subtle)] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-zinc-900">Team by pod</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Active specialists, brands managed and people away today.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-zinc-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                Active
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-lavender)]" />
                Brands
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#1C1C21]" />
                Away
              </span>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 items-end">
            {(ma?.podBreakdown ?? []).map((pod) => {
              const activePct = Math.round((pod.activeCount / maxPodSize) * 100);
              const leavePct = Math.round((pod.onLeaveCount / maxPodSize) * 100);
              const brandBar = Math.min(40, Math.round((pod.brandCount / 8) * 35));
              return (
                <div key={pod.id} className="flex flex-col items-center">
                  <div className="w-full max-w-[84px] h-40 flex flex-col justify-end gap-1.5">
                    {pod.onLeaveCount > 0 && (
                      <div
                        className="w-full rounded-lg bg-[#1C1C21]"
                        style={{ height: `${Math.max(12, leavePct)}%` }}
                        title={`${pod.onLeaveCount} away`}
                      />
                    )}
                    <div
                      className="w-full rounded-lg bg-[var(--accent-lavender)]"
                      style={{ height: `${Math.max(16, brandBar)}%` }}
                      title={`${pod.brandCount} brands`}
                    />
                    <div
                      className="w-full rounded-2xl bg-emerald-300 flex items-end justify-center pb-2 text-xs font-bold text-[#065F46]"
                      style={{ height: `${Math.max(24, activePct)}%` }}
                      title={`${pod.activeCount} active`}
                    >
                      {pod.activeCount}
                    </div>
                  </div>
                  <p className="mt-3 text-xs font-bold text-zinc-900">{pod.name}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {pod.totalEmployees} people · {pod.brandCount} brands
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-[var(--border-subtle)] bg-white p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-zinc-900">
                Work progress by pod
              </h2>
              <Link
                href="/brands"
                aria-label="View all brands"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] text-zinc-600 hover:bg-[var(--bg-page)]"
              >
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-4 space-y-3.5">
              {(ma?.podBreakdown ?? []).slice(0, 3).map((pod) => (
                <div
                  key={pod.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-page)]/60 p-3.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-zinc-900">{pod.name}</span>
                    <span className="font-semibold text-zinc-700">
                      {pod.completionRate}% ({pod.completedTasks}/{pod.totalTasks} tasks)
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-zinc-200">
                    <div
                      className="h-full rounded-full bg-[var(--accent-lavender)] transition-all"
                      style={{ width: `${pod.completionRate}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--text-muted)]">Brands:</span>
            <div className="flex flex-wrap gap-1.5">
              <span className="rounded-full bg-[var(--status-covered-bg)] px-2.5 py-0.5 font-semibold text-[var(--status-covered-text)]">
                {ma?.brandStatusBreakdown.ONGOING ?? 0} Work in progress
              </span>
              <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-semibold text-zinc-700">
                {ma?.brandStatusBreakdown.NOT_STARTED ?? 0} Not started
              </span>
              <span className="rounded-full bg-[var(--status-risk-bg)] px-2.5 py-0.5 font-semibold text-[var(--status-risk-text)]">
                {ma?.brandStatusBreakdown.ON_HOLD ?? 0} On hold
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Row 3: Tabbed Needs Attention / Team / Recent Updates + Attendance Summary */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-[var(--border-subtle)] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
            <div className="inline-flex rounded-full bg-[var(--bg-page)] p-1">
              <button
                type="button"
                onClick={() => setBottomTab("attention")}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  bottomTab === "attention"
                    ? "bg-[var(--accent-lavender)] text-[#1C1C21]"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                Needs attention ({urgentCount})
              </button>
              <button
                type="button"
                onClick={() => setBottomTab("directory")}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  bottomTab === "directory"
                    ? "bg-[var(--accent-lavender)] text-[#1C1C21]"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                Who is free
              </button>
              <button
                type="button"
                onClick={() => setBottomTab("activity")}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  bottomTab === "activity"
                    ? "bg-[var(--accent-lavender)] text-[#1C1C21]"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                Recent updates
              </button>
            </div>
            <Link
              href={
                bottomTab === "attention"
                  ? "/conflicts"
                  : bottomTab === "directory"
                  ? "/team"
                  : "/history"
              }
              className="text-xs font-semibold text-zinc-700 hover:text-zinc-900"
            >
              See all →
            </Link>
          </div>

          {bottomTab === "attention" && (
            <div className="mt-4 space-y-2.5">
              {(ma?.priorityAttention.urgentTasks ?? []).map((t) => (
                <Link
                  key={t.id}
                  href={`/tasks?taskId=${t.id}`}
                  className="flex items-center justify-between rounded-2xl border border-red-200 bg-[var(--status-gap-bg)]/50 px-4 py-3 text-xs hover:bg-[var(--status-gap-bg)]"
                >
                  <div>
                    <p className="font-bold text-zinc-900">{t.title}</p>
                    <p className="text-zinc-600">
                      {t.brandName} · {t.assignees.join(", ") || "Unassigned"}
                    </p>
                  </div>
                  <span className="rounded-full bg-red-100 px-2.5 py-0.5 font-bold text-red-700">
                    Urgent
                  </span>
                </Link>
              ))}
              {(ma?.priorityAttention.overdueTasks ?? []).map((t) => (
                <Link
                  key={`od-${t.id}`}
                  href={`/tasks?taskId=${t.id}`}
                  className="flex items-center justify-between rounded-2xl border border-amber-200 bg-[var(--status-risk-bg)]/50 px-4 py-3 text-xs hover:bg-[var(--status-risk-bg)]"
                >
                  <div>
                    <p className="font-bold text-zinc-900">{t.title}</p>
                    <p className="text-zinc-600">
                      Past due ({t.deadline}) · {t.brandName}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                    <Clock className="h-3.5 w-3.5" /> Past due
                  </span>
                </Link>
              ))}
              {highRisks.slice(0, 3).map((r) => (
                <Link
                  key={r.brandId}
                  href="/brands"
                  className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] px-4 py-3 text-xs hover:bg-[var(--bg-page)]"
                >
                  <div>
                    <p className="font-bold text-zinc-900">{r.brandName}</p>
                    <p className="text-zinc-600">{r.reasons[0]}</p>
                  </div>
                  <StatusBadge status="at_risk" label="No backup yet" />
                </Link>
              ))}
              {urgentCount === 0 && (
                <p className="py-6 text-center text-xs text-zinc-500">
                  Everything looks healthy today. No urgent tasks or single-person risks.
                </p>
              )}
            </div>
          )}

          {bottomTab === "directory" && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)] font-semibold">
                    <th scope="col" className="pb-2.5 pr-3">Person</th>
                    <th scope="col" className="pb-2.5 pr-3">Pod</th>
                    <th scope="col" className="pb-2.5 pr-3">Load</th>
                    <th scope="col" className="pb-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {(ma?.employeePreview ?? []).map((emp) => (
                    <tr key={emp.id} className="hover:bg-[var(--bg-page)]/60">
                      <td className="py-3 pr-3">
                        <Link
                          href={`/team?employeeId=${emp.id}`}
                          className="font-bold text-zinc-900 hover:underline"
                        >
                          {emp.name}
                        </Link>
                        {emp.employeeCode && (
                          <span className="ml-1.5 text-[11px] text-zinc-400">
                            {emp.employeeCode}
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-zinc-600">{emp.podName}</td>
                      <td className="py-3 pr-3 text-zinc-700 font-semibold">
                        {emp.occupiedPercent}% used
                      </td>
                      <td className="py-3">
                        <AvailabilityPill
                          status={emp.availabilityStatus}
                          isFreeToAssign={emp.isFreeToAssign}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {bottomTab === "activity" && (
            <div className="mt-4 space-y-2.5">
              {(ma?.recentActivity ?? []).map((act) => (
                <div
                  key={act.id}
                  className="flex items-start justify-between gap-3 rounded-2xl bg-[var(--bg-page)] px-4 py-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-zinc-900">{act.summary}</p>
                    <p className="mt-0.5 text-zinc-500">
                      {act.actorName} ({act.actorRole})
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] text-zinc-400">
                    {new Date(act.createdAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Attendance Donut */}
        <div className="lg:col-span-5 rounded-2xl border border-[var(--border-subtle)] bg-white p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-zinc-900">
                Today&apos;s attendance
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Actual check-ins on {att?.date} (separate from shift plan)
              </p>
            </div>
            <Link
              href="/attendance"
              aria-label="Open Attendance"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] text-zinc-600 hover:bg-[var(--bg-page)]"
            >
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-around gap-5">
            <svg
              width="148"
              height="148"
              viewBox="0 0 140 140"
              role="img"
              aria-label="Today's attendance breakdown"
            >
              <circle cx="70" cy="70" r="52" fill="none" stroke="#F4F4F6" strokeWidth="18" />
              <circle
                cx="70"
                cy="70"
                r="52"
                fill="none"
                stroke="#10B981"
                strokeWidth="18"
                strokeDasharray={`${segPresent} ${C}`}
                strokeDashoffset="0"
                transform="rotate(-90 70 70)"
              />
              <circle
                cx="70"
                cy="70"
                r="52"
                fill="none"
                stroke="#B9A0F5"
                strokeWidth="18"
                strokeDasharray={`${segUnmarked} ${C}`}
                strokeDashoffset={-segPresent}
                transform="rotate(-90 70 70)"
              />
              <circle
                cx="70"
                cy="70"
                r="52"
                fill="none"
                stroke="#1C1C21"
                strokeWidth="18"
                strokeDasharray={`${segLeave} ${C}`}
                strokeDashoffset={-(segPresent + segUnmarked)}
                transform="rotate(-90 70 70)"
              />
              <circle
                cx="70"
                cy="70"
                r="52"
                fill="none"
                stroke="#EF4444"
                strokeWidth="18"
                strokeDasharray={`${segAbsent} ${C}`}
                strokeDashoffset={-(segPresent + segUnmarked + segLeave)}
                transform="rotate(-90 70 70)"
              />
              <text x="70" y="67" textAnchor="middle" className="fill-zinc-900 text-xl font-bold">
                {att?.present ?? 0}
              </text>
              <text x="70" y="84" textAnchor="middle" className="fill-zinc-500 text-[10px]">
                Checked in
              </text>
            </svg>

            <div className="space-y-2.5 text-xs min-w-[155px]">
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 text-zinc-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  Present
                </span>
                <span className="font-bold text-zinc-900">{att?.present ?? 0}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 text-zinc-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-lavender)]" />
                  Not checked in / Late
                </span>
                <span className="font-bold text-zinc-900">
                  {(att?.unmarked ?? 0) + (att?.late ?? 0) + (att?.halfDay ?? 0)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 text-zinc-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#1C1C21]" />
                  On leave
                </span>
                <span className="font-bold text-zinc-900">
                  {att?.onApprovedLeave ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 text-zinc-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                  Absent
                </span>
                <span className="font-bold text-zinc-900">{att?.absent ?? 0}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {sickDayOpen && (
        <SickDayModal
          employees={employees}
          onClose={() => setSickDayOpen(false)}
          onConfirmed={refreshDashboard}
        />
      )}
    </div>
  );
}
