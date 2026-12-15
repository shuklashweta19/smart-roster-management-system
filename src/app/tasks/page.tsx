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
} from "lucide-react";
import type { TaskPriority, TaskStatus } from "@prisma/client";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { TaskDurationChart } from "@/components/TaskDurationChart";
import {
  formatMinutesAsHours,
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
  startedAt: string | null;
  completedAt: string | null;
  createdByRole: string;
  createdByName: string;
  lastUpdatedByName: string | null;
  lastUpdatedAt: string | null;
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
    authorRole: string;
    authorName: string;
    previousStatus: TaskStatus | null;
    newStatus: TaskStatus;
    note: string | null;
    blockerNote: string | null;
    remainingMinutes: number | null;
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
    cls: "bg-[var(--status-gap-bg)] text-[var(--status-gap-text)] border-[var(--status-gap)]/30",
    label: "To do",
  },
  IN_PROGRESS: {
    cls: "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)] border-[var(--status-covered)]/30",
    label: "In progress",
  },
  BLOCKED: {
    cls: "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)] border-[var(--status-risk)]/30",
    label: "Blocked",
  },
  UNDER_REVIEW: {
    cls: "bg-[var(--accent-soft)] text-[var(--text-main)] border-[var(--border-subtle)]",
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
  const [quickTab, setQuickTab] = useState<"ALL" | "URGENT" | "IN_PROGRESS" | "DONE">("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");
  const [empFilter, setEmpFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<"priority" | "deadline">("priority");
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<TaskRecord | null>(null);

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
  const [updLogNote, setUpdLogNote] = useState("");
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
        const tData: TaskRecord[] = await tRes.json();
        setTasks(tData);
        setSelectedTask((prev) =>
          prev ? tData.find((x) => x.id === prev.id) ?? null : null
        );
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
        const sp = new URLSearchParams(window.location.search);
        const tid = sp.get("taskId");
        if (tid && tasks.length > 0) {
          const found = tasks.find((tk) => tk.id === tid);
          if (found) {
            setSelectedTask(found);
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
  }, [tasks, viewMode]);

  const selectTaskForDetail = (task: TaskRecord) => {
    setSelectedTask(task);
    setUpdStatus(task.status);
    setUpdNote("");
    setUpdBlocker("");
    setUpdRemainingHours(
      task.remainingMinutes !== null
        ? String(Number((task.remainingMinutes / 60).toFixed(1)))
        : ""
    );
    setUpdLogHours("");
    setUpdLogNote("");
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
        setMessage({
          type: "ok",
          text: `Task "${json.title}" assigned${
            newPriority === "URGENT" ? " with an urgent alert." : "."
          }`,
        });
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

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tasks.filter((t) => {
      if (quickTab === "URGENT" && t.priority !== "URGENT") return false;
      if (quickTab === "IN_PROGRESS" && t.status !== "IN_PROGRESS") return false;
      if (quickTab === "DONE" && t.status !== "COMPLETED") return false;
      if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
      if (priorityFilter !== "ALL" && t.priority !== priorityFilter) return false;
      if (
        empFilter !== "ALL" &&
        !t.assignments.some((a) => a.employeeId === empFilter)
      ) {
        return false;
      }
      if (q) {
        const hay = [
          t.title,
          t.description ?? "",
          t.brand?.name ?? "",
          t.process?.code ?? "",
          ...t.assignments.map((a) => a.employee.name),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === "priority") {
        const diff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
        if (diff !== 0) return diff;
      }
      return (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999");
    });
  }, [tasks, search, quickTab, statusFilter, priorityFilter, empFilter, sortBy]);

  const activeTask = useMemo(() => {
    if (selectedTask && filteredTasks.some((t) => t.id === selectedTask.id)) {
      return selectedTask;
    }
    return filteredTasks[0] ?? null;
  }, [selectedTask, filteredTasks]);

  const handleUpdateTask = async (
    overrideStatus?: TaskStatus,
    quickLogMinutes?: number
  ) => {
    const targetTask = activeTask;
    if (!targetTask) return;
    setUpdating(true);
    setMessage(null);
    try {
      const logMins =
        quickLogMinutes ??
        (updLogHours.trim() ? Math.round(Number(updLogHours) * 60) : 0);
      const remMins =
        updRemainingHours.trim() !== ""
          ? Math.max(0, Math.round(Number(updRemainingHours) * 60))
          : undefined;

      const res = await fetch(`/api/tasks/${targetTask.id}`, {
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
          timeNote: updLogNote.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: json.error ?? "Could not save update." });
      } else {
        setMessage({ type: "ok", text: `Updated "${targetTask.title}".` });
        setUpdNote("");
        setUpdBlocker("");
        setUpdLogHours("");
        setUpdLogNote("");
        await loadAll();
      }
    } finally {
      setUpdating(false);
    }
  };

  const countsByStatus = useMemo(
    () => ({
      NOT_STARTED: tasks.filter((t) => t.status === "NOT_STARTED").length,
      IN_PROGRESS: tasks.filter((t) => t.status === "IN_PROGRESS").length,
      BLOCKED: tasks.filter((t) => t.status === "BLOCKED").length,
      UNDER_REVIEW: tasks.filter((t) => t.status === "UNDER_REVIEW").length,
      COMPLETED: tasks.filter((t) => t.status === "COMPLETED").length,
    }),
    [tasks]
  );

  return (
    <div className="space-y-6">
      <PageHeaderConfig
        title={viewMode === "MANAGER" ? "Tasks" : "Assigned to you"}
        subtitle={
          viewMode === "MANAGER"
            ? "Assign brand tasks, review updates and compare planned vs. actual hours."
            : "Mark work in progress, share blockers and log actual hours."
        }
        helpAnchor="tasks"
        actions={
          viewMode === "MANAGER" ? (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              Assign task
            </button>
          ) : undefined
        }
      />

      {message && (
        <div
          className={`rounded-2xl border px-4 py-3 text-sm font-medium ${
            message.type === "ok"
              ? "border-emerald-200 bg-[var(--status-covered-bg)] text-[var(--status-covered-text)]"
              : "border-red-200 bg-[var(--status-gap-bg)] text-[var(--status-gap-text)]"
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Pill Tabs Above Split List */}
      <div className="surface-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2" role="tablist">
          {[
            { id: "ALL" as const, label: `All (${tasks.length})` },
            {
              id: "URGENT" as const,
              label: `Urgent (${tasks.filter((t) => t.priority === "URGENT").length})`,
            },
            {
              id: "IN_PROGRESS" as const,
              label: `In progress (${countsByStatus.IN_PROGRESS})`,
            },
            {
              id: "DONE" as const,
              label: `Done (${countsByStatus.COMPLETED})`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={quickTab === tab.id}
              onClick={() => {
                setQuickTab(tab.id);
                setStatusFilter("ALL");
              }}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                quickTab === tab.id
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                  : "bg-[var(--accent-soft)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks..."
              aria-label="Search tasks"
              className="w-full rounded-full border border-[var(--border-subtle)] bg-[var(--accent-soft)]/50 py-1.5 pl-9 pr-8 text-xs text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:bg-[var(--bg-card-solid)] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear task search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[var(--text-muted)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-1.5 text-xs font-semibold text-[var(--text-main)]"
          >
            <option value="ALL">All priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Normal</option>
            <option value="LOW">Low</option>
          </select>

          <select
            aria-label="Sort tasks"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "priority" | "deadline")}
            className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-1.5 text-xs font-semibold text-[var(--text-main)]"
          >
            <option value="priority">Sort: Priority</option>
            <option value="deadline">Sort: Deadline</option>
          </select>

          {viewMode === "MANAGER" && (
            <button
              type="button"
              onClick={() => setShowMoreFilters((m) => !m)}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)]"
            >
              {showMoreFilters ? "Hide filters" : "More"}
            </button>
          )}
        </div>

        {showMoreFilters && viewMode === "MANAGER" && (
          <div className="w-full flex flex-wrap items-center gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-1.5 text-xs font-semibold text-[var(--text-main)]"
            >
              <option value="ALL">All statuses</option>
              <option value="NOT_STARTED">To do ({countsByStatus.NOT_STARTED})</option>
              <option value="IN_PROGRESS">In progress ({countsByStatus.IN_PROGRESS})</option>
              <option value="BLOCKED">Blocked ({countsByStatus.BLOCKED})</option>
              <option value="UNDER_REVIEW">Needs review ({countsByStatus.UNDER_REVIEW})</option>
              <option value="COMPLETED">Done ({countsByStatus.COMPLETED})</option>
            </select>
            <select
              aria-label="Filter by employee"
              value={empFilter}
              onChange={(e) => setEmpFilter(e.target.value)}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-1.5 text-xs font-semibold text-[var(--text-main)]"
            >
              <option value="ALL">All assignees</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Split Layout (Layout 4): Left Dark Task List + Right Slate-Blue Details */}
      {loading ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-muted)]">
          Loading tasks...
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="surface-card p-12 text-center space-y-2">
          <CheckSquare className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
          <p className="text-sm font-medium text-[var(--text-main)]">No tasks match these filters</p>
          <p className="text-xs text-[var(--text-muted)]">
            Clear a filter or assign a new task to get started.
          </p>
        </div>
      ) : (
        <section className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Left Dark Panel: Task List */}
          <div className="lg:col-span-5 panel-dark p-4 space-y-2.5 max-h-[760px] overflow-y-auto">
            <div className="px-1 pb-1 flex items-center justify-between text-xs text-[var(--text-on-dark-muted)]">
              <span>{filteredTasks.length} task(s)</span>
              <span>Select a task to open</span>
            </div>
            {filteredTasks.map((task) => {
              const isSelected = activeTask?.id === task.id;
              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => selectTaskForDetail(task)}
                  className={`w-full text-left rounded-2xl border p-4 transition-all space-y-3 ${
                    isSelected
                      ? "border-[var(--accent-primary)] bg-white/12 ring-1 ring-[var(--accent-primary)]"
                      : "border-white/10 bg-white/5 hover:bg-white/10"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          PRIORITY_BADGE[task.priority]
                        }`}
                      >
                        {PRIORITY_HUMAN_LABELS[task.priority]}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          STATUS_BADGE[task.status].cls
                        }`}
                      >
                        {STATUS_BADGE[task.status].label}
                      </span>
                    </div>
                    <span className="text-[11px] text-[var(--text-on-dark-muted)]">
                      {task.assignments.map((a) => a.employee.name).join(", ") || "Unassigned"}
                    </span>
                  </div>

                  <div>
                    <h2 className="text-sm font-medium text-[var(--text-on-dark)]">
                      {task.title}
                    </h2>
                    {task.brand && (
                      <p className="text-xs text-[var(--text-on-dark-muted)] mt-0.5">
                        {task.brand.name}
                        {task.process ? ` · ${task.process.code}` : ""}
                      </p>
                    )}
                  </div>

                  <TaskDurationChart
                    status={task.status}
                    estimatedMinutes={task.estimatedMinutes}
                    actualMinutes={task.actualMinutes}
                    remainingMinutes={task.remainingMinutes}
                    startDate={task.startDate}
                    deadline={task.deadline}
                    compact
                    dark
                  />
                </button>
              );
            })}
          </div>

          {/* Right Slate-Blue Panel: Selected Task Details & Progress Updates */}
          <div className="lg:col-span-7 panel-slate p-6 space-y-5">
            {activeTask && (
              <>
                <div className="space-y-2 pb-4 border-b border-[var(--text-on-slate)]/15">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        PRIORITY_BADGE[activeTask.priority]
                      }`}
                    >
                      {PRIORITY_HUMAN_LABELS[activeTask.priority]}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        STATUS_BADGE[activeTask.status].cls
                      }`}
                    >
                      {STATUS_BADGE[activeTask.status].label}
                    </span>
                    {activeTask.lastUpdatedByName && (
                      <span className="text-xs font-medium text-[var(--text-on-slate)]/80">
                        Last updated by {activeTask.lastUpdatedByName}
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl font-medium text-[var(--text-on-slate)]">
                    {activeTask.title}
                  </h2>
                  <p className="text-xs font-medium text-[var(--text-on-slate)]/85">
                    {activeTask.brand?.name ?? "General team work"}
                    {activeTask.process ? ` · ${activeTask.process.name}` : ""} · Assigned to{" "}
                    {activeTask.assignments.map((a) => a.employee.name).join(", ") || "Unassigned"}
                  </p>
                </div>

                {activeTask.description && (
                  <p className="rounded-2xl bg-[var(--bg-card-solid)] p-4 text-xs text-[var(--text-main)] leading-relaxed">
                    {activeTask.description}
                  </p>
                )}

                <div className="rounded-2xl bg-[var(--bg-card-solid)] p-4">
                  <p className="text-xs font-semibold text-[var(--text-main)] mb-2">
                    Planned vs. actual timeline
                  </p>
                  <TaskDurationChart
                    status={activeTask.status}
                    estimatedMinutes={activeTask.estimatedMinutes}
                    actualMinutes={activeTask.actualMinutes}
                    remainingMinutes={activeTask.remainingMinutes}
                    startDate={activeTask.startDate}
                    deadline={activeTask.deadline}
                  />
                </div>

                {/* Quick Actions */}
                <div className="flex flex-wrap gap-2">
                  {activeTask.status === "NOT_STARTED" && (
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => void handleUpdateTask("IN_PROGRESS")}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90"
                    >
                      <Play className="h-3.5 w-3.5" />
                      I&apos;m working on this
                    </button>
                  )}
                  {activeTask.status !== "BLOCKED" && activeTask.status !== "COMPLETED" && (
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => void handleUpdateTask("BLOCKED")}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-card-solid)] border border-[var(--status-risk)]/40 px-3.5 py-2 text-xs font-semibold text-[var(--status-risk-text)] hover:bg-[var(--status-risk-bg)]"
                    >
                      <PauseCircle className="h-3.5 w-3.5" />
                      Flag a blocker
                    </button>
                  )}
                  {activeTask.status !== "COMPLETED" && (
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => void handleUpdateTask("COMPLETED")}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-dark)] px-4 py-2 text-xs font-semibold text-[var(--text-on-dark)] hover:opacity-90"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-covered)]" />
                      Mark done
                    </button>
                  )}
                </div>

                {/* Update & Time Entry Form */}
                <div className="rounded-2xl bg-[var(--bg-card-solid)] p-4 space-y-3">
                  <p className="text-xs font-semibold text-[var(--text-main)]">
                    Share progress or log time spent
                  </p>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                        Status
                      </label>
                      <select
                        value={updStatus}
                        onChange={(e) => setUpdStatus(e.target.value as TaskStatus)}
                        className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs bg-[var(--bg-card-solid)]"
                      >
                        <option value="NOT_STARTED">To do</option>
                        <option value="IN_PROGRESS">In progress</option>
                        <option value="BLOCKED">Blocked</option>
                        <option value="UNDER_REVIEW">Needs review</option>
                        <option value="COMPLETED">Done</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                        Estimated hours left
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={updRemainingHours}
                        onChange={(e) => setUpdRemainingHours(e.target.value)}
                        placeholder="e.g. 2"
                        className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                        Log time spent (hours)
                      </label>
                      <input
                        type="number"
                        min="0.25"
                        step="0.25"
                        value={updLogHours}
                        onChange={(e) => setUpdLogHours(e.target.value)}
                        placeholder="e.g. 1.5"
                        className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                        Time log note
                      </label>
                      <input
                        value={updLogNote}
                        onChange={(e) => setUpdLogNote(e.target.value)}
                        placeholder="What did you finish?"
                        className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                      Progress update
                    </label>
                    <input
                      value={updNote}
                      onChange={(e) => setUpdNote(e.target.value)}
                      placeholder="Quick update for your manager..."
                      className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--status-risk-text)] mb-1">
                      Blocker note (if stuck)
                    </label>
                    <input
                      value={updBlocker}
                      onChange={(e) => setUpdBlocker(e.target.value)}
                      placeholder="Anything waiting on another person or client..."
                      className="w-full rounded-xl border border-[var(--status-risk)]/40 px-3 py-2 text-xs"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void handleUpdateTask()}
                    className="w-full rounded-full bg-[var(--accent-primary)] py-2.5 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
                  >
                    {updating ? "Saving..." : "Save update"}
                  </button>
                </div>

                {/* History & Logged Hours */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-on-slate)]">
                    Updates &amp; logged hours
                  </h3>
                  {activeTask.progressUpdates.map((u) => (
                    <div
                      key={u.id}
                      className="rounded-2xl bg-[var(--bg-card-solid)] p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--text-main)]">
                          {u.authorName} · {STATUS_BADGE[u.newStatus].label}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {new Date(u.createdAt).toLocaleString()}
                        </span>
                      </div>
                      {u.note && <p className="text-[var(--text-main)]">{u.note}</p>}
                      {u.blockerNote && (
                        <p className="text-[var(--status-risk-text)] font-semibold inline-flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3" /> {u.blockerNote}
                        </p>
                      )}
                    </div>
                  ))}
                  {activeTask.timeEntries.map((te) => (
                    <div
                      key={te.id}
                      className="flex items-center justify-between rounded-2xl bg-[var(--bg-card-solid)] px-3 py-2 text-xs"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[var(--text-main)]">
                        <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                        <strong>{te.employee.name}</strong> logged{" "}
                        {formatMinutesAsHours(te.minutesSpent)}
                        {te.note ? ` — ${te.note}` : ""}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {new Date(te.loggedAt).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* Create Task Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Assign task"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white border border-[var(--border-subtle)] p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <h2 className="text-lg font-bold text-zinc-900">Assign a task</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="rounded-full p-1.5 text-zinc-400 hover:bg-[var(--bg-page)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  What needs doing? <span className="text-red-600">*</span>
                </label>
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Monthly Brand Performance Report"
                  className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Details <span className="text-zinc-400 font-normal">(Optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Helpful context or checklist..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Brand
                  </label>
                  <select
                    value={newBrandId}
                    onChange={(e) => setNewBrandId(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm bg-white"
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
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Process
                  </label>
                  <select
                    value={newProcessId}
                    onChange={(e) => setNewProcessId(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm bg-white"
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
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Assign to
                  </label>
                  <select
                    value={newAssigneeId}
                    onChange={(e) => setNewAssigneeId(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Unassigned</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.podName ?? "No pod"})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Priority
                  </label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm bg-white"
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
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Start date
                  </label>
                  <input
                    type="date"
                    value={newStartDate}
                    onChange={(e) => setNewStartDate(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Due date
                  </label>
                  <input
                    type="date"
                    value={newDeadline}
                    onChange={(e) => setNewDeadline(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Planned hours
                  </label>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={newEstimateHours}
                    onChange={(e) => setNewEstimateHours(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-zinc-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-full bg-[var(--accent-primary)] px-5 py-2 text-xs font-bold text-[var(--accent-primary-text)]"
                >
                  {creating ? "Assigning..." : "Create & assign"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
