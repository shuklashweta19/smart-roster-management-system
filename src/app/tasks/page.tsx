"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckSquare,
  Plus,
  Search,
  X,
  Clock,
  AlertTriangle,
  Play,
  CheckCircle2,
  PauseCircle,
  AlertCircle,
  Layers,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type { TaskPriority, TaskStatus } from "@prisma/client";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { PillTabs } from "@/components/PillTabs";
import { TaskDurationChart } from "@/components/TaskDurationChart";
import {
  formatMinutesAsHours,
  getTaskOverdueDays,
  isTaskOverdue,
  PRIORITY_HUMAN_LABELS,
} from "@/lib/workforce";

interface TaskRecord {
  id: string;
  title: string;
  description: string | null;
  brandId: string | null;
  processId: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  startDate: string | null;
  deadline: string | null;
  estimatedMinutes: number;
  actualMinutes: number;
  remainingMinutes: number | null;
  createdByName: string;
  lastUpdatedByName: string | null;
  brand: { id: string; name: string } | null;
  process: { id: string; code: string; name: string } | null;
  assignments: Array<{
    id: string;
    employeeId: string;
    employee: {
      id: string;
      name: string;
      employeeCode: string | null;
      pod: { name: string } | null;
    };
  }>;
  progressUpdates: Array<{
    id: string;
    authorName: string;
    newStatus: TaskStatus;
    note: string | null;
    blockerNote: string | null;
    createdAt: string;
  }>;
  timeEntries: Array<{
    id: string;
    minutesSpent: number;
    note: string | null;
    loggedAt: string;
    employee: { name: string };
  }>;
}

interface BrandOption {
  id: string;
  name: string;
}

interface ProcessOption {
  id: string;
  code: string;
  name: string;
}

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  URGENT:
    "bg-[var(--priority-urgent-bg)] text-[var(--priority-urgent-text)] border-[var(--priority-urgent-border)]",
  HIGH:
    "bg-[var(--priority-high-bg)] text-[var(--priority-high-text)] border-[var(--priority-high-border)]",
  MEDIUM:
    "bg-[var(--priority-normal-bg)] text-[var(--priority-normal-text)] border-[var(--priority-normal-border)]",
  LOW:
    "bg-[var(--priority-low-bg)] text-[var(--priority-low-text)] border-[var(--priority-low-border)]",
};

const STATUS_BADGE: Record<TaskStatus, { cls: string; label: string }> = {
  NOT_STARTED: {
    cls: "bg-[var(--status-gap-bg)] text-[var(--status-gap-text)] border-[var(--status-gap-border)]",
    label: "Not started",
  },
  IN_PROGRESS: {
    cls: "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)] border-[var(--status-covered-border)]",
    label: "In progress",
  },
  BLOCKED: {
    cls: "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)] border-[var(--status-risk-border)]",
    label: "Blocked",
  },
  UNDER_REVIEW: {
    cls: "bg-[var(--accent-soft)] text-[var(--text-primary)] border-[var(--border-subtle)]",
    label: "Needs review",
  },
  COMPLETED: {
    cls: "bg-[var(--bg-dark)] text-[var(--text-on-dark)] border-[var(--bg-dark)]",
    label: "Done",
  },
};

