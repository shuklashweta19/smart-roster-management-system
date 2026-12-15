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
import { TaskDurationChart } from "@/components/TaskDurationChart";
import { formatMinutesAsHours } from "@/lib/workforce";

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
  URGENT: "bg-red-50 text-red-700 border-red-200",
  HIGH: "bg-amber-50 text-amber-800 border-amber-200",
  MEDIUM: "bg-[#B9A0F5]/20 text-[#4C1D95] border-[#B9A0F5]/40",
  LOW: "bg-zinc-100 text-zinc-700 border-zinc-200",
};

const STATUS_BADGE: Record<TaskStatus, string> = {
  NOT_STARTED: "bg-red-50 text-red-700 border-red-200",
  IN_PROGRESS: "bg-[#55D99A]/20 text-[#065F46] border-[#55D99A]/40",
  BLOCKED: "bg-orange-50 text-orange-800 border-orange-200",
  UNDER_REVIEW: "bg-[#B9A0F5]/20 text-[#4C1D95] border-[#B9A0F5]/40",
  COMPLETED: "bg-zinc-900 text-white border-zinc-900",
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

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");
  const [empFilter, setEmpFilter] = useState<string>("ALL");

  // Modals / Drawers
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<TaskRecord | null>(null);

  // Create form state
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

  // Drawer Update form state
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

  const openTaskDrawer = (task: TaskRecord) => {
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
        setMessage({ type: "err", text: json.error ?? "Failed to create task." });
      } else {
        setMessage({
          type: "ok",
          text: `Task "${json.title}" created${
            newPriority === "URGENT" ? " with URGENT notification sent." : "."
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

  const handleUpdateTask = async (
    overrideStatus?: TaskStatus,
    quickLogMinutes?: number
  ) => {
    if (!selectedTask) return;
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

      const res = await fetch(`/api/tasks/${selectedTask.id}`, {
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
        setMessage({ type: "err", text: json.error ?? "Failed to update task." });
      } else {
        setMessage({ type: "ok", text: `Updated "${selectedTask.title}".` });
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

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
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
  }, [tasks, search, statusFilter, priorityFilter, empFilter]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const urgentCount = tasks.filter(
    (t) => t.priority === "URGENT" && t.status !== "COMPLETED"
  ).length;
  const inProgressCount = tasks.filter((t) => t.status === "IN_PROGRESS").length;
  const overdueCount = tasks.filter(
    (t) => t.deadline && t.status !== "COMPLETED" && t.deadline.slice(0, 10) < todayIso
  ).length;
  const completedCount = tasks.filter((t) => t.status === "COMPLETED").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            {viewMode === "MANAGER" ? "Task Operations & Duration" : "My Assigned Tasks"}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            {viewMode === "MANAGER"
              ? "Assign brand tasks, monitor planned vs. actual hours, and review team blockers."
              : "Start tasks, update progress notes, report blockers, and record actual time spent."}
          </p>
        </div>

        {viewMode === "MANAGER" && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-4 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <Plus className="h-4 w-4 text-[#55D99A]" />
            Create Task
          </button>
        )}
      </div>

      {message && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            message.type === "ok"
              ? "border-[#55D99A]/60 bg-[#55D99A]/15 text-[#065F46]"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Clean 4 Summary Metrics */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-4">
          <p className="text-xs font-medium text-zinc-500">Urgent Open</p>
          <p className="mt-2 text-2xl font-bold text-red-600">{urgentCount}</p>
        </div>
        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-4">
          <p className="text-xs font-medium text-zinc-500">In Progress</p>
          <p className="mt-2 text-2xl font-bold text-zinc-900">{inProgressCount}</p>
        </div>
        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-4">
          <p className="text-xs font-medium text-zinc-500">Overdue</p>
          <p className="mt-2 text-2xl font-bold text-amber-700">{overdueCount}</p>
        </div>
        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-4">
          <p className="text-xs font-medium text-zinc-500">Completed</p>
          <p className="mt-2 text-2xl font-bold text-[#065F46]">{completedCount}</p>
        </div>
      </section>

      {/* Filter Bar */}
      <section className="rounded-2xl border border-[#E9EBEA] bg-white p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks, brands, assignees..."
            aria-label="Search tasks"
            className="w-full rounded-xl border border-[#E9EBEA] bg-[#F5F6F5] py-2 pl-9 pr-3 text-sm text-zinc-900 focus:border-[#111111] focus:bg-white focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-[#E9EBEA] bg-white px-3 py-2 text-xs font-medium text-zinc-700"
        >
          <option value="ALL">All Statuses</option>
          <option value="NOT_STARTED">Not Started</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="BLOCKED">Blocked</option>
          <option value="UNDER_REVIEW">Under Review</option>
          <option value="COMPLETED">Completed</option>
        </select>

        <select
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="rounded-xl border border-[#E9EBEA] bg-white px-3 py-2 text-xs font-medium text-zinc-700"
        >
          <option value="ALL">All Priorities</option>
          <option value="URGENT">Urgent</option>
          <option value="HIGH">High</option>
          <option value="MEDIUM">Medium</option>
          <option value="LOW">Low</option>
        </select>

        {viewMode === "MANAGER" && (
          <select
            aria-label="Filter by employee"
            value={empFilter}
            onChange={(e) => setEmpFilter(e.target.value)}
            className="rounded-xl border border-[#E9EBEA] bg-white px-3 py-2 text-xs font-medium text-zinc-700"
          >
            <option value="ALL">All Assignees</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        )}
      </section>

      {/* Task List with Green / Orange / Red Duration Bars */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl border border-[#E9EBEA] bg-white"
            />
          ))}
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-12 text-center">
          <CheckSquare className="mx-auto h-8 w-8 text-zinc-400" />
          <p className="mt-3 text-sm font-semibold text-zinc-900">
            No matching tasks found
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Try clearing your filters or create a new task.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTasks.map((task) => (
            <button
              key={task.id}
              type="button"
              onClick={() => openTaskDrawer(task)}
              className="w-full text-left rounded-2xl border border-[#E9EBEA] bg-white p-5 hover:border-zinc-300 transition-colors"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        PRIORITY_BADGE[task.priority]
                      }`}
                    >
                      {task.priority}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        STATUS_BADGE[task.status]
                      }`}
                    >
                      {task.status.replaceAll("_", " ")}
                    </span>
                    {task.brand && (
                      <span className="text-xs font-medium text-zinc-600">
                        {task.brand.name}
                        {task.process ? ` · ${task.process.code}` : ""}
                      </span>
                    )}
                  </div>
                  <h2 className="text-base font-semibold text-zinc-900">{task.title}</h2>
                </div>

                <div className="text-right text-xs text-zinc-500">
                  <p className="font-medium text-zinc-800">
                    {task.assignments.map((a) => a.employee.name).join(", ") || "Unassigned"}
                  </p>
                  {task.lastUpdatedByName && (
                    <p className="text-[11px] text-zinc-400">
                      Updated by {task.lastUpdatedByName}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4">
                <TaskDurationChart
                  status={task.status}
                  estimatedMinutes={task.estimatedMinutes}
                  actualMinutes={task.actualMinutes}
                  remainingMinutes={task.remainingMinutes}
                  deadline={task.deadline}
                />
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Create Task Modal (Manager Only) */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create task"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white border border-[#E9EBEA] p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E9EBEA]">
              <h2 className="text-lg font-semibold text-zinc-900">Create New Task</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Task Title <span className="text-red-600">*</span>
                </label>
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Monthly Brand Performance Report"
                  className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Description (Optional)
                </label>
                <textarea
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Clear acceptance criteria or deliverables..."
                  className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Brand (Optional)
                  </label>
                  <select
                    value={newBrandId}
                    onChange={(e) => setNewBrandId(e.target.value)}
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Internal / Multi-Brand</option>
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Process (Optional)
                  </label>
                  <select
                    value={newProcessId}
                    onChange={(e) => setNewProcessId(e.target.value)}
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm bg-white"
                  >
                    <option value="">General Operations</option>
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
                    Assign Employee
                  </label>
                  <select
                    value={newAssigneeId}
                    onChange={(e) => setNewAssigneeId(e.target.value)}
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Unassigned (Backlog)</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.podName ?? "No Pod"})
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
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm bg-white"
                  >
                    <option value="URGENT">Urgent (Triggers Alert)</option>
                    <option value="HIGH">High</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="LOW">Low</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={newStartDate}
                    onChange={(e) => setNewStartDate(e.target.value)}
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Deadline
                  </label>
                  <input
                    type="date"
                    value={newDeadline}
                    onChange={(e) => setNewDeadline(e.target.value)}
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Est. Hours
                  </label>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={newEstimateHours}
                    onChange={(e) => setNewEstimateHours(e.target.value)}
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-[#E9EBEA] px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {creating ? "Creating..." : "Create & Assign Task"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Task Detail & Progress Drawer */}
      {selectedTask && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40"
          role="dialog"
          aria-modal="true"
          aria-label="Task details"
        >
          <div className="w-full max-w-xl bg-white h-full overflow-y-auto p-6 shadow-2xl border-l border-[#E9EBEA] space-y-5">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#E9EBEA]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      PRIORITY_BADGE[selectedTask.priority]
                    }`}
                  >
                    {selectedTask.priority}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      STATUS_BADGE[selectedTask.status]
                    }`}
                  >
                    {selectedTask.status.replaceAll("_", " ")}
                  </span>
                </div>
                <h2 className="mt-2 text-lg font-bold text-zinc-900">
                  {selectedTask.title}
                </h2>
                <p className="mt-1 text-xs text-zinc-500">
                  {selectedTask.brand?.name ?? "Internal"} · Assigned to{" "}
                  {selectedTask.assignments.map((a) => a.employee.name).join(", ") ||
                    "Unassigned"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                aria-label="Close drawer"
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {selectedTask.description && (
              <p className="rounded-xl bg-[#F5F6F5] p-3.5 text-xs text-zinc-700 leading-relaxed">
                {selectedTask.description}
              </p>
            )}

            <div className="rounded-2xl border border-[#E9EBEA] p-4">
              <p className="text-xs font-semibold text-zinc-900 mb-2">
                Duration &amp; Performance Timeline
              </p>
              <TaskDurationChart
                status={selectedTask.status}
                estimatedMinutes={selectedTask.estimatedMinutes}
                actualMinutes={selectedTask.actualMinutes}
                remainingMinutes={selectedTask.remainingMinutes}
                deadline={selectedTask.deadline}
              />
            </div>

            {/* Quick Status Buttons */}
            <div className="flex flex-wrap gap-2">
              {selectedTask.status === "NOT_STARTED" && (
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void handleUpdateTask("IN_PROGRESS")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#55D99A] px-3 py-2 text-xs font-semibold text-[#111111] hover:bg-[#44c788]"
                >
                  <Play className="h-3.5 w-3.5" />
                  Start Task
                </button>
              )}
              {selectedTask.status !== "BLOCKED" && selectedTask.status !== "COMPLETED" && (
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void handleUpdateTask("BLOCKED")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-800 hover:bg-orange-100"
                >
                  <PauseCircle className="h-3.5 w-3.5" />
                  Report Blocker
                </button>
              )}
              {selectedTask.status !== "COMPLETED" && (
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void handleUpdateTask("COMPLETED")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#55D99A]" />
                  Mark Completed
                </button>
              )}
            </div>

            {/* Progress & Time Log Form */}
            <div className="rounded-2xl border border-[#E9EBEA] p-4 space-y-3">
              <p className="text-xs font-semibold text-zinc-900">
                Log Progress, Blocker, or Time Spent
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                    Update Status
                  </label>
                  <select
                    value={updStatus}
                    onChange={(e) => setUpdStatus(e.target.value as TaskStatus)}
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-xs bg-white"
                  >
                    <option value="NOT_STARTED">Not Started</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="BLOCKED">Blocked</option>
                    <option value="UNDER_REVIEW">Under Review</option>
                    <option value="COMPLETED">Completed</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                    Est. Remaining (Hours)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={updRemainingHours}
                    onChange={(e) => setUpdRemainingHours(e.target.value)}
                    placeholder="e.g. 2.5"
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                    Log Actual Hours Spent
                  </label>
                  <input
                    type="number"
                    min="0.25"
                    step="0.25"
                    value={updLogHours}
                    onChange={(e) => setUpdLogHours(e.target.value)}
                    placeholder="e.g. 1.5"
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                    Work Log Note
                  </label>
                  <input
                    value={updLogNote}
                    onChange={(e) => setUpdLogNote(e.target.value)}
                    placeholder="What was worked on?"
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                  Progress Note
                </label>
                <input
                  value={updNote}
                  onChange={(e) => setUpdNote(e.target.value)}
                  placeholder="Share status context..."
                  className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-xs"
                />
              </div>

              {updStatus === "BLOCKED" && (
                <div>
                  <label className="block text-[11px] font-medium text-orange-700 mb-1">
                    Blocker Details
                  </label>
                  <input
                    value={updBlocker}
                    onChange={(e) => setUpdBlocker(e.target.value)}
                    placeholder="Describe what is blocking completion..."
                    className="w-full rounded-xl border border-orange-200 px-3 py-2 text-xs"
                  />
                </div>
              )}

              <button
                type="button"
                disabled={updating}
                onClick={() => void handleUpdateTask()}
                className="w-full rounded-xl bg-[#111111] py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                {updating ? "Saving Update..." : "Save Progress & Time Update"}
              </button>
            </div>

            {/* Activity & Time History */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Recent Updates &amp; Time Entries
              </h3>
              {selectedTask.progressUpdates.map((u) => (
                <div
                  key={u.id}
                  className="rounded-xl bg-[#F5F6F5] p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-zinc-900">
                      {u.authorName} ({u.authorRole}) → {u.newStatus.replaceAll("_", " ")}
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {new Date(u.createdAt).toLocaleString()}
                    </span>
                  </div>
                  {u.note && <p className="text-zinc-700">{u.note}</p>}
                  {u.blockerNote && (
                    <p className="text-orange-700 font-medium inline-flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" /> {u.blockerNote}
                    </p>
                  )}
                </div>
              ))}
              {selectedTask.timeEntries.map((te) => (
                <div
                  key={te.id}
                  className="flex items-center justify-between rounded-xl border border-[#E9EBEA] px-3 py-2 text-xs"
                >
                  <span className="inline-flex items-center gap-1.5 text-zinc-700">
                    <Clock className="h-3.5 w-3.5 text-zinc-400" />
                    <strong>{te.employee.name}</strong> logged{" "}
                    {formatMinutesAsHours(te.minutesSpent)}
                    {te.note ? ` — ${te.note}` : ""}
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    {new Date(te.loggedAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
