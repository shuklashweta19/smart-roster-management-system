"use client";

import React, { useCallback, useEffect, useState } from "react";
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
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { useViewMode } from "@/components/ViewModeContext";
import { SickDayModal } from "@/components/SickDayModal";
import { computeTaskDurationMetrics, formatMinutesAsHours } from "@/lib/workforce";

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

function AvailabilityPill({ status }: { status: string }) {
  if (status === "AVAILABLE") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#55D99A]/20 px-2.5 py-0.5 text-xs font-medium text-[#065F46]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
        Available
      </span>
    );
  }
  if (status === "PARTIALLY_AVAILABLE") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#B9A0F5]/25 px-2.5 py-0.5 text-xs font-medium text-[#4C1D95]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#7C3AED]" />
        Partial
      </span>
    );
  }
  if (status === "ON_LEAVE") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
        On Leave
      </span>
    );
  }
  if (status === "FULLY_OCCUPIED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700">
        Occupied
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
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
  const [bottomTab, setBottomTab] = useState<"directory" | "attention" | "activity">(
    "directory"
  );
  const [checkInBusy, setCheckInBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId);

  const refreshDashboard = useCallback(async () => {
    const params = new URLSearchParams({ month: selectedMonth });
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
      setData({ connected: false, error: "Could not reach /api/overview." });
    } finally {
      setLoading(false);
    }
  }, [viewMode, selectedEmployeeId, selectedMonth]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ month: selectedMonth });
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
          setData({ connected: false, error: "Could not reach /api/overview." });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [viewMode, selectedEmployeeId, selectedMonth]);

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
          checkInNote: "Self check-in from Employee Overview",
          actorRole: "Employee",
          actorEmployeeId: selectedEmployeeId,
          actorName: selectedEmployee?.name ?? "Employee",
        }),
      });
      if (res.ok) {
        setActionMsg(`Checked in as ${status} for ${todayIso}.`);
        await refreshDashboard();
      }
    } finally {
      setCheckInBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-9 w-72 animate-pulse rounded-xl bg-zinc-200" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-2xl border border-[#E9EBEA] bg-white"
            />
          ))}
        </div>
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-8 h-72 animate-pulse rounded-2xl border border-[#E9EBEA] bg-white" />
          <div className="lg:col-span-4 h-72 animate-pulse rounded-2xl border border-[#E9EBEA] bg-white" />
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
            <h1 className="text-lg font-semibold text-zinc-900">
              Database Connection Required
            </h1>
            <p className="mt-1 text-sm text-zinc-600">{data.error}</p>
          </div>
        </div>
      </div>
    );
  }

  const todayDisplay = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  // =========================================================================
  // EMPLOYEE PERSONAL OVERVIEW
  // =========================================================================
  if (viewMode === "EMPLOYEE") {
    const empDash = data?.employeeDashboard;
    const summary = data?.employeeSummary;
    const urgentTasks = empDash?.tasks.urgent ?? [];
    const activeTasks = [
      ...(empDash?.tasks.inProgress ?? []),
      ...(empDash?.tasks.upcoming ?? []),
      ...(empDash?.tasks.overdue ?? []),
    ].filter((t, idx, arr) => arr.findIndex((x) => x.id === t.id) === idx);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
              Welcome back, {selectedEmployee?.name ?? "Team Member"}
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              {summary?.podName ?? "Unassigned Pod"} · {todayDisplay} · Focus on today&apos;s priorities
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {empDash?.todayAttendance ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#55D99A]/50 bg-[#55D99A]/15 px-3.5 py-2 text-xs font-semibold text-[#065F46]">
                <CheckCircle2 className="h-4 w-4" />
                Checked In: {empDash.todayAttendance.status}
              </span>
            ) : (
              <button
                type="button"
                disabled={checkInBusy}
                onClick={() => void handleEmployeeCheckIn("PRESENT")}
                className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-4 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                <ClipboardCheck className="h-4 w-4 text-[#55D99A]" />
                {checkInBusy ? "Checking in..." : "Check In Today"}
              </button>
            )}
            <Link
              href="/tasks"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E9EBEA] bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              View All Tasks
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {actionMsg && (
          <div className="rounded-xl border border-[#55D99A]/50 bg-[#55D99A]/15 px-4 py-2.5 text-sm text-[#065F46]">
            {actionMsg}
          </div>
        )}

        {/* Prominent Urgent Task Alert Card */}
        {urgentTasks.length > 0 && (
          <section
            aria-label="Urgent tasks"
            className="rounded-2xl border border-red-200 bg-white p-5 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <span className="inline-flex items-center rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
                    URGENT TASK ASSIGNED ({urgentTasks.length})
                  </span>
                  <h2 className="mt-1 text-base font-semibold text-zinc-900">
                    {urgentTasks[0].title}
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-600">
                    Brand: {urgentTasks[0].brand?.name ?? "Operations"} · Assigned by{" "}
                    {urgentTasks[0].createdByName}
                    {urgentTasks[0].deadline ? ` · Due ${urgentTasks[0].deadline.slice(0, 10)}` : ""}
                  </p>
                </div>
              </div>
              <Link
                href={`/tasks?taskId=${urgentTasks[0].id}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                Open Urgent Task
                <ArrowUpRight className="h-3.5 w-3.5 text-[#55D99A]" />
              </Link>
            </div>
          </section>
        )}

        {/* Clean 4 Employee KPI Cards */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#E9EBEA] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
              <span>Assigned Tasks</span>
              <CheckSquare className="h-4 w-4 text-zinc-400" />
            </div>
            <p className="mt-3 text-3xl font-bold text-zinc-900">
              {activeTasks.length}
            </p>
            <div className="mt-2 flex items-center gap-2 text-xs">
              <span className="rounded-full bg-[#B9A0F5]/20 px-2 py-0.5 font-medium text-[#4C1D95]">
                {empDash?.tasks.inProgress.length ?? 0} in progress
              </span>
              {(empDash?.tasks.overdue.length ?? 0) > 0 && (
                <span className="rounded-full bg-red-50 px-2 py-0.5 font-medium text-red-700">
                  {empDash?.tasks.overdue.length} overdue
                </span>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E9EBEA] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
              <span>Today&apos;s Status</span>
              <ClipboardCheck className="h-4 w-4 text-zinc-400" />
            </div>
            <p className="mt-3 text-2xl font-bold text-zinc-900">
              {empDash?.todayAttendance?.status ?? "Not Checked In"}
            </p>
            <p className="mt-2 text-xs text-zinc-500">
              Roster schedule:{" "}
              <span className="font-semibold text-zinc-800">
                {empDash?.todayRosterStatus ?? "Not generated"}
              </span>
            </p>
          </div>

          <div className="rounded-2xl border border-[#E9EBEA] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
              <span>My Brands</span>
              <Store className="h-4 w-4 text-zinc-400" />
            </div>
            <p className="mt-3 text-3xl font-bold text-zinc-900">
              {summary?.assignedBrandsCount ?? 0}
            </p>
            <p className="mt-2 text-xs text-zinc-500">
              {summary?.assignedProcessCount ?? 0} processes · Limit{" "}
              {summary?.dailyWorkloadLimit ?? 5}/day
            </p>
          </div>

          <div className="rounded-2xl border border-[#E9EBEA] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
              <span>Comp-Offs & Leave</span>
              <CalendarOff className="h-4 w-4 text-zinc-400" />
            </div>
            <p className="mt-3 text-3xl font-bold text-zinc-900">
              {summary?.availableCompOffsCount ?? 0}
            </p>
            <p className="mt-2 text-xs text-zinc-500">
              Available comp-offs · {summary?.activeLeavesCount ?? 0} active leaves
            </p>
          </div>
        </section>

        {/* Two clean panels: My Active Work + Schedule & Feedback */}
        <section className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-2xl border border-[#E9EBEA] bg-white p-6">
            <div className="flex items-center justify-between pb-4 border-b border-[#E9EBEA]">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">My Tasks</h2>
                <p className="text-xs text-zinc-500">
                  Update progress, report blockers, or log actual hours on the Tasks page.
                </p>
              </div>
              <Link
                href="/tasks"
                className="text-xs font-semibold text-zinc-900 hover:underline"
              >
                Open Tasks →
              </Link>
            </div>

            {activeTasks.length === 0 ? (
              <p className="py-8 text-center text-sm text-zinc-500">
                No active tasks assigned to you right now.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {activeTasks.slice(0, 5).map((task) => {
                  const metrics = computeTaskDurationMetrics({
                    status: task.status as
                      | "NOT_STARTED"
                      | "IN_PROGRESS"
                      | "BLOCKED"
                      | "UNDER_REVIEW"
                      | "COMPLETED",
                    estimatedMinutes: task.estimatedMinutes,
                    actualMinutes: task.actualMinutes,
                    remainingMinutes: task.remainingMinutes,
                    deadline: task.deadline,
                  });
                  return (
                    <Link
                      key={task.id}
                      href={`/tasks?taskId=${task.id}`}
                      className="block rounded-xl border border-[#E9EBEA] p-3.5 hover:border-zinc-300 transition-colors"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-zinc-900">
                          {task.title}
                        </p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            task.priority === "URGENT"
                              ? "bg-red-50 text-red-700"
                              : task.priority === "HIGH"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-zinc-100 text-zinc-700"
                          }`}
                        >
                          {task.priority}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-zinc-500">
                        {task.brand?.name ?? "Internal"} · Est{" "}
                        {formatMinutesAsHours(task.estimatedMinutes)} · Actual{" "}
                        {formatMinutesAsHours(task.actualMinutes)}
                        {task.deadline ? ` · Due ${task.deadline.slice(0, 10)}` : ""}
                      </p>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-100 flex">
                        {metrics.isNotStarted ? (
                          <div
                            className="h-full bg-red-500"
                            style={{ width: "100%" }}
                            title="Not started"
                          />
                        ) : (
                          <>
                            <div
                              className="h-full bg-[#55D99A]"
                              style={{ width: `${metrics.plannedBarPercent}%` }}
                            />
                            {metrics.overrunBarPercent > 0 && (
                              <div
                                className="h-full bg-orange-500"
                                style={{ width: `${metrics.overrunBarPercent}%` }}
                              />
                            )}
                          </>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-5">
            {/* 7-day schedule */}
            <div className="rounded-2xl border border-[#E9EBEA] bg-white p-6">
              <div className="flex items-center justify-between pb-3 border-b border-[#E9EBEA]">
                <h2 className="text-base font-semibold text-zinc-900">
                  Upcoming Schedule
                </h2>
                <Link
                  href="/leave"
                  className="text-xs font-medium text-zinc-600 hover:text-zinc-900"
                >
                  Full Calendar →
                </Link>
              </div>
              <div className="mt-3 space-y-2">
                {(empDash?.upcomingSchedule ?? []).map((day) => (
                  <div
                    key={day.date}
                    className="flex items-center justify-between rounded-xl bg-[#F5F6F5] px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-zinc-800">{day.date}</span>
                    <div className="flex items-center gap-2">
                      {day.holidayName && (
                        <span className="text-[11px] text-[#4C1D95]">
                          {day.holidayName}
                        </span>
                      )}
                      <span className="rounded-md bg-white border border-[#E9EBEA] px-2 py-0.5 font-semibold text-zinc-800">
                        {day.rosterStatus ?? "—"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent Private Feedback */}
            <div className="rounded-2xl border border-[#E9EBEA] bg-white p-6">
              <div className="flex items-center gap-2 pb-3 border-b border-[#E9EBEA]">
                <MessageSquare className="h-4 w-4 text-zinc-500" />
                <h2 className="text-base font-semibold text-zinc-900">
                  Recent Manager Feedback
                </h2>
              </div>
              {(empDash?.recentFeedback ?? []).length === 0 ? (
                <p className="py-5 text-center text-xs text-zinc-500">
                  No manager feedback recorded yet.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {(empDash?.recentFeedback ?? []).slice(0, 3).map((fb) => (
                    <div
                      key={fb.id}
                      className="rounded-xl border border-[#E9EBEA] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-zinc-900">{fb.title}</p>
                        <span className="rounded-full bg-[#B9A0F5]/20 px-2 py-0.5 text-[10px] font-medium text-[#4C1D95]">
                          {fb.category.replaceAll("_", " ")}
                        </span>
                      </div>
                      <p className="mt-1 text-zinc-600">{fb.description}</p>
                      <p className="mt-1.5 text-[11px] text-zinc-400">
                        {fb.authorName} · {fb.feedbackDate.slice(0, 10)}
                        {fb.rating ? ` · ★ ${fb.rating}/5` : ""}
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
  // MANAGER OVERVIEW DASHBOARD (Screenshot-inspired calm enterprise design)
  // =========================================================================
  const ma = data?.managerAnalytics;
  const att = ma?.attendanceSummary;
  const highRisks = risks.filter((r) => r.riskLevel === "HIGH");
  const maxPodSize = Math.max(
    1,
    ...(ma?.podBreakdown ?? []).map((p) => p.totalEmployees)
  );

  // Compute SVG donut arc dasharrays (circumference = 2 * pi * 52 = 326.7)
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
  const segUnmarked = (((att?.unmarked ?? 0) + (att?.late ?? 0) + (att?.halfDay ?? 0)) / attTotal) * C;
  const segLeave = ((att?.onApprovedLeave ?? 0) / attTotal) * C;
  const segAbsent = ((att?.absent ?? 0) / attTotal) * C;

  return (
    <div className="space-y-6">
      {/* Greeting & Clean Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            Welcome Back, Operations Manager
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Here&apos;s the latest overview of your workforce · {todayDisplay} · Roster{" "}
            <span className="font-medium text-zinc-700">{selectedMonth}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSickDayOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#E9EBEA] bg-white px-3.5 py-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <Thermometer className="h-4 w-4 text-amber-600" aria-hidden="true" />
            Sick Day Cover
          </button>

          {/* Grouped Quick Actions Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setQuickMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E9EBEA] bg-white px-3.5 py-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Quick Add
              <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
            </button>
            {quickMenuOpen && (
              <div className="absolute right-0 mt-2 w-48 rounded-2xl border border-[#E9EBEA] bg-white p-1.5 shadow-xl z-30 text-xs">
                <Link
                  href="/team?action=new"
                  onClick={() => setQuickMenuOpen(false)}
                  className="block rounded-lg px-3 py-2 font-medium text-zinc-700 hover:bg-[#F5F6F5]"
                >
                  + Add Employee
                </Link>
                <Link
                  href="/brands?action=new"
                  onClick={() => setQuickMenuOpen(false)}
                  className="block rounded-lg px-3 py-2 font-medium text-zinc-700 hover:bg-[#F5F6F5]"
                >
                  + Add Brand / Website
                </Link>
                <Link
                  href="/tasks?action=new"
                  onClick={() => setQuickMenuOpen(false)}
                  className="block rounded-lg px-3 py-2 font-medium text-zinc-700 hover:bg-[#F5F6F5]"
                >
                  + Assign Task
                </Link>
                <Link
                  href="/conflicts"
                  onClick={() => setQuickMenuOpen(false)}
                  className="block rounded-lg px-3 py-2 font-medium text-zinc-700 hover:bg-[#F5F6F5]"
                >
                  Review Conflicts
                </Link>
              </div>
            )}
          </div>

          <Link
            href="/roster"
            className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-4 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <Plus className="h-4 w-4 text-[#55D99A]" aria-hidden="true" />
            Open Roster
          </Link>
        </div>
      </div>

      {/* 4 Focused KPI Cards matching screenshot simplicity */}
      <section aria-label="Key workforce metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Total Workforce</span>
            <Users className="h-4 w-4 text-zinc-400" />
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-zinc-900">
            {ma?.activeEmployees ?? data?.employeeCount ?? 0}
          </p>
          <div className="mt-2.5 flex items-center justify-between text-xs">
            <span className="text-zinc-500">Across {data?.podCount ?? 0} pods</span>
            <span className="rounded-full bg-[#55D99A]/20 px-2.5 py-0.5 font-semibold text-[#065F46]">
              {ma?.availableBandwidthCount ?? 0} with capacity
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Employees on Leave</span>
            <CalendarOff className="h-4 w-4 text-zinc-400" />
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-zinc-900">
            {ma?.employeesOnLeaveToday ?? 0}
          </p>
          <div className="mt-2.5 flex items-center justify-between text-xs">
            <span className="text-zinc-500">Approved today</span>
            <Link
              href="/leave"
              className="rounded-full bg-[#B9A0F5]/20 px-2.5 py-0.5 font-semibold text-[#4C1D95] hover:bg-[#B9A0F5]/30"
            >
              {data?.pendingLeaves ?? 0} pending
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Active Brands</span>
            <Store className="h-4 w-4 text-zinc-400" />
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-zinc-900">
            {ma?.activeBrands ?? data?.brandCount ?? 0}
          </p>
          <div className="mt-2.5 flex items-center justify-between text-xs">
            <span className="text-zinc-500">
              {ma?.brandStatusBreakdown.ONGOING ?? 0} ongoing work
            </span>
            <StatusBadge
              status={(data?.todayGapsCount ?? 0) > 0 ? "gap" : "covered"}
              label={
                (data?.todayGapsCount ?? 0) > 0
                  ? `${data?.todayGapsCount} gaps`
                  : "Covered"
              }
            />
          </div>
        </div>

        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Open Tasks</span>
            <CheckSquare className="h-4 w-4 text-zinc-400" />
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-zinc-900">
            {(ma?.taskCounts.ongoing ?? 0) + (ma?.taskCounts.pending ?? 0)}
          </p>
          <div className="mt-2.5 flex items-center justify-between text-xs">
            <span className="text-zinc-500">
              {ma?.taskCounts.completed ?? 0} completed
            </span>
            {(ma?.taskCounts.overdue ?? 0) > 0 ? (
              <Link
                href="/tasks"
                className="rounded-full bg-red-50 px-2.5 py-0.5 font-semibold text-red-700"
              >
                {ma?.taskCounts.overdue} overdue
              </Link>
            ) : (
              <span className="rounded-full bg-[#55D99A]/20 px-2.5 py-0.5 font-semibold text-[#065F46]">
                On track
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Row 2: Workforce Pod Distribution + Pod Task & Brand Progress */}
      <section className="grid gap-5 lg:grid-cols-12">
        {/* Stacked Pod Headcount Card */}
        <div className="lg:col-span-7 rounded-2xl border border-[#E9EBEA] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                Pod Workforce &amp; Capacity
              </h2>
              <p className="text-xs text-zinc-500">
                Live distribution of active specialists, brands, and today&apos;s leaves per pod
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-zinc-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#55D99A]" />
                Active
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#B9A0F5]" />
                Brands
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#111111]" />
                Leave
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
                        className="w-full rounded-lg bg-[#111111] transition-all"
                        style={{ height: `${Math.max(12, leavePct)}%` }}
                        title={`${pod.onLeaveCount} on leave`}
                      />
                    )}
                    <div
                      className="w-full rounded-lg bg-[#B9A0F5] transition-all"
                      style={{ height: `${Math.max(16, brandBar)}%` }}
                      title={`${pod.brandCount} brands`}
                    />
                    <div
                      className="w-full rounded-xl bg-[#55D99A] transition-all flex items-end justify-center pb-2 text-xs font-bold text-[#065F46]"
                      style={{ height: `${Math.max(24, activePct)}%` }}
                      title={`${pod.activeCount} active specialists`}
                    >
                      {pod.activeCount}
                    </div>
                  </div>
                  <p className="mt-3 text-xs font-semibold text-zinc-900">{pod.name}</p>
                  <p className="text-[11px] text-zinc-500">
                    {pod.totalEmployees} staff · {pod.brandCount} brands
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Pod Task Completion & Brand Work Status Card */}
        <div className="lg:col-span-5 rounded-2xl border border-[#E9EBEA] bg-white p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-zinc-900">
                Operations &amp; Brand Progress
              </h2>
              <Link
                href="/brands"
                aria-label="Open Brands"
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E9EBEA] text-zinc-600 hover:bg-[#F5F6F5]"
              >
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-4 space-y-4">
              {(ma?.podBreakdown ?? []).slice(0, 3).map((pod) => (
                <div
                  key={pod.id}
                  className="rounded-xl border border-[#E9EBEA] bg-[#F5F6F5]/60 p-3.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-900">{pod.name}</span>
                    <span className="font-semibold text-zinc-700">
                      {pod.completionRate}% ({pod.completedTasks}/{pod.totalTasks} tasks)
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-zinc-200">
                    <div
                      className="h-full rounded-full bg-[#55D99A] transition-all"
                      style={{ width: `${pod.completionRate}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Concise Brand Status Summary */}
          <div className="mt-5 pt-4 border-t border-[#E9EBEA] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-zinc-500">Brand Lifecycle:</span>
            <div className="flex flex-wrap gap-1.5">
              <span className="rounded-full bg-[#55D99A]/20 px-2.5 py-0.5 font-medium text-[#065F46]">
                {ma?.brandStatusBreakdown.ONGOING ?? 0} Ongoing
              </span>
              <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-medium text-zinc-700">
                {ma?.brandStatusBreakdown.NOT_STARTED ?? 0} Not Started
              </span>
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-800">
                {ma?.brandStatusBreakdown.ON_HOLD ?? 0} Hold
              </span>
              <span className="rounded-full bg-[#B9A0F5]/20 px-2.5 py-0.5 font-medium text-[#4C1D95]">
                {ma?.brandStatusBreakdown.COMPLETED ?? 0} Done
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Row 3: Tabbed Directory / Priority Attention / Activity + Attendance Donut */}
      <section className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-[#E9EBEA] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E9EBEA]">
            <div className="inline-flex rounded-xl bg-[#F5F6F5] p-1">
              <button
                type="button"
                onClick={() => setBottomTab("directory")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  bottomTab === "directory"
                    ? "bg-white text-zinc-900 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                Employee Directory
              </button>
              <button
                type="button"
                onClick={() => setBottomTab("attention")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  bottomTab === "attention"
                    ? "bg-white text-zinc-900 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                Priority Attention ({(ma?.priorityAttention.urgentTasks.length ?? 0) + (ma?.priorityAttention.overdueTasks.length ?? 0) + highRisks.length})
              </button>
              <button
                type="button"
                onClick={() => setBottomTab("activity")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  bottomTab === "activity"
                    ? "bg-white text-zinc-900 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                Recent Activity
              </button>
            </div>
            <Link
              href={
                bottomTab === "directory"
                  ? "/team"
                  : bottomTab === "attention"
                  ? "/conflicts"
                  : "/history"
              }
              className="text-xs font-semibold text-zinc-700 hover:text-zinc-900"
            >
              View All →
            </Link>
          </div>

          {bottomTab === "directory" && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E9EBEA] text-zinc-400 font-medium">
                    <th scope="col" className="pb-2.5 pr-3">
                      Employee
                    </th>
                    <th scope="col" className="pb-2.5 pr-3">
                      Pod
                    </th>
                    <th scope="col" className="pb-2.5 pr-3">
                      Role
                    </th>
                    <th scope="col" className="pb-2.5 pr-3">
                      Bandwidth
                    </th>
                    <th scope="col" className="pb-2.5">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EBEA]">
                  {(ma?.employeePreview ?? []).map((emp) => (
                    <tr key={emp.id} className="hover:bg-[#F5F6F5]/60">
                      <td className="py-3 pr-3">
                        <Link
                          href={`/team?employeeId=${emp.id}`}
                          className="font-semibold text-zinc-900 hover:underline"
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
                      <td className="py-3 pr-3 text-zinc-600">{emp.roleTitle}</td>
                      <td className="py-3 pr-3 text-zinc-700 font-medium">
                        {emp.occupiedPercent}% used
                      </td>
                      <td className="py-3">
                        <AvailabilityPill status={emp.availabilityStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {bottomTab === "attention" && (
            <div className="mt-4 space-y-2.5">
              {(ma?.priorityAttention.urgentTasks ?? []).map((t) => (
                <Link
                  key={t.id}
                  href={`/tasks?taskId=${t.id}`}
                  className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50/40 px-3.5 py-2.5 text-xs hover:bg-red-50"
                >
                  <div>
                    <p className="font-semibold text-zinc-900">{t.title}</p>
                    <p className="text-zinc-600">
                      Urgent · {t.brandName} ·{" "}
                      {t.assignees.join(", ") || "Unassigned"}
                    </p>
                  </div>
                  <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700">
                    URGENT
                  </span>
                </Link>
              ))}
              {(ma?.priorityAttention.overdueTasks ?? []).map((t) => (
                <Link
                  key={`od-${t.id}`}
                  href={`/tasks?taskId=${t.id}`}
                  className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/40 px-3.5 py-2.5 text-xs hover:bg-amber-50"
                >
                  <div>
                    <p className="font-semibold text-zinc-900">{t.title}</p>
                    <p className="text-zinc-600">
                      Overdue (Due {t.deadline}) · {t.brandName}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                    <Clock className="h-3.5 w-3.5" /> Overdue
                  </span>
                </Link>
              ))}
              {highRisks.slice(0, 3).map((r) => (
                <Link
                  key={r.brandId}
                  href="/brands"
                  className="flex items-center justify-between rounded-xl border border-[#E9EBEA] px-3.5 py-2.5 text-xs hover:bg-[#F5F6F5]"
                >
                  <div>
                    <p className="font-semibold text-zinc-900">{r.brandName}</p>
                    <p className="text-zinc-600">{r.reasons[0]}</p>
                  </div>
                  <StatusBadge status="at_risk" label="No Backup" />
                </Link>
              ))}
              {(ma?.priorityAttention.urgentTasks.length ?? 0) === 0 &&
                (ma?.priorityAttention.overdueTasks.length ?? 0) === 0 &&
                highRisks.length === 0 && (
                  <p className="py-6 text-center text-xs text-zinc-500">
                    No urgent tasks, overdue items, or high staffing risks right now.
                  </p>
                )}
            </div>
          )}

          {bottomTab === "activity" && (
            <div className="mt-4 space-y-2.5">
              {(ma?.recentActivity ?? []).map((act) => (
                <div
                  key={act.id}
                  className="flex items-start justify-between gap-3 rounded-xl bg-[#F5F6F5] px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-medium text-zinc-900">{act.summary}</p>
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

        {/* Attendance Donut Summary Card */}
        <div className="lg:col-span-5 rounded-2xl border border-[#E9EBEA] bg-white p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                Attendance Summary
              </h2>
              <p className="text-xs text-zinc-500">
                Verified check-ins on {att?.date} (distinct from roster W)
              </p>
            </div>
            <Link
              href="/attendance"
              aria-label="Open Attendance"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E9EBEA] text-zinc-600 hover:bg-[#F5F6F5]"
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
              aria-label="Today's attendance breakdown chart"
            >
              <circle
                cx="70"
                cy="70"
                r="52"
                fill="none"
                stroke="#F5F6F5"
                strokeWidth="18"
              />
              {/* Present (Mint) */}
              <circle
                cx="70"
                cy="70"
                r="52"
                fill="none"
                stroke="#55D99A"
                strokeWidth="18"
                strokeDasharray={`${segPresent} ${C}`}
                strokeDashoffset="0"
                transform="rotate(-90 70 70)"
              />
              {/* Unmarked / Late / Half-day (Lavender) */}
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
              {/* Approved Leave (Black) */}
              <circle
                cx="70"
                cy="70"
                r="52"
                fill="none"
                stroke="#111111"
                strokeWidth="18"
                strokeDasharray={`${segLeave} ${C}`}
                strokeDashoffset={-(segPresent + segUnmarked)}
                transform="rotate(-90 70 70)"
              />
              {/* Absent (Coral Red) */}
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
              <text
                x="70"
                y="67"
                textAnchor="middle"
                className="fill-zinc-900 text-xl font-bold"
              >
                {att?.present ?? 0}
              </text>
              <text
                x="70"
                y="84"
                textAnchor="middle"
                className="fill-zinc-500 text-[10px]"
              >
                Present
              </text>
            </svg>

            <div className="space-y-2.5 text-xs min-w-[150px]">
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 text-zinc-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#55D99A]" />
                  Present
                </span>
                <span className="font-semibold text-zinc-900">{att?.present ?? 0}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 text-zinc-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#B9A0F5]" />
                  Unmarked / Late
                </span>
                <span className="font-semibold text-zinc-900">
                  {(att?.unmarked ?? 0) + (att?.late ?? 0) + (att?.halfDay ?? 0)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 text-zinc-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#111111]" />
                  Approved Leave
                </span>
                <span className="font-semibold text-zinc-900">
                  {att?.onApprovedLeave ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 text-zinc-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                  Absent
                </span>
                <span className="font-semibold text-zinc-900">{att?.absent ?? 0}</span>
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