const PRIORITY_ORDER: Record<TaskPriority, number> = {
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

export default function TasksPage() {
  const { viewMode, selectedEmployeeId, employees } = useViewMode();
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [processes, setProcesses] = useState<ProcessOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const [search, setSearch] = useState("");
  const [quickTab, setQuickTab] = useState<
    "ALL" | "OVERDUE" | "URGENT" | "IN_PROGRESS" | "DONE"
  >("ALL");
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [urgentSeenThisSession, setUrgentSeenThisSession] = useState(false);

  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newBrandId, setNewBrandId] = useState("");
  const [newProcessId, setNewProcessId] = useState("");
  const [newAssigneeId, setNewAssigneeId] = useState("");
  const [newPriority, setNewPriority] = useState<TaskPriority>("MEDIUM");
  const [newStartDate, setNewStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [newDeadline, setNewDeadline] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().slice(0, 10);
  });
  const [newEstimateHours, setNewEstimateHours] = useState("4");
  const [creating, setCreating] = useState(false);

  const [updStatus, setUpdStatus] = useState<TaskStatus>("IN_PROGRESS");
  const [updNote, setUpdNote] = useState("");
  const [updBlocker, setUpdBlocker] = useState("");
  const [updRemainingHours, setUpdRemainingHours] = useState("");
  const [updLogHours, setUpdLogHours] = useState("");
  const [updating, setUpdating] = useState(false);

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const taskParams = new URLSearchParams();
      if (viewMode === "EMPLOYEE" && selectedEmployeeId) {
        taskParams.set("employeeId", selectedEmployeeId);
      }
      const [tRes, bRes, pRes] = await Promise.all([
        fetch(`/api/tasks?${taskParams.toString()}`),
        fetch("/api/brands"),
        fetch("/api/processes"),
      ]);
      if (tRes.ok) {
        setTasks(await tRes.json());
      }
      if (bRes.ok) {
        const bData = await bRes.json();
        setBrands(bData.map((b: BrandOption) => ({ id: b.id, name: b.name })));
      }
      if (pRes.ok) {
        setProcesses(await pRes.json());
      }
    } finally {
      setLoading(false);
    }
  }, [viewMode, selectedEmployeeId]);

  useEffect(() => {
    let active = true;
    (async () => {
      await Promise.resolve();
      if (active) await loadAll();
    })();
    return () => {
      active = false;
    };
  }, [loadAll]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (typeof window !== "undefined") {
        if (selectedEmployeeId) {
          setUrgentSeenThisSession(
            sessionStorage.getItem(`urgent_popup_seen_${selectedEmployeeId}`) === "1"
          );
        }
        const sp = new URLSearchParams(window.location.search);
        const tid = sp.get("taskId");
        if (tid && tasks.length > 0) {
          const found = tasks.find((tk) => tk.id === tid);
          if (found) {
            setExpandedTaskId(found.id);
            setUpdStatus(found.status);
            setUpdRemainingHours(
              found.remainingMinutes !== null
                ? String(Number((found.remainingMinutes / 60).toFixed(1)))
                : ""
            );
          }
        }
        if (sp.get("action") === "new" && viewMode === "MANAGER") {
          setCreateOpen(true);
        }
      }
    }, 0);
    return () => clearTimeout(t);
  }, [tasks, viewMode, selectedEmployeeId]);

  const dismissUrgentOnce = () => {
    if (typeof window !== "undefined" && selectedEmployeeId) {
      sessionStorage.setItem(`urgent_popup_seen_${selectedEmployeeId}`, "1");
    }
    setUrgentSeenThisSession(true);
  };

  const toggleExpandTask = (task: TaskRecord) => {
    if (expandedTaskId === task.id) {
      setExpandedTaskId(null);
      return;
    }
    setExpandedTaskId(task.id);
    setUpdStatus(task.status === "NOT_STARTED" ? "IN_PROGRESS" : task.status);
    setUpdNote("");
    setUpdBlocker("");
    setUpdLogHours("");
    setUpdRemainingHours(
      task.remainingMinutes !== null
        ? String(Number((task.remainingMinutes / 60).toFixed(1)))
        : ""
    );
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    setMessage(null);
    try {
      const estimatedMinutes = Math.max(15, Math.round(Number(newEstimateHours || 1) * 60));
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim(),
          description: newDesc.trim() || null,
          brandId: newBrandId || null,
          processId: newProcessId || null,
          assigneeIds: newAssigneeId ? [newAssigneeId] : [],
          priority: newPriority,
          startDate: newStartDate || null,
          deadline: newDeadline || null,
          estimatedMinutes,
          actorRole: "Manager",
          actorName: "Operations Manager",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: json.error ?? "Could not create task." });
      } else {
        setMessage({ type: "ok", text: `Task "${json.title}" assigned.` });
        setCreateOpen(false);
        setNewTitle("");
        setNewDesc("");
        setNewAssigneeId("");
        await loadAll();
      }
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateTask = async (taskId: string, overrideStatus?: TaskStatus) => {
    setUpdating(true);
    setMessage(null);
    dismissUrgentOnce();
    try {
      const logMins = updLogHours.trim() ? Math.round(Number(updLogHours) * 60) : 0;
      const remMins =
        updRemainingHours.trim() !== ""
          ? Math.max(0, Math.round(Number(updRemainingHours) * 60))
          : undefined;

      const res = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: viewMode === "MANAGER" ? "Manager" : "Employee",
          actorEmployeeId: viewMode === "EMPLOYEE" ? selectedEmployeeId : undefined,
          actorName:
            viewMode === "MANAGER"
              ? "Operations Manager"
              : selectedEmployee?.name ?? "Employee",
          status: overrideStatus ?? updStatus,
          note: updNote.trim() || undefined,
          blockerNote: updBlocker.trim() || undefined,
          remainingMinutes: remMins,
          logMinutes: logMins > 0 ? logMins : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: json.error ?? "Could not save update." });
      } else {
        setMessage({ type: "ok", text: "Task updated." });
        setUpdNote("");
        setUpdBlocker("");
        setUpdLogHours("");
        await loadAll();
      }
    } finally {
      setUpdating(false);
    }
  };

  const overdueTasksCount = useMemo(
    () => tasks.filter((t) => isTaskOverdue(t, todayIso)).length,
    [tasks, todayIso]
  );

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tasks.filter((t) => {
      if (quickTab === "OVERDUE" && !isTaskOverdue(t, todayIso)) return false;
      if (quickTab === "URGENT" && t.priority !== "URGENT") return false;
      if (quickTab === "IN_PROGRESS" && t.status !== "IN_PROGRESS") return false;
      if (quickTab === "DONE" && t.status !== "COMPLETED") return false;
      if (q) {
        const hay = [
          t.title,
          t.brand?.name ?? "",
          ...t.assignments.map((a) => a.employee.name),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      const aOver = isTaskOverdue(a, todayIso) ? 0 : 1;
      const bOver = isTaskOverdue(b, todayIso) ? 0 : 1;
      if (aOver !== bOver) return aOver - bOver;
      const diff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      if (diff !== 0) return diff;
      return (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999");
    });
  }, [tasks, search, quickTab, todayIso]);

  const unstartedUrgent =
    viewMode === "EMPLOYEE" && !urgentSeenThisSession
      ? tasks.find((t) => t.priority === "URGENT" && t.status === "NOT_STARTED")
      : undefined;

  return (
    <div className="space-y-6">
      <PageHeaderConfig
        title={viewMode === "MANAGER" ? "Tasks" : "Assigned to you"}
        subtitle={
          viewMode === "MANAGER"
            ? "One simple task list — expand any row to view planned vs. extra hours."
            : "Update progress, report blockers and log actual hours on your tasks."
        }
        helpAnchor="tasks"
        actions={
          viewMode === "MANAGER" ? (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[13px] font-bold text-[var(--accent-primary-text)] hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              Assign task
            </button>
          ) : undefined
        }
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
                <span className="rounded-full bg-[var(--priority-urgent-bg)] border border-[var(--priority-urgent-border)] px-3 py-0.5 text-[12px] font-semibold text-[var(--priority-urgent-text)]">
                  Urgent task
                </span>
                <h2 className="mt-2 text-[20px] font-semibold text-[var(--text-primary)]">
                  {unstartedUrgent.title}
                </h2>
                <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                  {unstartedUrgent.brand?.name ?? "Operations"}
                  {unstartedUrgent.deadline ? ` · Due ${unstartedUrgent.deadline.slice(0, 10)}` : ""}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={dismissUrgentOnce}
                className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-[13px] font-semibold text-[var(--text-primary)]"
              >
                Later
              </button>
              <button
                type="button"
                disabled={updating}
                onClick={() => void handleUpdateTask(unstartedUrgent.id, "IN_PROGRESS")}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-5 py-2 text-[13px] font-bold text-[var(--accent-primary-text)]"
              >
                <Play className="h-4 w-4" />
                Start now
              </button>
            </div>
          </div>
        </div>
      )}

      {message && (
        <div
          className={`rounded-2xl border px-4 py-3 text-[15px] font-medium ${
            message.type === "ok"
              ? "border-[var(--status-covered-border)] bg-[var(--status-covered-bg)] text-[var(--status-covered-text)]"
              : "border-[var(--status-gap-border)] bg-[var(--status-gap-bg)] text-[var(--status-gap-text)]"
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Part 6: Large Obvious Pill Tabs directly under page title */}
      <PillTabs
        ariaLabel="Filter tasks"
        value={quickTab}
        onChange={(next) => setQuickTab(next as typeof quickTab)}
        items={[
          {
            id: "ALL",
            label: "All",
            count: tasks.length,
            icon: Layers,
            description: "All assigned tasks sorted by priority and due date.",
          },
          {
            id: "OVERDUE",
            label: "Overdue",
            count: overdueTasksCount,
            icon: AlertTriangle,
            description: "Tasks past their due date that still need an update.",
          },
          {
            id: "URGENT",
            label: "Urgent",
            count: tasks.filter((t) => t.priority === "URGENT").length,
            icon: AlertCircle,
            description: "Urgent work needing immediate attention.",
          },
          {
            id: "IN_PROGRESS",
            label: "In progress",
            count: tasks.filter((t) => t.status === "IN_PROGRESS").length,
            icon: Play,
            description: "Tasks currently being worked on.",
          },
          {
            id: "DONE",
            label: "Done",
            count: tasks.filter((t) => t.status === "COMPLETED").length,
            icon: CheckCircle2,
            description: "Completed tasks with logged time.",
          },
        ]}
      />

      {/* Simple Search */}
      <div className="surface-card p-3">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search task, brand or owner..."
            aria-label="Search tasks"
            className="w-full rounded-full border border-[var(--border-subtle)] bg-[var(--accent-soft)]/50 py-2 pl-10 pr-9 text-[15px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:bg-[var(--bg-card-solid)] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear task search"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[var(--text-muted)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* One Simple List (Priority, Owner, Due date, Status + Start / Update button) */}
      {loading ? (
        <div className="surface-card p-8 text-center text-[15px] text-[var(--text-muted)]">
          Loading tasks...
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="surface-card p-12 text-center space-y-2">
          <CheckSquare className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
          <p className="text-[16px] font-semibold text-[var(--text-primary)]">
            No tasks match this filter
          </p>
          <p className="text-[13px] text-[var(--text-muted)]">
            Switch tabs above or clear your search.
          </p>
        </div>
      ) : (
        <div className="surface-card divide-y divide-[var(--border-subtle)] overflow-hidden">
          {filteredTasks.map((task) => {
            const isExpanded = expandedTaskId === task.id;
            const overdue = isTaskOverdue(task, todayIso);
            const overdueDays = overdue
              ? getTaskOverdueDays(task.deadline, todayIso)
              : 0;
            const ownerText =
              task.assignments.map((a) => a.employee.name).join(", ") || "Unassigned";

            return (
              <div
                key={task.id}
                className={
                  overdue
                    ? "bg-[var(--status-gap-bg)]/20 border-l-4 border-l-[var(--status-gap)]"
                    : "bg-[var(--bg-card-solid)]"
                }
              >
                {/* Summary Row */}
                <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:px-6">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${
                          PRIORITY_BADGE[task.priority]
                        }`}
                      >
                        {PRIORITY_HUMAN_LABELS[task.priority]}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${
                          STATUS_BADGE[task.status].cls
                        }`}
                      >
                        {STATUS_BADGE[task.status].label}
                      </span>
                      {overdue && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-gap-border)] bg-[var(--status-gap-bg)] px-2.5 py-0.5 text-[12px] font-bold text-[var(--status-gap-text)]">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Overdue{overdueDays > 0 ? ` · ${overdueDays}d late` : ""}
                        </span>
                      )}
                    </div>

                    <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                      {task.title}
                    </p>
                    <p className="text-[13px] text-[var(--text-muted)]">
                      Owner: <strong className="text-[var(--text-primary)]">{ownerText}</strong>
                      {task.brand ? ` · ${task.brand.name}` : ""}
                      {" · "}
                      {task.deadline ? (
                        <span
                          className={
                            overdue ? "font-semibold text-[var(--status-gap-text)]" : ""
                          }
                        >
                          {overdue
                            ? `Overdue · Due ${task.deadline.slice(0, 10)}`
                            : `Due ${task.deadline.slice(0, 10)}`}
                        </span>
                      ) : (
                        "No due date"
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpandTask(task)}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-bold transition-colors ${
                      isExpanded
                        ? "bg-[var(--bg-dark)] text-[var(--text-on-dark)]"
                        : overdue
                          ? "bg-[var(--status-gap)] text-white hover:opacity-90"
                          : "bg-[var(--accent-primary)] text-[var(--accent-primary-text)] hover:opacity-90"
                    }`}
                  >
                    <span>{overdue ? "Update progress" : "Start / Update"}</span>
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {/* Expanded Panel: Duration Bar (Green/Orange/Red) + Update Form */}
                {isExpanded && (
                  <div className="border-t border-[var(--border-subtle)] bg-[var(--accent-soft)]/45 p-5 sm:px-6 space-y-4">
                    {task.description && (
                      <p className="text-[15px] text-[var(--text-primary)]">
                        {task.description}
                      </p>
                    )}

                    {/* Task Duration Bar shown ONLY when expanded */}
                    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-4">
                      <p className="text-[13px] font-semibold text-[var(--text-primary)] mb-2">
                        Planned vs. actual hours
                      </p>
                      <TaskDurationChart
                        status={task.status}
                        estimatedMinutes={task.estimatedMinutes}
                        actualMinutes={task.actualMinutes}
                        remainingMinutes={task.remainingMinutes}
                        startDate={task.startDate}
                        deadline={task.deadline}
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {task.status === "NOT_STARTED" && (
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => void handleUpdateTask(task.id, "IN_PROGRESS")}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[13px] font-bold text-[var(--accent-primary-text)]"
                        >
                          <Play className="h-4 w-4" />
                          I&apos;m working on this
                        </button>
                      )}
                      {task.status !== "BLOCKED" && task.status !== "COMPLETED" && (
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => void handleUpdateTask(task.id, "BLOCKED")}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-risk-border)] bg-[var(--status-risk-bg)] px-4 py-2 text-[13px] font-semibold text-[var(--status-risk-text)]"
                        >
                          <PauseCircle className="h-4 w-4" />
                          Flag a blocker
                        </button>
                      )}
                      {task.status !== "COMPLETED" && (
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => void handleUpdateTask(task.id, "COMPLETED")}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-dark)] px-4 py-2 text-[13px] font-semibold text-[var(--text-on-dark)]"
                        >
                          <CheckCircle2 className="h-4 w-4 text-[var(--status-covered)]" />
                          Mark done
                        </button>
                      )}
                    </div>

                    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] p-4 grid gap-3 sm:grid-cols-4 items-end">
                      <div>
                        <label className="block text-[12px] font-semibold text-[var(--text-muted)] mb-1">
                          Status
                        </label>
                        <select
                          value={updStatus}
                          onChange={(e) => setUpdStatus(e.target.value as TaskStatus)}
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2 text-[13px]"
                        >
                          <option value="NOT_STARTED">Not started</option>
                          <option value="IN_PROGRESS">In progress</option>
                          <option value="BLOCKED">Blocked</option>
                          <option value="UNDER_REVIEW">Needs review</option>
                          <option value="COMPLETED">Done</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[12px] font-semibold text-[var(--text-muted)] mb-1">
                          Hours left
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={updRemainingHours}
                          onChange={(e) => setUpdRemainingHours(e.target.value)}
                          placeholder="e.g. 2"
                          className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[13px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-semibold text-[var(--text-muted)] mb-1">
                          Log time (hrs)
                        </label>
                        <input
                          type="number"
                          min="0.25"
                          step="0.25"
                          value={updLogHours}
                          onChange={(e) => setUpdLogHours(e.target.value)}
                          placeholder="e.g. 1.5"
                          className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[13px]"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => void handleUpdateTask(task.id)}
                        className="rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[13px] font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
                      >
                        {updating ? "Saving..." : "Save update"}
                      </button>

                      <div className="sm:col-span-2">
                        <label className="block text-[12px] font-semibold text-[var(--text-muted)] mb-1">
                          Progress note
                        </label>
                        <input
                          value={updNote}
                          onChange={(e) => setUpdNote(e.target.value)}
                          placeholder="Quick update..."
                          className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[13px]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[12px] font-semibold text-[var(--status-risk-text)] mb-1">
                          Blocker note (optional)
                        </label>
                        <input
                          value={updBlocker}
                          onChange={(e) => setUpdBlocker(e.target.value)}
                          placeholder="What is blocking this task?"
                          className="w-full rounded-xl border border-[var(--status-risk-border)] px-3 py-2 text-[13px]"
                        />
                      </div>
                    </div>

                    {(task.progressUpdates.length > 0 || task.timeEntries.length > 0) && (
                      <div className="grid gap-2 sm:grid-cols-2 text-[13px]">
                        {task.progressUpdates.slice(0, 3).map((u) => (
                          <div
                            key={u.id}
                            className="rounded-xl bg-[var(--bg-card-solid)] border border-[var(--border-subtle)] px-3.5 py-2.5"
                          >
                            <p className="font-semibold text-[var(--text-primary)]">
                              {u.authorName} · {STATUS_BADGE[u.newStatus].label}
                            </p>
                            {u.note && <p className="text-[var(--text-muted)]">{u.note}</p>}
                            {u.blockerNote && (
                              <p className="text-[var(--status-risk-text)] font-medium inline-flex items-center gap-1">
                                <AlertTriangle className="h-3.5 w-3.5" /> {u.blockerNote}
                              </p>
                            )}
                          </div>
                        ))}
                        {task.timeEntries.slice(0, 3).map((te) => (
                          <div
                            key={te.id}
                            className="rounded-xl bg-[var(--bg-card-solid)] border border-[var(--border-subtle)] px-3.5 py-2.5 flex items-center justify-between"
                          >
                            <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
                              <Clock className="h-4 w-4 text-[var(--text-muted)]" />
                              <strong>{te.employee.name}</strong> logged{" "}
                              {formatMinutesAsHours(te.minutesSpent)}
                            </span>
                            <span className="text-[12px] text-[var(--text-muted)]">
                              {new Date(te.loggedAt).toLocaleDateString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create Task Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Assign task"
        >
          <div className="w-full max-w-lg rounded-[20px] bg-[var(--bg-card-solid)] border border-[var(--border-subtle)] p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <h2 className="text-[20px] font-semibold text-[var(--text-primary)]">
                Assign a task
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="rounded-full p-1.5 text-[var(--text-muted)] hover:bg-[var(--accent-soft)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="mt-4 space-y-4">
              <div>
                <label className="block text-[13px] font-semibold text-[var(--text-primary)] mb-1">
                  Title <span className="text-[var(--status-gap)]">*</span>
                </label>
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Monthly Brand Performance Report"
                  className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[15px]"
                />
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-[var(--text-primary)] mb-1">
                  Details
                </label>
                <textarea
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Helpful context..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[15px]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--text-primary)] mb-1">
                    Brand
                  </label>
                  <select
                    value={newBrandId}
                    onChange={(e) => setNewBrandId(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[15px] bg-[var(--bg-card-solid)]"
                  >
                    <option value="">General team work</option>
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--text-primary)] mb-1">
                    Process
                  </label>
                  <select
                    value={newProcessId}
                    onChange={(e) => setNewProcessId(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[15px] bg-[var(--bg-card-solid)]"
                  >
                    <option value="">Any process</option>
                    {processes.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} — {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--text-primary)] mb-1">
                    Owner
                  </label>
                  <select
                    value={newAssigneeId}
                    onChange={(e) => setNewAssigneeId(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[15px] bg-[var(--bg-card-solid)]"
                  >
                    <option value="">Unassigned</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--text-primary)] mb-1">
                    Priority
                  </label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[15px] bg-[var(--bg-card-solid)]"
                  >
                    <option value="URGENT">Urgent (Shows pop-up alert)</option>
                    <option value="HIGH">High</option>
                    <option value="MEDIUM">Normal</option>
                    <option value="LOW">Low</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--text-primary)] mb-1">
                    Start date
                  </label>
                  <input
                    type="date"
                    value={newStartDate}
                    onChange={(e) => setNewStartDate(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--text-primary)] mb-1">
                    Due date
                  </label>
                  <input
                    type="date"
                    value={newDeadline}
                    onChange={(e) => setNewDeadline(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--text-primary)] mb-1">
                    Planned hrs
                  </label>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={newEstimateHours}
                    onChange={(e) => setNewEstimateHours(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[13px]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-[13px] font-semibold text-[var(--text-primary)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-full bg-[var(--accent-primary)] px-5 py-2 text-[13px] font-bold text-[var(--accent-primary-text)]"
                >
                  {creating ? "Assigning..." : "Create task"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
