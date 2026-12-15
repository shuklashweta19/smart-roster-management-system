"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Store,
  CalendarOff,
  CheckSquare,
  ArrowUpRight,
  Database,
  Thermometer,
  AlertTriangle,
  Plus,
  CheckCircle2,
  ClipboardCheck,
  MessageSquare,
  ChevronDown,
  Play,
  ShieldCheck,
  AlertCircle,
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

interface ColumnCardItem {
  id: string;
  kind: "task" | "gap";
  title: string;
  subtitle: string;
  href: string;
  tag: string;
}

interface OverviewData {
  connected: boolean;
  employeeCount?: number;
  podCount?: number;
  brandCount?: number;
  pendingLeaves?: number;
  atRiskBrandCount?: number;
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
    coveragePercent?: number;
    totalActiveProcesses?: number;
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
    statusColumns?: {
      needsAttention: ColumnCardItem[];
      inProgress: ColumnCardItem[];
      waiting: ColumnCardItem[];
      resolved: ColumnCardItem[];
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
    recentActivity: Array<{
      id: string;
      actorName: string;
      actorRole: string;
      actionType: string;
      summary: string;
      createdAt: string;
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

function mapFeedbackHumanLabel(cat: string) {
  if (cat === "APPRECIATION") return "Praise";
  if (cat === "IMPROVEMENT_REQUIRED") return "Improvement";
  return "General";
}

export default function DashboardPage() {
  const { viewMode, selectedEmployeeId, employees, selectedMonth } = useViewMode();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sickDayOpen, setSickDayOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [timelineHorizon, setTimelineHorizon] = useState<"month" | "week" | "day">(
    "week"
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
      const ovRes = await fetch(`/api/overview?${params.toString()}`);
      setData(await ovRes.json());
    } catch {
      setData({ connected: false, error: "Could not load your dashboard right now." });
    } finally {
      setLoading(false);
    }
  }, [viewMode, selectedEmployeeId, attMonth]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ month: attMonth });
    if (viewMode === "EMPLOYEE" && selectedEmployeeId) {
      params.set("employeeId", selectedEmployeeId);
    }
    fetch(`/api/overview?${params.toString()}`)
      .then((r) => r.json())
      .then((ov) => {
        if (active) setData(ov);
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
  }, [viewMode, selectedEmployeeId, attMonth]);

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
        setActionMsg(
          `Checked in as ${status === "PRESENT" ? "Present" : "Late"} for today.`
        );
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
        setActionMsg("Task started and moved to In progress.");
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

