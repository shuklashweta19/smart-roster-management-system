"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarOff,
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
  Award,
  Clock,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { SickDayModal } from "@/components/SickDayModal";
import { RosterStatusPill, type RosterCode } from "@/components/RosterStatusPill";
import {
  computeTeamFairnessAverage,
  formatMinutesAsHours,
  getTaskOverdueDays,
  isTaskOverdue,
} from "@/lib/workforce";

interface ColumnCardItem {
  id: string;
  kind: "task" | "gap" | "risk" | "rule";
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
  ruleIssuesCount?: number;
  backupWarningsCount?: number;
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
    statusColumns?: {
      needsAttention: ColumnCardItem[];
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
      overdue: EmployeeTaskItem[];
      inProgress: EmployeeTaskItem[];
    };
    recentFeedback: Array<{
      id: string;
      title: string;
      description: string;
      category: string;
      feedbackDate: string;
      authorName: string;
    }>;
    monthlyAttendanceSummary?: {
      monthKey: string;
      presentCount: number;
      absentCount: number;
      leaveCount: number;
    };
  } | null;
  error?: string;
}

interface EmployeeTaskItem {
  id: string;
  title: string;
  priority: string;
  status: string;
  deadline: string | null;
  estimatedMinutes: number;
  actualMinutes: number;
  createdByName: string;
  brand: { id: string; name: string } | null;
}

interface NotificationBrief {
  id: string;
  title: string;
  message: string;
  linkUrl: string | null;
  createdAt: string;
}

function mapFeedbackHumanLabel(cat: string) {
  if (cat === "APPRECIATION") return "Praise";
  if (cat === "IMPROVEMENT_REQUIRED") return "Improvement";
  return "General";
}