  const headerActions = useMemo(() => {
    if (viewMode === "EMPLOYEE") {
      const checkedIn = Boolean(data?.employeeDashboard?.todayAttendance);
      return (
        <div className="flex flex-wrap items-center gap-2">
          {checkedIn ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-covered-bg)] border border-[var(--status-covered-border)] px-3.5 py-2 text-xs font-semibold text-[var(--status-covered-text)]">
              <CheckCircle2 className="h-4 w-4" />
              Checked in ({data?.employeeDashboard?.todayAttendance?.status})
            </span>
          ) : (
            <button
              type="button"
              disabled={checkInBusy}
              onClick={() => void handleEmployeeCheckIn("PRESENT")}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
            >
              <ClipboardCheck className="h-4 w-4" />
              {checkInBusy ? "Checking in..." : "Check in now"}
            </button>
          )}
          <Link
            href="/tasks"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-dark)] bg-white/10 px-4 py-2 text-xs font-semibold text-[var(--text-on-dark)] hover:bg-white/20"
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
          className="inline-flex items-center gap-2 rounded-full border border-[var(--border-dark)] bg-white/10 px-4 py-2 text-xs font-semibold text-[var(--text-on-dark)] hover:bg-white/20"
        >
          <Thermometer className="h-4 w-4 text-[var(--status-risk)]" aria-hidden="true" />
          Someone out sick?
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setQuickMenuOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-dark)] bg-white/10 px-4 py-2 text-xs font-semibold text-[var(--text-on-dark)] hover:bg-white/20"
          >
            More options
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
          {quickMenuOpen && (
            <div className="absolute right-0 mt-2 w-52 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-2 shadow-xl z-40 text-xs text-[var(--text-primary)]">
              <Link
                href="/team?action=new"
                onClick={() => setQuickMenuOpen(false)}
                className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-soft)]"
              >
                + Add team member
              </Link>
              <Link
                href="/brands?action=new"
                onClick={() => setQuickMenuOpen(false)}
                className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-soft)]"
              >
                + Add brand
              </Link>
              <Link
                href="/tasks?action=new"
                onClick={() => setQuickMenuOpen(false)}
                className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-soft)]"
              >
                + Assign task
              </Link>
              <Link
                href="/conflicts"
                onClick={() => setQuickMenuOpen(false)}
                className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-soft)]"
              >
                See what needs attention
              </Link>
            </div>
          )}
        </div>

        <Link
          href="/roster"
          className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)]"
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
            <div key={i} className="h-32 animate-pulse surface-card" />
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-64 animate-pulse surface-card" />
          ))}
        </div>
      </div>
    );
  }

  if (data && !data.connected) {
    return (
      <div className="surface-card p-6 border-amber-200">
        <div className="flex items-start gap-3">
          <Database className="h-5 w-5 text-[var(--status-risk)] mt-0.5 shrink-0" />
          <div>
            <p className="text-base font-semibold text-[var(--text-primary)]">
              We couldn&apos;t reach the database
            </p>
            <p className="mt-1 text-sm text-[var(--text-muted)]">{data.error}</p>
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

        {/* Urgent Pop-up Modal until started */}
        {unstartedUrgent && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Urgent task waiting for you"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          >
            <div className="w-full max-w-md rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-6 shadow-2xl space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--status-gap-bg)] text-[var(--status-gap-text)]">
                  <AlertCircle className="h-5 w-5" />
                </div>
                <div>
                  <span className="inline-flex rounded-full bg-[var(--priority-urgent-bg)] border border-[var(--priority-urgent-border)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--priority-urgent-text)]">
                    Urgent task assigned
                  </span>
                  <h2 className="mt-1.5 text-lg font-semibold text-[var(--text-primary)]">
                    {unstartedUrgent.title}
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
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
                  className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                >
                  View later
                </button>
                <button
                  type="button"
                  disabled={startingTaskId === unstartedUrgent.id}
                  onClick={() => void handleStartUrgentTask(unstartedUrgent.id)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-5 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)]"
                >
                  <Play className="h-3.5 w-3.5" />
                  {startingTaskId === unstartedUrgent.id ? "Starting..." : "Start now"}
                </button>
              </div>
            </div>
          </div>
        )}

        {actionMsg && (
          <div className="surface-card border-[var(--status-covered-border)] bg-[var(--status-covered-bg)] px-4 py-3 text-sm font-medium text-[var(--status-covered-text)]">
            {actionMsg}
          </div>
        )}

        {/* Persistent Urgent Task Banner */}
        {urgentTasks.some((t) => t.status === "NOT_STARTED") && (
          <section className="surface-card border-[var(--status-gap-border)] p-5">
            {(() => {
              const t = urgentTasks.find((x) => x.status === "NOT_STARTED")!;
              return (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--status-gap-bg)] text-[var(--status-gap-text)]">
                      <AlertCircle className="h-5 w-5" />
                    </div>
                    <div>
                      <span className="rounded-full bg-[var(--priority-urgent-bg)] border border-[var(--priority-urgent-border)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--priority-urgent-text)]">
                        Urgent task waiting
                      </span>
                      <p className="mt-1 text-base font-semibold text-[var(--text-primary)]">
                        {t.title}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {t.brand?.name ?? "Operations"}
                        {t.deadline ? ` · Due ${t.deadline.slice(0, 10)}` : ""}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={startingTaskId === t.id}
                    onClick={() => void handleStartUrgentTask(t.id)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)]"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Start now
                  </button>
                </div>
              );
            })()}
          </section>
        )}

        {/* 4 Summary Cards with bottom progress bar */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="surface-card overflow-hidden flex flex-col justify-between">
            <div className="p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                <span>Assigned to you</span>
                <CheckSquare className="h-4 w-4" />
              </div>
              <p className="mt-3 text-3xl font-light text-[var(--text-primary)]">
                {assignedToYou.length}
              </p>
              <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                {empDash?.tasks.inProgress.length ?? 0} in progress ·{" "}
                {empDash?.tasks.overdue.length ?? 0} past due
              </p>
            </div>
            <div className="h-1.5 w-full bg-[var(--accent-soft)]">
              <div
                className="h-full bg-[var(--bg-dark)]"
                style={{
                  width: `${Math.min(100, Math.max(15, assignedToYou.length * 20))}%`,
                }}
              />
            </div>
          </div>

          <div className="surface-card overflow-hidden flex flex-col justify-between">
            <div className="p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                <span>Today&apos;s attendance</span>
                <ClipboardCheck className="h-4 w-4 text-[var(--status-covered)]" />
              </div>
              <p className="mt-3 text-2xl font-light text-[var(--text-primary)]">
                {empDash?.todayAttendance?.status === "PRESENT"
                  ? "Present"
                  : empDash?.todayAttendance?.status === "LATE"
                  ? "Late"
                  : "Not checked in"}
              </p>
              <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                {monthAtt?.presentCount ?? 0} present · {monthAtt?.absentCount ?? 0} absent ·{" "}
                {monthAtt?.leaveCount ?? 0} leave
              </p>
            </div>
            <div className="h-1.5 w-full bg-[var(--accent-soft)]">
              <div
                className="h-full bg-[var(--status-covered)]"
                style={{ width: empDash?.todayAttendance ? "100%" : "20%" }}
              />
            </div>
          </div>

          <div className="surface-card overflow-hidden flex flex-col justify-between">
            <div className="p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                <span>Your brands</span>
                <Store className="h-4 w-4" />
              </div>
              <p className="mt-3 text-3xl font-light text-[var(--text-primary)]">
                {summary?.assignedBrandsCount ?? 0}
              </p>
              <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                {summary?.assignedProcessCount ?? 0} processes · Daily cap{" "}
                {summary?.dailyWorkloadLimit ?? 5}
              </p>
            </div>
            <div className="h-1.5 w-full bg-[var(--accent-soft)]">
              <div className="h-full bg-[var(--priority-normal-text)]" style={{ width: "70%" }} />
            </div>
          </div>

          <div className="surface-card overflow-hidden flex flex-col justify-between">
            <div className="p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                <span>Today&apos;s shift plan</span>
                <CalendarOff className="h-4 w-4" />
              </div>
              <div className="mt-3">
                {empDash?.todayRosterStatus ? (
                  <RosterStatusPill code={empDash.todayRosterStatus as RosterCode} />
                ) : (
                  <span className="text-sm font-semibold text-[var(--text-muted)]">
                    No schedule yet
                  </span>
                )}
              </div>
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                {summary?.availableCompOffsCount ?? 0} comp-off credit(s)
              </p>
            </div>
            <div className="h-1.5 w-full bg-[var(--accent-soft)]">
              <div className="h-full bg-[var(--status-covered)]" style={{ width: "100%" }} />
            </div>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-6">
            <div className="surface-card p-6">
              <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
                <div>
                  <h2 className="text-lg font-normal text-[var(--text-primary)]">
                    Assigned to you
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Tap any task to mark progress, share a blocker or log hours.
                  </p>
                </div>
                <Link
                  href="/tasks"
                  className="rounded-full bg-[var(--accent-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:opacity-85"
                >
                  Open tasks
                </Link>
              </div>

              {assignedToYou.length === 0 ? (
                <div className="py-10 text-center text-sm text-[var(--text-muted)]">
                  All caught up! No active tasks assigned right now.
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {assignedToYou.slice(0, 5).map((task) => (
                    <div
                      key={task.id}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          href={`/tasks?taskId=${task.id}`}
                          className="text-sm font-semibold text-[var(--text-primary)] hover:underline"
                        >
                          {task.title}
                        </Link>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                              task.priority === "URGENT"
                                ? "bg-[var(--priority-urgent-bg)] text-[var(--priority-urgent-text)] border-[var(--priority-urgent-border)]"
                                : task.priority === "HIGH"
                                ? "bg-[var(--priority-high-bg)] text-[var(--priority-high-text)] border-[var(--priority-high-border)]"
                                : "bg-[var(--priority-normal-bg)] text-[var(--priority-normal-text)] border-[var(--priority-normal-border)]"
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
                              className="rounded-full bg-[var(--accent-primary)] px-3.5 py-1 text-[11px] font-bold text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)]"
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

            <div className="surface-card p-6">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
                <h2 className="text-lg font-normal text-[var(--text-primary)]">
                  Your next 7 days
                </h2>
                <Link
                  href="/roster"
                  className="text-xs font-semibold text-[var(--text-primary)] hover:underline"
                >
                  Full month →
                </Link>
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {(empDash?.upcomingSchedule ?? []).map((day) => (
                  <div
                    key={day.date}
                    className="flex items-center justify-between rounded-2xl bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">
                        {day.date}
                      </p>
                      {day.holidayName && (
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {day.holidayName}
                        </p>
                      )}
                    </div>
                    {day.rosterStatus ? (
                      <RosterStatusPill code={day.rosterStatus as RosterCode} />
                    ) : (
                      <span className="text-[var(--text-muted)]">Not set</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <EmployeeCalendar
              monthKey={monthAtt?.monthKey ?? attMonth}
              onMonthChange={setAttMonth}
              days={monthAtt?.days ?? []}
              mode="attendance"
              compact
              title="This month's attendance"
            />

            <div className="surface-card p-6">
              <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-subtle)]">
                <MessageSquare className="h-4 w-4 text-[var(--text-muted)]" />
                <h2 className="text-lg font-normal text-[var(--text-primary)]">
                  Feedback from your manager
                </h2>
              </div>
              {(empDash?.recentFeedback ?? []).length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                  No feedback notes shared yet.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {(empDash?.recentFeedback ?? []).slice(0, 4).map((fb) => (
                    <div
                      key={fb.id}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--accent-soft)]/60 p-3.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-[var(--text-primary)]">
                          {fb.title}
                        </p>
                        <span className="rounded-full bg-[var(--bg-card-solid)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]">
                          {mapFeedbackHumanLabel(fb.category)}
                        </span>
                      </div>
                      <p className="text-[var(--text-muted)] leading-relaxed">
                        {fb.description}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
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
  const coveragePct = ma?.coveragePercent ?? 100;
  const gapsToday = data?.todayGapsCount ?? 0;
  const atRiskCount = data?.atRiskBrandCount ?? 0;
  const pendingLeaves = data?.pendingLeaves ?? 0;
  const cols = ma?.statusColumns;

  const maxPodSize = Math.max(
    1,
    ...(ma?.podBreakdown ?? []).map((p) => p.totalEmployees)
  );

  // Donut dasharrays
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

  const STATUS_COLUMNS = [
    {
      title: "Needs attention",
      items: cols?.needsAttention ?? [],
      badgeStatus: "gap" as const,
      emptyText: "Nothing urgent right now.",
    },
    {
      title: "In progress",
      items: cols?.inProgress ?? [],
      badgeStatus: "info" as const,
      emptyText: "No tasks currently active.",
    },
    {
      title: "Waiting",
      items: cols?.waiting ?? [],
      badgeStatus: "at_risk" as const,
      emptyText: "No tasks waiting to start.",
    },
    {
      title: "Resolved",
      items: cols?.resolved ?? [],
      badgeStatus: "covered" as const,
      emptyText: "Completed tasks will appear here.",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeaderConfig
        title="Dashboard"
        subtitle={`Overview for ${todayDisplay} · Active schedule month ${selectedMonth}`}
        helpAnchor="overview"
        actions={headerActions}
      />

      {/* Row 1: 4 Summary Cards with Progress Bar along bottom edge */}
      <section aria-label="Today's key numbers" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/conflicts"
          className="surface-card overflow-hidden flex flex-col justify-between hover:border-[var(--text-primary)]/40 transition-colors"
        >
          <div className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
              <span>Gaps today</span>
              <AlertCircle className="h-4 w-4 text-[var(--status-gap)]" />
            </div>
            <p className="mt-3 text-3xl font-light text-[var(--text-primary)]">
              {gapsToday}
            </p>
            <p className="mt-1.5 text-xs text-[var(--text-muted)]">
              {gapsToday === 0 ? "Every open shift covered" : "Need someone assigned"}
            </p>
          </div>
          <div className="h-1.5 w-full bg-[var(--accent-soft)]">
            <div
              className="h-full transition-all"
              style={{
                width: gapsToday === 0 ? "100%" : `${Math.min(100, gapsToday * 25)}%`,
                backgroundColor:
                  gapsToday === 0 ? "var(--status-covered)" : "var(--status-gap)",
              }}
            />
          </div>
        </Link>

        <Link
          href="/brands"
          className="surface-card overflow-hidden flex flex-col justify-between hover:border-[var(--text-primary)]/40 transition-colors"
        >
          <div className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
              <span>At-risk brands</span>
              <AlertTriangle className="h-4 w-4 text-[var(--status-risk)]" />
            </div>
            <p className="mt-3 text-3xl font-light text-[var(--text-primary)]">
              {atRiskCount}
            </p>
            <p className="mt-1.5 text-xs text-[var(--text-muted)]">
              Single person, no backup
            </p>
          </div>
          <div className="h-1.5 w-full bg-[var(--accent-soft)]">
            <div
              className="h-full bg-[var(--status-risk)] transition-all"
              style={{
                width: `${Math.min(
                  100,
                  Math.round((atRiskCount / Math.max(1, data?.brandCount ?? 20)) * 100)
                )}%`,
              }}
            />
          </div>
        </Link>

        <Link
          href="/leave"
          className="surface-card overflow-hidden flex flex-col justify-between hover:border-[var(--text-primary)]/40 transition-colors"
        >
          <div className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
              <span>Pending leave</span>
              <CalendarOff className="h-4 w-4 text-[var(--priority-normal-text)]" />
            </div>
            <p className="mt-3 text-3xl font-light text-[var(--text-primary)]">
              {pendingLeaves}
            </p>
            <p className="mt-1.5 text-xs text-[var(--text-muted)]">
              {ma?.employeesOnLeaveToday ?? 0} away today
            </p>
          </div>
          <div className="h-1.5 w-full bg-[var(--accent-soft)]">
            <div
              className="h-full bg-[var(--priority-normal-text)] transition-all"
              style={{ width: `${Math.min(100, Math.max(10, pendingLeaves * 20))}%` }}
            />
          </div>
        </Link>

        <Link
          href="/roster"
          className="surface-card overflow-hidden flex flex-col justify-between hover:border-[var(--text-primary)]/40 transition-colors"
        >
          <div className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
              <span>Coverage %</span>
              <ShieldCheck className="h-4 w-4 text-[var(--status-covered)]" />
            </div>
            <p className="mt-3 text-3xl font-light text-[var(--text-primary)]">
              {coveragePct}%
            </p>
            <p className="mt-1.5 text-xs text-[var(--text-muted)]">
              {ma?.freeToAssignCount ?? 0} team members free (&lt;70%)
            </p>
          </div>
          <div className="h-1.5 w-full bg-[var(--accent-soft)]">
            <div
              className="h-full bg-[var(--status-covered)] transition-all"
              style={{ width: `${coveragePct}%` }}
            />
          </div>
        </Link>
      </section>

      {/* Row 2: 4 Status Columns (Needs attention / In progress / Waiting / Resolved) */}
      <section aria-label="Operations board" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STATUS_COLUMNS.map((col) => (
          <div key={col.title} className="surface-card p-5 flex flex-col space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {col.title}
              </h2>
              <StatusBadge status={col.badgeStatus} label={String(col.items.length)} />
            </div>

            {col.items.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                {col.emptyText}
              </p>
            ) : (
              <div className="space-y-2.5">
                {col.items.map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    className="block rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-3 text-xs hover:border-[var(--text-primary)]/40 transition-colors"
                  >
                    <p className="font-semibold text-[var(--text-primary)] line-clamp-1">
                      {item.title}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)] line-clamp-2">
                      {item.subtitle}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
      </section>

      {/* Row 3: Weekly Timeline Card with Month / Week / Day toggle + Attendance Donut */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 panel-dark p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-normal text-[var(--text-on-dark)]">
                Pod capacity timeline
              </h2>
              <p className="text-xs text-[var(--text-on-dark-muted)]">
                Active specialists, brand coverage load and completion across pods.
              </p>
            </div>

            <div className="inline-flex rounded-full bg-white/10 p-1 border border-[var(--border-dark)]">
              {(["month", "week", "day"] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setTimelineHorizon(h)}
                  className={`rounded-full px-3.5 py-1 text-xs font-semibold capitalize transition-colors ${
                    timelineHorizon === h
                      ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                      : "text-[var(--text-on-dark-muted)] hover:text-[var(--text-on-dark)]"
                  }`}
                >
                  {h}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {(ma?.podBreakdown ?? []).map((pod) => {
              const barPct =
                timelineHorizon === "day"
                  ? Math.round((pod.activeCount / Math.max(1, pod.totalEmployees)) * 100)
                  : timelineHorizon === "week"
                  ? Math.round((pod.activeCount / maxPodSize) * 100)
                  : pod.completionRate;
              return (
                <div
                  key={pod.id}
                  className="panel-slate p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="min-w-[140px]">
                    <p className="text-sm font-semibold text-[var(--text-on-slate)]">
                      {pod.name}
                    </p>
                    <p className="text-xs text-[var(--text-on-slate-muted)]">
                      {pod.activeCount} active · {pod.onLeaveCount} away · {pod.brandCount}{" "}
                      brands
                    </p>
                  </div>
                  <div className="flex-1 min-w-[160px] space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-on-slate)]">
                      <span>
                        {timelineHorizon === "month"
                          ? "Task completion"
                          : timelineHorizon === "week"
                          ? "Weekly staffing"
                          : "Today available"}
                      </span>
                      <span>{barPct}%</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/50">
                      <div
                        className="h-full rounded-full bg-[var(--bg-dark)] transition-all"
                        style={{ width: `${Math.max(8, barPct)}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Today's Attendance Summary */}
        <div className="lg:col-span-5 surface-card p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-normal text-[var(--text-primary)]">
                Today&apos;s attendance
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Real check-ins on {att?.date} (separate from roster plan)
              </p>
            </div>
            <Link
              href="/attendance"
              aria-label="Open Attendance"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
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
              <circle cx="70" cy="70" r="52" fill="none" stroke="#E8EFF7" strokeWidth="18" />
              <circle
                cx="70"
                cy="70"
                r="52"
                fill="none"
                stroke="#0E9F6E"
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
                stroke="#7F98AE"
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
                stroke="#26282C"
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
                stroke="#DC2626"
                strokeWidth="18"
                strokeDasharray={`${segAbsent} ${C}`}
                strokeDashoffset={-(segPresent + segUnmarked + segLeave)}
                transform="rotate(-90 70 70)"
              />
              <text x="70" y="67" textAnchor="middle" className="fill-[#1B1D20] text-xl font-semibold">
                {att?.present ?? 0}
              </text>
              <text x="70" y="84" textAnchor="middle" className="fill-[#5B6470] text-[10px]">
                Present
              </text>
            </svg>

            <div className="space-y-2.5 text-xs min-w-[155px]">
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 text-[var(--text-primary)]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-covered)]" />
                  Present
                </span>
                <span className="font-semibold text-[var(--text-primary)]">
                  {att?.present ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 text-[var(--text-primary)]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#7F98AE]" />
                  Not checked in / Late
                </span>
                <span className="font-semibold text-[var(--text-primary)]">
                  {(att?.unmarked ?? 0) + (att?.late ?? 0) + (att?.halfDay ?? 0)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 text-[var(--text-primary)]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--bg-dark)]" />
                  On leave
                </span>
                <span className="font-semibold text-[var(--text-primary)]">
                  {att?.onApprovedLeave ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 text-[var(--text-primary)]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-gap)]" />
                  Absent
                </span>
                <span className="font-semibold text-[var(--text-primary)]">
                  {att?.absent ?? 0}
                </span>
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