export default function DashboardPage() {
  const { viewMode, selectedEmployeeId, employees, selectedMonth } = useViewMode();
  const [data, setData] = useState<OverviewData | null>(null);
  const [avgFairness, setAvgFairness] = useState<number | null>(null);
  const [recentNotifications, setRecentNotifications] = useState<NotificationBrief[]>([]);
  const [loading, setLoading] = useState(true);
  const [sickDayOpen, setSickDayOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [checkInBusy, setCheckInBusy] = useState(false);
  const [startingTaskId, setStartingTaskId] = useState<string | null>(null);
  const [urgentSeenThisSession, setUrgentSeenThisSession] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId);

  const refreshDashboard = useCallback(async () => {
    const params = new URLSearchParams({ month: selectedMonth });
    if (viewMode === "EMPLOYEE" && selectedEmployeeId) {
      params.set("employeeId", selectedEmployeeId);
    }
    try {
      const [ovRes, insRes, notifRes] = await Promise.all([
        fetch(`/api/overview?${params.toString()}`),
        viewMode === "MANAGER"
          ? fetch(`/api/insights?month=${encodeURIComponent(selectedMonth)}`)
          : Promise.resolve(null),
        viewMode === "MANAGER"
          ? fetch("/api/notifications?role=Manager")
          : Promise.resolve(null),
      ]);
      if (ovRes.ok) setData(await ovRes.json());
      if (insRes && insRes.ok) {
        const ins = await insRes.json();
        setAvgFairness(computeTeamFairnessAverage(ins?.fairnessScores));
      }
      if (notifRes && notifRes.ok) {
        const nj = await notifRes.json();
        setRecentNotifications((nj.notifications ?? []).slice(0, 4));
      }
    } catch {
      setData({ connected: false, error: "Could not load your dashboard right now." });
    } finally {
      setLoading(false);
    }
  }, [viewMode, selectedEmployeeId, selectedMonth]);

  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      if (typeof window !== "undefined" && selectedEmployeeId) {
        const key = `urgent_popup_seen_${selectedEmployeeId}`;
        setUrgentSeenThisSession(sessionStorage.getItem(key) === "1");
      }
    }, 0);

    const params = new URLSearchParams({ month: selectedMonth });
    if (viewMode === "EMPLOYEE" && selectedEmployeeId) {
      params.set("employeeId", selectedEmployeeId);
    }

    Promise.all([
      fetch(`/api/overview?${params.toString()}`).then((r) => r.json()),
      viewMode === "MANAGER"
        ? fetch(`/api/insights?month=${encodeURIComponent(selectedMonth)}`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
      viewMode === "MANAGER"
        ? fetch("/api/notifications?role=Manager")
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([ov, ins, nj]) => {
        if (!active) return;
        setData(ov);
        setAvgFairness(computeTeamFairnessAverage(ins?.fairnessScores));
        if (nj?.notifications) {
          setRecentNotifications(nj.notifications.slice(0, 4));
        }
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
      clearTimeout(t);
    };
  }, [viewMode, selectedEmployeeId, selectedMonth]);

  const dismissUrgentPopupOnce = () => {
    if (typeof window !== "undefined" && selectedEmployeeId) {
      sessionStorage.setItem(`urgent_popup_seen_${selectedEmployeeId}`, "1");
    }
    setUrgentSeenThisSession(true);
  };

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
    dismissUrgentPopupOnce();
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
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-covered-bg)] border border-[var(--status-covered-border)] px-4 py-2 text-[13px] font-semibold text-[var(--status-covered-text)]">
              <CheckCircle2 className="h-4 w-4" />
              Checked in ({data?.employeeDashboard?.todayAttendance?.status})
            </span>
          ) : (
            <button
              type="button"
              disabled={checkInBusy}
              onClick={() => void handleEmployeeCheckIn("PRESENT")}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[13px] font-bold text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
            >
              <ClipboardCheck className="h-4 w-4" />
              {checkInBusy ? "Checking in..." : "Check in"}
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSickDayOpen(true)}
          className="inline-flex items-center gap-2 rounded-full border border-[var(--border-dark)] bg-white/10 px-4 py-2 text-[13px] font-semibold text-[var(--text-on-dark)] hover:bg-white/20"
        >
          <Thermometer className="h-4 w-4 text-[var(--status-risk)]" aria-hidden="true" />
          Mark sick
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setQuickMenuOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-dark)] bg-white/10 px-4 py-2 text-[13px] font-semibold text-[var(--text-on-dark)] hover:bg-white/20"
          >
            More options
            <ChevronDown className="h-4 w-4" />
          </button>
          {quickMenuOpen && (
            <div className="absolute right-0 mt-2 w-56 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-2 shadow-xl z-40 text-[13px] text-[var(--text-primary)]">
              <Link
                href="/brands?risk=1"
                onClick={() => setQuickMenuOpen(false)}
                className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-soft)]"
              >
                At-risk brands
              </Link>
              <Link
                href="/team?action=new"
                onClick={() => setQuickMenuOpen(false)}
                className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-soft)]"
              >
                Add team member
              </Link>
              <Link
                href="/brands?action=new"
                onClick={() => setQuickMenuOpen(false)}
                className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-soft)]"
              >
                Add brand
              </Link>
              <Link
                href="/tasks?action=new"
                onClick={() => setQuickMenuOpen(false)}
                className="block rounded-xl px-3 py-2 font-medium hover:bg-[var(--accent-soft)]"
              >
                Assign task
              </Link>
            </div>
          )}
        </div>

        <Link
          href="/roster"
          className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[13px] font-bold text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)]"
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
        <PageHeaderConfig title="Dashboard" subtitle="Loading your workspace..." helpAnchor="overview" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="surface-card h-28 animate-pulse" />
          ))}
        </div>
        <div className="surface-card h-64 animate-pulse" />
      </div>
    );
  }

  if (!data?.connected) {
    return (
      <div className="surface-card p-8 text-center">
        <PageHeaderConfig
          title="Database Setup Required"
          subtitle="Connect Postgres and seed your sample team to start."
          helpAnchor="overview"
        />
        <Database className="mx-auto h-8 w-8 text-[var(--status-risk)]" aria-hidden="true" />
        <h2 className="mt-3 text-[20px] font-semibold text-[var(--text-primary)]">
          Database Not Connected
        </h2>
        <p className="mt-1 text-[15px] text-[var(--text-muted)]">
          {data?.error ?? "Check DATABASE_URL and run migrations + seed."}
        </p>
      </div>
    );
  }

  // =========================================================================
  // EMPLOYEE DASHBOARD (Simpler personal view)
  // =========================================================================
  if (viewMode === "EMPLOYEE") {
    const empDash = data.employeeDashboard;
    const summary = data.employeeSummary;
    const monthAtt = empDash?.monthlyAttendanceSummary;
    const todayIsoForTasks = empDash?.todayIso ?? new Date().toISOString().slice(0, 10);
    const assignedToYou = [...(empDash?.tasks.all ?? []).filter((t) => t.status !== "COMPLETED")].sort(
      (a, b) => {
        const aOver = isTaskOverdue(a, todayIsoForTasks) ? 0 : 1;
        const bOver = isTaskOverdue(b, todayIsoForTasks) ? 0 : 1;
        if (aOver !== bOver) return aOver - bOver;
        return (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999");
      }
    );
    const overdueTasks = assignedToYou.filter((t) => isTaskOverdue(t, todayIsoForTasks));
    const urgentTasks = empDash?.tasks.urgent ?? [];
    const unstartedUrgent = !urgentSeenThisSession
      ? urgentTasks.find((t) => t.status === "NOT_STARTED")
      : undefined;

    return (
      <div className="space-y-6">
        <PageHeaderConfig
          title={`Hi, ${selectedEmployee?.name ?? "there"}`}
          subtitle={`${summary?.podName ?? "Team"} · ${todayDisplay} · Your schedule, tasks and feedback`}
          helpAnchor="overview"
          actions={headerActions}
        />

        {/* Once-per-session Urgent Pop-up */}
        {unstartedUrgent && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Urgent task assigned"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          >
            <div className="w-full max-w-md rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-6 shadow-2xl space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--status-gap-bg)] text-[var(--status-gap-text)]">
                  <AlertCircle className="h-5 w-5" />
                </div>
                <div>
                  <span className="inline-flex rounded-full bg-[var(--priority-urgent-bg)] border border-[var(--priority-urgent-border)] px-3 py-0.5 text-[12px] font-semibold text-[var(--priority-urgent-text)]">
                    Urgent task
                  </span>
                  <h2 className="mt-2 text-[20px] font-semibold text-[var(--text-primary)]">
                    {unstartedUrgent.title}
                  </h2>
                  <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                    {unstartedUrgent.brand?.name ?? "Operations"}
                    {unstartedUrgent.deadline
                      ? ` · Due ${unstartedUrgent.deadline.slice(0, 10)}`
                      : ""}
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={dismissUrgentPopupOnce}
                  className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                >
                  Later
                </button>
                <button
                  type="button"
                  disabled={startingTaskId === unstartedUrgent.id}
                  onClick={() => void handleStartUrgentTask(unstartedUrgent.id)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-5 py-2 text-[13px] font-bold text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)]"
                >
                  <Play className="h-4 w-4" />
                  {startingTaskId === unstartedUrgent.id ? "Starting..." : "Start now"}
                </button>
              </div>
            </div>
          </div>
        )}

        {actionMsg && (
          <div className="surface-card border-[var(--status-covered-border)] bg-[var(--status-covered-bg)] px-4 py-3 text-[15px] font-medium text-[var(--status-covered-text)]">
            {actionMsg}
          </div>
        )}

        {/* 1. Simple Top Summary Row */}
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="surface-card p-5 space-y-2">
            <p className="text-[12px] font-semibold text-[var(--text-muted)]">
              Today&apos;s attendance
            </p>
            <p className="text-2xl font-bold text-[var(--text-primary)]">
              {empDash?.todayAttendance?.status === "PRESENT"
                ? "Present"
                : empDash?.todayAttendance?.status === "LATE"
                ? "Late"
                : "Not checked in"}
            </p>
            <p className="text-[13px] text-[var(--text-muted)]">
              This month: {monthAtt?.presentCount ?? 0} Present ·{" "}
              {monthAtt?.absentCount ?? 0} Absent · {monthAtt?.leaveCount ?? 0} Leave
            </p>
          </div>

          <div className="surface-card p-5 space-y-2">
            <p className="text-[12px] font-semibold text-[var(--text-muted)]">
              Assigned to you
            </p>
            <p className="text-2xl font-bold text-[var(--text-primary)]">
              {assignedToYou.length} tasks
            </p>
            <p className="text-[13px] text-[var(--text-muted)]">
              {empDash?.tasks.inProgress.length ?? 0} in progress ·{" "}
              <span
                className={
                  overdueTasks.length > 0
                    ? "font-semibold text-[var(--status-gap-text)]"
                    : ""
                }
              >
                {overdueTasks.length} overdue
              </span>
            </p>
          </div>

          <div className="surface-card p-5 space-y-2">
            <p className="text-[12px] font-semibold text-[var(--text-muted)]">
              Today&apos;s shift
            </p>
            <div className="pt-1">
              {empDash?.todayRosterStatus ? (
                <RosterStatusPill code={empDash.todayRosterStatus as RosterCode} />
              ) : (
                <span className="text-[15px] font-semibold text-[var(--text-muted)]">
                  No schedule yet
                </span>
              )}
            </div>
            <p className="text-[13px] text-[var(--text-muted)]">
              {summary?.assignedBrandsCount ?? 0} brands ·{" "}
              {summary?.availableCompOffsCount ?? 0} comp-offs
            </p>
          </div>
        </section>

        {/* 2. Assigned to You + Feedback for You */}
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 surface-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="type-section-heading">Assigned to you</h2>
              <Link
                href="/tasks"
                className="text-[13px] font-semibold text-[var(--text-primary)] hover:underline"
              >
                Open Tasks →
              </Link>
            </div>
            {overdueTasks.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--status-gap-border)] bg-[var(--status-gap-bg)] px-4 py-2.5 text-[13px] text-[var(--status-gap-text)]">
                <span className="inline-flex items-center gap-2 font-semibold">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {overdueTasks.length} overdue task(s) need a progress update
                </span>
                <Link
                  href={`/tasks?taskId=${overdueTasks[0].id}&action=update`}
                  className="font-bold underline hover:opacity-80"
                >
                  Update now →
                </Link>
              </div>
            )}
            {assignedToYou.length === 0 ? (
              <p className="py-6 text-center text-[15px] text-[var(--text-muted)]">
                All caught up! No open tasks assigned.
              </p>
            ) : (
              <div className="space-y-2.5">
                {assignedToYou.slice(0, 5).map((task) => {
                  const overdue = isTaskOverdue(task, todayIsoForTasks);
                  const overdueDays = overdue
                    ? getTaskOverdueDays(task.deadline, todayIsoForTasks)
                    : 0;
                  return (
                    <div
                      key={task.id}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${
                        overdue
                          ? "border-[var(--status-gap-border)] border-l-4 border-l-[var(--status-gap)] bg-[var(--status-gap-bg)]/25"
                          : "border-[var(--border-subtle)] bg-[var(--bg-card-solid)]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/tasks?taskId=${task.id}`}
                            className="text-[15px] font-semibold text-[var(--text-primary)] hover:underline"
                          >
                            {task.title}
                          </Link>
                          {overdue && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-gap-border)] bg-[var(--status-gap-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--status-gap-text)]">
                              <AlertTriangle className="h-3 w-3" />
                              Overdue{overdueDays > 0 ? ` (${overdueDays}d)` : ""}
                            </span>
                          )}
                        </div>
                        <p className="text-[13px] text-[var(--text-muted)]">
                          {task.brand?.name ?? "Operations"}
                          {task.deadline && (
                            <span
                              className={
                                overdue
                                  ? " font-semibold text-[var(--status-gap-text)]"
                                  : ""
                              }
                            >
                              {overdue
                                ? ` · Deadline passed: ${task.deadline.slice(0, 10)}`
                                : ` · Due ${task.deadline.slice(0, 10)}`}
                            </span>
                          )}{" "}
                          · Planned {formatMinutesAsHours(task.estimatedMinutes)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-3 py-1 text-[12px] font-semibold text-[var(--text-primary)]">
                          {task.priority === "MEDIUM" ? "Normal" : task.priority}
                        </span>
                        {overdue ? (
                          <Link
                            href={`/tasks?taskId=${task.id}&action=update`}
                            className="rounded-full bg-[var(--status-gap)] px-3.5 py-1.5 text-[12px] font-bold text-white hover:opacity-90"
                          >
                            Update progress
                          </Link>
                        ) : task.status === "NOT_STARTED" ? (
                          <button
                            type="button"
                            disabled={startingTaskId === task.id}
                            onClick={() => void handleStartUrgentTask(task.id)}
                            className="rounded-full bg-[var(--accent-primary)] px-3.5 py-1.5 text-[12px] font-bold text-[var(--accent-primary-text)]"
                          >
                            Start now
                          </button>
                        ) : (
                          <Link
                            href={`/tasks?taskId=${task.id}&action=update`}
                            className="rounded-full border border-[var(--border-subtle)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                          >
                            Update progress
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 surface-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-[var(--text-muted)]" />
              <h2 className="type-section-heading">Feedback for you</h2>
            </div>
            {(empDash?.recentFeedback ?? []).length === 0 ? (
              <p className="py-6 text-center text-[15px] text-[var(--text-muted)]">
                No feedback shared yet.
              </p>
            ) : (
              <div className="space-y-3">
                {(empDash?.recentFeedback ?? []).slice(0, 3).map((fb) => (
                  <div
                    key={fb.id}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--accent-soft)]/60 p-4 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                        {fb.title}
                      </p>
                      <span className="rounded-full bg-[var(--bg-card-solid)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--text-primary)]">
                        {mapFeedbackHumanLabel(fb.category)}
                      </span>
                    </div>
                    <p className="text-[13px] text-[var(--text-muted)]">{fb.description}</p>
                    <p className="text-[12px] text-[var(--text-muted)]">
                      {fb.authorName} · {fb.feedbackDate.slice(0, 10)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  // =========================================================================
  // MANAGER DASHBOARD (Strictly 3 Clean Bands: 4 Summary Cards -> Needs Attention -> Fairness + Recent Changes)
  // =========================================================================
  const ma = data.managerAnalytics;
  const coveragePct = ma?.coveragePercent ?? 100;
  const gapsToday = data.todayGapsCount ?? 0;
  const atRiskCount = data.atRiskBrandCount ?? 0;
  const pendingLeaves = data.pendingLeaves ?? 0;
  const attentionItems = ma?.statusColumns?.needsAttention ?? [];
  const recentHistory = ma?.recentActivity ?? [];

  return (
    <div className="space-y-8">
      <PageHeaderConfig
        title="Dashboard"
        subtitle={`Overview for ${todayDisplay} · Active schedule month ${selectedMonth}`}
        helpAnchor="overview"
        actions={headerActions}
      />

      {/* Section 1: 4 Summary Cards */}
      <section aria-label="Today's key numbers" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/conflicts"
          className="surface-card overflow-hidden flex flex-col justify-between hover:border-[var(--text-primary)]/40 transition-colors"
        >
          <div className="p-5">
            <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-muted)]">
              <span>Gaps today</span>
              <AlertCircle className="h-4 w-4 text-[var(--status-gap)]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[var(--text-primary)]">{gapsToday}</p>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              {gapsToday === 0 ? "Every shift covered" : "Nobody covering"}
            </p>
          </div>
          <div className="h-1.5 w-full bg-[var(--accent-soft)]">
            <div
              className="h-full"
              style={{
                width: gapsToday === 0 ? "100%" : `${Math.min(100, gapsToday * 25)}%`,
                backgroundColor: gapsToday === 0 ? "var(--status-covered)" : "var(--status-gap)",
              }}
            />
          </div>
        </Link>

        <Link
          href="/brands?risk=1"
          className="surface-card overflow-hidden flex flex-col justify-between hover:border-[var(--text-primary)]/40 transition-colors"
        >
          <div className="p-5">
            <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-muted)]">
              <span>At-risk brands</span>
              <AlertTriangle className="h-4 w-4 text-[var(--status-risk)]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[var(--text-primary)]">{atRiskCount}</p>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              Single person, no backup
            </p>
          </div>
          <div className="h-1.5 w-full bg-[var(--accent-soft)]">
            <div
              className="h-full bg-[var(--status-risk)]"
              style={{
                width: `${Math.min(
                  100,
                  Math.round((atRiskCount / Math.max(1, data.brandCount ?? 20)) * 100)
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
            <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-muted)]">
              <span>Pending leave</span>
              <CalendarOff className="h-4 w-4 text-[var(--priority-normal-text)]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[var(--text-primary)]">{pendingLeaves}</p>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              {ma?.employeesOnLeaveToday ?? 0} away today
            </p>
          </div>
          <div className="h-1.5 w-full bg-[var(--accent-soft)]">
            <div
              className="h-full bg-[var(--priority-normal-text)]"
              style={{ width: `${Math.min(100, Math.max(10, pendingLeaves * 20))}%` }}
            />
          </div>
        </Link>

        <Link
          href="/roster"
          className="surface-card overflow-hidden flex flex-col justify-between hover:border-[var(--text-primary)]/40 transition-colors"
        >
          <div className="p-5">
            <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-muted)]">
              <span>Days covered</span>
              <ShieldCheck className="h-4 w-4 text-[var(--status-covered)]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[var(--text-primary)]">{coveragePct}%</p>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              {(data.monthGapsCount ?? 0) === 0
                ? (data.backupWarningsCount ?? 0) > 0
                  ? `0 gaps · ${data.backupWarningsCount} backup warnings`
                  : `${ma?.freeToAssignCount ?? 0} free to assign`
                : `${data.monthGapsCount} gap(s) in ${selectedMonth}`}
            </p>
          </div>
          <div className="h-1.5 w-full bg-[var(--accent-soft)]">
            <div
              className="h-full bg-[var(--status-covered)]"
              style={{ width: `${coveragePct}%` }}
            />
          </div>
        </Link>
      </section>

      {/* Section 2: Needs attention list */}
      <section className="surface-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="type-section-heading">Needs attention</h2>
            <p className="type-helper mt-0.5">
              Dated coverage gaps first, then no-backup brands and rule warnings.
            </p>
          </div>
          <Link
            href="/conflicts"
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[13px] font-bold text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)]"
          >
            Suggested cover
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>

        {attentionItems.length === 0 ? (
          <div className="rounded-2xl bg-[var(--status-covered-bg)] border border-[var(--status-covered-border)] p-5 flex items-center gap-3 text-[15px] font-medium text-[var(--status-covered-text)]">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>Everything is covered for {selectedMonth}. No open gaps.</span>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)]">
            {attentionItems.slice(0, 8).map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="flex flex-wrap items-center justify-between gap-3 p-4 hover:bg-[var(--accent-soft)]/50 transition-colors"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </p>
                  <p className="text-[13px] text-[var(--text-muted)] line-clamp-1">
                    {item.subtitle}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StatusBadge
                    status={item.kind === "gap" ? "gap" : "at_risk"}
                    label={item.tag}
                  />
                  <ArrowUpRight className="h-4 w-4 text-[var(--text-muted)]" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Section 3: Small Bottom Row — Fairness Card + Recent Changes */}
      <section className="grid gap-6 lg:grid-cols-12">
        {/* Fairness Score Card */}
        <div className="lg:col-span-5 surface-card p-6 flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="type-section-heading">Fairness score</h2>
              <p className="type-helper mt-1">
                Measures how evenly weekly days off and extra cover shifts are shared across the team.
              </p>
            </div>
            <Award className="h-6 w-6 text-[var(--status-covered)] shrink-0" />
          </div>

          <div className="flex items-end justify-between pt-2 border-t border-[var(--border-subtle)]">
            <div>
              <p className="text-3xl font-bold text-[var(--text-primary)]">
                {avgFairness !== null ? `${avgFairness} / 100` : "—"}
              </p>
              <p className="text-[12px] font-semibold text-[var(--text-muted)]">
                Team average for {selectedMonth}
              </p>
            </div>
            <Link
              href="/team"
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-4 py-2 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
            >
              See details
            </Link>
          </div>
        </div>

        {/* Recent Changes Card (notification & history content) */}
        <div className="lg:col-span-7 surface-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="type-section-heading">Recent changes</h2>
              <p className="type-helper mt-0.5">
                Latest schedule edits, leave decisions and alerts.
              </p>
            </div>
            <Link
              href="/history"
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-4 py-2 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
            >
              History &amp; undo
            </Link>
          </div>

          {recentHistory.length === 0 && recentNotifications.length === 0 ? (
            <p className="py-4 text-[15px] text-[var(--text-muted)]">
              No recent changes recorded yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {recentHistory.slice(0, 3).map((h) => (
                <li
                  key={h.id}
                  className="flex items-start justify-between gap-3 rounded-2xl bg-[var(--accent-soft)]/55 px-4 py-3 text-[13px]"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--text-primary)] line-clamp-1">
                      {h.summary}
                    </p>
                    <p className="text-[12px] text-[var(--text-muted)]">
                      {h.actorName} ({h.actorRole})
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-[12px] text-[var(--text-muted)]">
                    <Clock className="h-3.5 w-3.5" />
                    {new Date(h.createdAt).toLocaleDateString()}
                  </span>
                </li>
              ))}
              {recentHistory.length < 3 &&
                recentNotifications.slice(0, 3 - recentHistory.length).map((n) => (
                  <li
                    key={n.id}
                    className="flex items-start justify-between gap-3 rounded-2xl bg-[var(--accent-soft)]/55 px-4 py-3 text-[13px]"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--text-primary)] line-clamp-1">
                        {n.title}
                      </p>
                      <p className="text-[12px] text-[var(--text-muted)] line-clamp-1">
                        {n.message}
                      </p>
                    </div>
                    <span className="shrink-0 text-[12px] text-[var(--text-muted)]">
                      {new Date(n.createdAt).toLocaleDateString()}
                    </span>
                  </li>
                ))}
            </ul>
          )}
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
