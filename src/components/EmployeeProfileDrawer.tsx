"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  X,
  Pencil,
  Trash2,
  MessageSquarePlus,
  Plus,
  CheckCircle2,
  CalendarOff,
  ClipboardCheck,
  Award,
  User,
  Briefcase,
  CheckSquare,
} from "lucide-react";
import { PillTabs } from "@/components/PillTabs";
import type { BandwidthResult } from "@/lib/workforce";
import type { FeedbackCategory } from "@prisma/client";
import { DAY_NAMES, WEEKLY_OFF_MODE_LABELS } from "@/lib/types";

export interface TeamEmployeeRecord {
  id: string;
  employeeCode: string | null;
  name: string;
  email: string;
  phone: string | null;
  roleTitle: string;
  joiningDate: string | null;
  podId: string | null;
  pod: { id: string; name: string; leadId: string | null } | null;
  ledPod: { id: string; name: string } | null;
  isActive: boolean;
  weeklyOffMode: "FIXED" | "PREFERRED" | "ROTATIONAL";
  weeklyOffCount: number;
  preferredOffDays: number[];
  dailyWorkloadLimit: number;
  availabilityNotes: string | null;
  activeTasksCount?: number;
  bandwidth?: BandwidthResult;
  skills: Array<{
    processId: string;
    proficiency: "TRAINED" | "EXPERT" | "LEAD";
    process: { id: string; code: string; name: string };
  }>;
  assignments: Array<{
    assignmentType: "PRIMARY" | "BACKUP";
    brandProcess: {
      id: string;
      workloadWeight: number;
      brand: { id: string; name: string };
      process: { id: string; code: string; name: string };
    };
  }>;
  taskAssignments?: Array<{
    task: {
      id: string;
      title: string;
      priority: string;
      status: string;
      deadline: string | null;
    };
  }>;
}

interface FeedbackItem {
  id: string;
  title: string;
  description: string;
  category: FeedbackCategory;
  feedbackDate: string;
  rating: number | null;
  authorName: string;
  brand: { name: string } | null;
  task: { title: string } | null;
}

interface LeaveItem {
  id: string;
  startDate: string;
  endDate: string;
  leaveType: string;
  status: string;
  reason: string | null;
}

interface AttendanceRec {
  id: string;
  date: string;
  status: string;
  checkInNote: string | null;
}

interface BrandProcessOption {
  id: string;
  brandId: string;
  brandName: string;
  processCode: string;
  processId: string;
  workloadWeight: number;
}

interface DrawerTaskItem {
  id: string;
  title: string;
  priority: string;
  status: string;
  deadline: string | null;
  estimatedMinutes: number;
  actualMinutes: number;
  brand: { name: string } | null;
}

type DrawerTab =
  | "overview"
  | "skills"
  | "brands"
  | "tasks"
  | "attendance"
  | "feedback";

function feedbackTypeLabel(cat: string) {
  if (cat === "APPRECIATION") return "Praise";
  if (cat === "IMPROVEMENT_REQUIRED") return "Improvement";
  return "General";
}

export function EmployeeProfileDrawer({
  employee,
  fairnessScore,
  isManager,
  defaultTab = "overview",
  onClose,
  onEdit,
  onDelete,
  onDataChanged,
}: {
  employee: TeamEmployeeRecord | null;
  fairnessScore?: {
    fairnessScore: number;
    totalDaysWorked: number;
    weeklyOffsCount: number;
    extraDaysWorked: number;
  } | null;
  isManager: boolean;
  defaultTab?: DrawerTab;
  onClose: () => void;
  onEdit: (emp: TeamEmployeeRecord) => void;
  onDelete: (emp: TeamEmployeeRecord) => void;
  onDataChanged: () => void;
}) {
  const [tab, setTab] = useState<DrawerTab>(defaultTab);
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRec[]>([]);
  const [bpOptions, setBpOptions] = useState<BrandProcessOption[]>([]);
  const [drawerTasks, setDrawerTasks] = useState<DrawerTaskItem[]>([]);
  const [brandChoices, setBrandChoices] = useState<Array<{ id: string; name: string }>>([]);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const [allocBpId, setAllocBpId] = useState("");
  const [allocType, setAllocType] = useState<"PRIMARY" | "BACKUP">("PRIMARY");
  const [allocBusy, setAllocBusy] = useState(false);

  const [showAssignTaskForm, setShowAssignTaskForm] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskBrandId, setTaskBrandId] = useState("");
  const [taskPriority, setTaskPriority] = useState<"URGENT" | "HIGH" | "MEDIUM" | "LOW">("MEDIUM");
  const [taskEstimatedMinutes, setTaskEstimatedMinutes] = useState(60);
  const [taskDeadline, setTaskDeadline] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskBusy, setTaskBusy] = useState(false);

  const [fbDesc, setFbDesc] = useState("");
  const [fbType, setFbType] = useState<"APPRECIATION" | "IMPROVEMENT_REQUIRED" | "GENERAL">(
    "APPRECIATION"
  );
  const [fbBusy, setFbBusy] = useState(false);

  const loadDrawerDetails = useCallback(async () => {
    if (!employee) return;
    try {
      const [fbRes, lvRes, attRes, brRes, taskRes] = await Promise.all([
        fetch(
          `/api/feedback?employeeId=${employee.id}&viewerRole=${
            isManager ? "Manager" : "Employee"
          }&viewerEmployeeId=${employee.id}`
        ),
        fetch(`/api/leaves?employeeId=${employee.id}`),
        fetch(
          `/api/attendance?employeeId=${employee.id}&viewerRole=${
            isManager ? "Manager" : "Employee"
          }&viewerEmployeeId=${employee.id}`
        ),
        fetch("/api/brands"),
        fetch(`/api/tasks?employeeId=${employee.id}`),
      ]);
      if (fbRes.ok) setFeedbacks(await fbRes.json());
      if (lvRes.ok) {
        const allLeaves = await lvRes.json();
        setLeaves(
          Array.isArray(allLeaves)
            ? allLeaves.filter((l: { employeeId: string }) => l.employeeId === employee.id)
            : []
        );
      }
      if (attRes.ok) {
        const attJson = await attRes.json();
        setAttendance(attJson.records ?? []);
      }
      if (brRes.ok) {
        const brands = await brRes.json();
        const opts: BrandProcessOption[] = [];
        const bChoices: Array<{ id: string; name: string }> = [];
        for (const b of brands) {
          bChoices.push({ id: b.id, name: b.name });
          for (const bp of b.brandProcesses ?? []) {
            opts.push({
              id: bp.id,
              brandId: b.id,
              brandName: b.name,
              processCode: bp.process.code,
              processId: bp.processId,
              workloadWeight: bp.workloadWeight,
            });
          }
        }
        setBpOptions(opts);
        setBrandChoices(bChoices);
      }
      if (taskRes.ok) {
        const taskList = await taskRes.json();
        setDrawerTasks(Array.isArray(taskList) ? taskList : []);
      }
    } catch {
      // ignore
    }
  }, [employee, isManager]);

  useEffect(() => {
    if (!employee) return;
    let active = true;
    (async () => {
      await Promise.resolve();
      if (!active) return;
      setStatusMsg(null);
      await loadDrawerDetails();
    })();
    return () => {
      active = false;
    };
  }, [employee, loadDrawerDetails]);

  if (!employee) return null;

  const bw = employee.bandwidth;
  const skilledProcessIds = new Set(employee.skills.map((s) => s.processId));
  const assignedBpIds = new Set(employee.assignments.map((a) => a.brandProcess.id));
  const eligibleBpOptions = bpOptions.filter(
    (bp) => skilledProcessIds.has(bp.processId) && !assignedBpIds.has(bp.id)
  );

  const handleAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocBpId) return;
    setAllocBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/bandwidth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: employee.id,
          brandProcessId: allocBpId,
          assignmentType: allocType,
          actorRole: "Manager",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: "err", text: json.error ?? "Could not assign." });
      } else {
        setStatusMsg({ type: "ok", text: "Brand assigned within daily capacity." });
        setAllocBpId("");
        onDataChanged();
        await loadDrawerDetails();
      }
    } finally {
      setAllocBusy(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbDesc.trim()) return;
    setFbBusy(true);
    setStatusMsg(null);
    try {
      const derivedTitle = `${feedbackTypeLabel(fbType)} note`;
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: "Manager",
          actorName: "Operations Manager",
          employeeId: employee.id,
          title: derivedTitle,
          description: fbDesc.trim(),
          category: fbType,
          feedbackDate: new Date().toISOString().slice(0, 10),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: "err", text: json.error ?? "Could not save feedback." });
      } else {
        setStatusMsg({
          type: "ok",
          text: `Feedback sent privately to ${employee.name}.`,
        });
        setFbDesc("");
        await loadDrawerDetails();
      }
    } finally {
      setFbBusy(false);
    }
  };

  const handleAssignTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setTaskBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: "Manager",
          actorName: "Operations Manager",
          title: taskTitle.trim(),
          description: taskDescription.trim() || null,
          brandId: taskBrandId || null,
          priority: taskPriority,
          estimatedMinutes: Number(taskEstimatedMinutes) || 60,
          deadline: taskDeadline || null,
          assigneeId: employee.id,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: "err", text: json.error ?? "Could not assign task." });
      } else {
        setStatusMsg({ type: "ok", text: `Task assigned to ${employee.name}.` });
        setTaskTitle("");
        setTaskBrandId("");
        setTaskPriority("MEDIUM");
        setTaskEstimatedMinutes(60);
        setTaskDeadline("");
        setTaskDescription("");
        setShowAssignTaskForm(false);
        onDataChanged();
        await loadDrawerDetails();
      }
    } finally {
      setTaskBusy(false);
    }
  };

  if (!employee) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label={`Profile for ${employee.name}`}
    >
      <div className="w-full max-w-2xl bg-[var(--bg-card-solid)] h-full overflow-y-auto p-6 shadow-2xl border-l border-[var(--border-subtle)] space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-dark)] text-sm font-bold text-[var(--accent-primary)]">
              {employee.name
                .split(" ")
                .map((p) => p[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-medium text-[var(--text-main)]">{employee.name}</h2>
                {employee.employeeCode && (
                  <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-muted)]">
                    {employee.employeeCode}
                  </span>
                )}
                {employee.ledPod && (
                  <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-main)]">
                    Pod lead · {employee.ledPod.name}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {employee.roleTitle} · {employee.pod?.name ?? "No Pod"} · {employee.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile panel"
            className="rounded-full p-1.5 text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-main)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Manager Quick Actions */}
        {isManager && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--accent-soft)] px-4 py-2.5">
            <span className="text-xs font-semibold text-[var(--text-muted)]">Quick actions</span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onEdit(employee)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-main)] hover:bg-[var(--bg-page-end)]"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit details
              </button>
              <button
                type="button"
                onClick={() => setTab("feedback")}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                Give feedback
              </button>
              <button
                type="button"
                onClick={() => onDelete(employee)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-gap)]/30 bg-[var(--bg-card-solid)] px-3.5 py-1.5 text-xs font-semibold text-[var(--status-gap-text)] hover:bg-[var(--status-gap-bg)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            </div>
          </div>
        )}

        {statusMsg && (
          <div
            className={`rounded-2xl border px-4 py-2.5 text-xs font-medium ${
              statusMsg.type === "ok"
                ? "border-emerald-200 bg-[var(--status-covered-bg)] text-[var(--status-covered-text)]"
                : "border-red-200 bg-[var(--status-gap-bg)] text-[var(--status-gap-text)]"
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Part 6: Obvious Pill Tabs */}
        <PillTabs
          ariaLabel="Employee profile tabs"
          value={tab}
          onChange={(next) => setTab(next as DrawerTab)}
          items={[
            { id: "overview", label: "Overview", icon: User },
            { id: "skills", label: "Skills", count: employee.skills.length, icon: Award },
            { id: "brands", label: "Brands", count: employee.assignments.length, icon: Briefcase },
            {
              id: "tasks",
              label: "Tasks",
              count:
                drawerTasks.length > 0
                  ? drawerTasks.length
                  : (employee.taskAssignments ?? []).length,
              icon: CheckSquare,
            },
            { id: "attendance", label: "Attendance", icon: ClipboardCheck },
            { id: "feedback", label: "Feedback", count: feedbacks.length, icon: MessageSquarePlus },
          ]}
        />

        {/* 1. OVERVIEW */}
        {tab === "overview" && (
          <div className="space-y-4">
            {bw && (
              <div className="rounded-2xl border border-[var(--border-subtle)] p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--text-main)]">
                    Current capacity &amp; availability
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      bw.isFreeToAssign
                        ? "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)]"
                        : "bg-[var(--accent-soft)] text-[var(--text-main)]"
                    }`}
                  >
                    {bw.isFreeToAssign
                      ? `Free to assign · ${bw.availablePercent}% free`
                      : `${bw.availablePercent}% free · ${bw.occupiedPercent}% used`}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--accent-soft)]">
                  <div
                    className={`h-full rounded-full ${
                      bw.occupiedPercent >= 100
                        ? "bg-[var(--status-gap)]"
                        : bw.occupiedPercent >= 70
                        ? "bg-[var(--status-risk)]"
                        : "bg-[var(--status-covered)]"
                    }`}
                    style={{ width: `${Math.min(100, bw.occupiedPercent)}%` }}
                  />
                </div>
                <p className="text-xs text-zinc-500">
                  Used today: <strong>{bw.activeWorkload}</strong> of{" "}
                  <strong>{bw.dailyWorkloadLimit}</strong> daily units · Remaining:{" "}
                  <strong>{bw.remainingBandwidth}</strong> units
                </p>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div className="rounded-2xl border border-[var(--border-subtle)] p-4 space-y-1.5">
                <p className="font-bold text-zinc-900">Contact &amp; schedule</p>
                <p className="text-zinc-600">Phone: {employee.phone ?? "Not added"}</p>
                <p className="text-zinc-600">
                  Joined: {employee.joiningDate ? employee.joiningDate.slice(0, 10) : "—"}
                </p>
                <p className="text-zinc-600">
                  Weekly rest: {WEEKLY_OFF_MODE_LABELS[employee.weeklyOffMode]} (
                  {employee.weeklyOffCount}/wk ·{" "}
                  {employee.preferredOffDays.map((d) => DAY_NAMES[d]).join(", ") || "Flexible"})
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] p-4 space-y-2">
                <p className="font-bold text-zinc-900">Fairness &amp; status</p>
                <p className="text-zinc-600">
                  Account status:{" "}
                  <strong className="text-zinc-900">
                    {employee.isActive ? "Active" : "Inactive"}
                  </strong>
                </p>
                {fairnessScore && (
                  <div className="flex items-center gap-2 text-zinc-700">
                    <Award className="h-4 w-4 text-emerald-600" />
                    <span>
                      Fairness score: <strong>{fairnessScore.fairnessScore}/100</strong> (
                      {fairnessScore.weeklyOffsCount} days off ·{" "}
                      {fairnessScore.totalDaysWorked} working days)
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 2. SKILLS */}
        {tab === "skills" && (
          <div className="rounded-2xl border border-[var(--border-subtle)] p-4 space-y-3 text-xs">
            <p className="font-bold text-zinc-900">
              Trained processes ({employee.skills.length})
            </p>
            <p className="text-zinc-500">
              {employee.name} can only be assigned to brands running these processes.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {employee.skills.map((s) => (
                <div
                  key={s.processId}
                  className="flex items-center justify-between rounded-xl bg-[var(--bg-page)] px-3.5 py-2.5"
                >
                  <div>
                    <p className="font-bold text-zinc-900">{s.process.name}</p>
                    <p className="text-xs text-zinc-500">{s.process.code}</p>
                  </div>
                  <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--text-main)]">
                    {s.proficiency === "LEAD"
                      ? "Lead"
                      : s.proficiency === "EXPERT"
                      ? "Expert"
                      : "Trained"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. BRANDS & PROCESSES */}
        {tab === "brands" && (
          <div className="space-y-4 text-xs">
            {isManager && (
              <form
                onSubmit={handleAllocate}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-page)]/60 p-4 space-y-3"
              >
                <p className="font-bold text-zinc-900">
                  Assign to a brand (capacity checked)
                </p>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={allocBpId}
                    onChange={(e) => setAllocBpId(e.target.value)}
                    className="flex-1 min-w-[200px] rounded-full border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs"
                  >
                    <option value="">
                      Choose qualified brand ({eligibleBpOptions.length} open)...
                    </option>
                    {eligibleBpOptions.map((bp) => (
                      <option key={bp.id} value={bp.id}>
                        {bp.brandName} · {bp.processCode} (+{bp.workloadWeight} unit)
                      </option>
                    ))}
                  </select>
                  <select
                    value={allocType}
                    onChange={(e) =>
                      setAllocType(e.target.value as "PRIMARY" | "BACKUP")
                    }
                    className="rounded-full border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs"
                  >
                    <option value="PRIMARY">Primary</option>
                    <option value="BACKUP">Backup</option>
                  </select>
                  <button
                    type="submit"
                    disabled={!allocBpId || allocBusy}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Assign
                  </button>
                </div>
              </form>
            )}

            {employee.assignments.length === 0 ? (
              <p className="text-zinc-500">Not assigned to any brands yet.</p>
            ) : (
              <div className="space-y-2">
                {employee.assignments.map((a, i) => (
                  <div
                    key={`${a.brandProcess.id}-${i}`}
                    className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] px-4 py-3"
                  >
                    <span className="font-semibold text-zinc-900">
                      {a.brandProcess.brand.name} · {a.brandProcess.process.name}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        a.assignmentType === "PRIMARY"
                          ? "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)]"
                          : "bg-[var(--accent-soft)] text-[var(--text-main)]"
                      }`}
                    >
                      {a.assignmentType === "PRIMARY" ? "Primary" : "Backup"} (
                      {a.brandProcess.workloadWeight}u)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4. TASKS */}
        {tab === "tasks" && (
          <div className="space-y-4 text-xs">
            {isManager && (
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                  Tasks for {employee.name}
                </p>
                <button
                  type="button"
                  onClick={() => setShowAssignTaskForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {showAssignTaskForm ? "Cancel" : "Assign task"}
                </button>
              </div>
            )}

            {isManager && showAssignTaskForm && (
              <form
                onSubmit={handleAssignTask}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--accent-soft)]/50 p-4 space-y-3"
              >
                <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                  New task for {employee.name}
                </p>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="drawer-task-title"
                      className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                    >
                      Task title *
                    </label>
                    <input
                      id="drawer-task-title"
                      required
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                      placeholder="e.g. Clear NDR queue before 5 PM"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2 text-[13px]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="drawer-task-brand"
                      className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                    >
                      Brand (optional)
                    </label>
                    <select
                      id="drawer-task-brand"
                      value={taskBrandId}
                      onChange={(e) => setTaskBrandId(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2 text-[13px]"
                    >
                      <option value="">General operations</option>
                      {brandChoices.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="drawer-task-priority"
                      className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                    >
                      Priority
                    </label>
                    <select
                      id="drawer-task-priority"
                      value={taskPriority}
                      onChange={(e) =>
                        setTaskPriority(
                          e.target.value as "URGENT" | "HIGH" | "MEDIUM" | "LOW"
                        )
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2 text-[13px]"
                    >
                      <option value="URGENT">Urgent</option>
                      <option value="HIGH">High</option>
                      <option value="MEDIUM">Normal</option>
                      <option value="LOW">Low</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="drawer-task-est"
                      className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                    >
                      Planned minutes
                    </label>
                    <input
                      id="drawer-task-est"
                      type="number"
                      min={5}
                      max={10000}
                      value={taskEstimatedMinutes}
                      onChange={(e) => setTaskEstimatedMinutes(Number(e.target.value))}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2 text-[13px]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="drawer-task-deadline"
                      className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                    >
                      Deadline (optional)
                    </label>
                    <input
                      id="drawer-task-deadline"
                      type="date"
                      value={taskDeadline}
                      onChange={(e) => setTaskDeadline(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2 text-[13px]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="drawer-task-desc"
                      className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                    >
                      Notes (optional)
                    </label>
                    <textarea
                      id="drawer-task-desc"
                      rows={2}
                      value={taskDescription}
                      onChange={(e) => setTaskDescription(e.target.value)}
                      placeholder="Short instructions or pending context..."
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2 text-[13px]"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="submit"
                    disabled={taskBusy}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    {taskBusy ? "Assigning..." : "Create & assign task"}
                  </button>
                </div>
              </form>
            )}

            {drawerTasks.length === 0 && (employee.taskAssignments ?? []).length === 0 ? (
              <p className="py-6 text-center text-zinc-500">
                No tasks assigned to {employee.name}.
              </p>
            ) : drawerTasks.length > 0 ? (
              <div className="space-y-2.5">
                {drawerTasks.map((task) => (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-zinc-900">{task.title}</p>
                      <p className="text-zinc-500">
                        {task.brand?.name ?? "General"} ·{" "}
                        {task.deadline ? `Due ${task.deadline.slice(0, 10)}` : "Open timeline"} ·{" "}
                        {Math.round(task.actualMinutes)}/{Math.round(task.estimatedMinutes)} min
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]">
                        {task.priority === "MEDIUM" ? "Normal" : task.priority}
                      </span>
                      <span className="rounded-full bg-[var(--bg-page)] px-2.5 py-1 font-semibold text-zinc-700">
                        {task.status.replaceAll("_", " ")}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              employee.taskAssignments?.map(({ task }) => (
                <div
                  key={task.id}
                  className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] px-4 py-3"
                >
                  <div>
                    <p className="font-bold text-zinc-900">{task.title}</p>
                    <p className="text-zinc-500">
                      {task.deadline ? `Due ${task.deadline.slice(0, 10)}` : "Open timeline"}
                    </p>
                  </div>
                  <span className="rounded-full bg-[var(--bg-page)] px-2.5 py-1 font-semibold text-zinc-700">
                    {task.status.replaceAll("_", " ")}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {/* 5. ATTENDANCE */}
        {tab === "attendance" && (
          <div className="space-y-4 text-xs">
            <div>
              <h3 className="font-bold text-zinc-900 mb-2 inline-flex items-center gap-1.5">
                <ClipboardCheck className="h-4 w-4 text-zinc-500" />
                Recent check-ins ({attendance.length})
              </h3>
              {attendance.length === 0 ? (
                <p className="text-zinc-500">No attendance check-ins recorded this month.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {attendance.slice(0, 12).map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2"
                    >
                      <span className="font-medium text-zinc-800">
                        {r.date.slice(0, 10)}
                      </span>
                      <span className="rounded-full bg-[var(--status-covered-bg)] px-2.5 py-0.5 font-semibold text-[var(--status-covered-text)]">
                        {r.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="font-bold text-zinc-900 mb-2 inline-flex items-center gap-1.5">
                <CalendarOff className="h-4 w-4 text-zinc-500" />
                Leave requests ({leaves.length})
              </h3>
              {leaves.length === 0 ? (
                <p className="text-zinc-500">No leave requests on file.</p>
              ) : (
                <div className="space-y-2">
                  {leaves.map((l) => (
                    <div
                      key={l.id}
                      className="flex items-center justify-between rounded-xl bg-[var(--bg-page)] px-3.5 py-2.5"
                    >
                      <span>
                        {l.startDate.slice(0, 10)} → {l.endDate.slice(0, 10)} ({l.leaveType})
                      </span>
                      <span className="font-bold text-zinc-800">{l.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 6. FEEDBACK */}
        {tab === "feedback" && (
          <div className="space-y-4">
            {isManager && (
              <form
                onSubmit={handleSubmitFeedback}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--accent-soft)]/50 p-4 space-y-3"
              >
                <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                  Give feedback (shown in {employee.name}&apos;s Feedback for you card)
                </p>

                <div className="flex flex-wrap gap-2">
                  {[
                    { id: "APPRECIATION" as const, label: "Praise" },
                    { id: "IMPROVEMENT_REQUIRED" as const, label: "Improvement" },
                    { id: "GENERAL" as const, label: "General" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFbType(opt.id)}
                      className={`rounded-full px-4 py-1.5 text-[13px] font-semibold border transition-colors ${
                        fbType === opt.id
                          ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)] border-transparent"
                          : "bg-[var(--bg-card-solid)] text-[var(--text-muted)] border-[var(--border-subtle)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <textarea
                  required
                  rows={2}
                  value={fbDesc}
                  onChange={(e) => setFbDesc(e.target.value)}
                  placeholder="Write your feedback note..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2 text-[15px]"
                />

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={fbBusy}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[13px] font-bold text-[var(--accent-primary-text)] hover:opacity-90"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {fbBusy ? "Sending..." : "Save feedback"}
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2.5">
              {feedbacks.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500">
                  No feedback notes for {employee.name} yet.
                </p>
              ) : (
                feedbacks.map((fb) => (
                  <div
                    key={fb.id}
                    className="rounded-2xl border border-[var(--border-subtle)] p-4 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-zinc-900">{fb.title}</p>
                      <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-main)]">
                        {feedbackTypeLabel(fb.category)}
                      </span>
                    </div>
                    <p className="text-zinc-700 leading-relaxed">{fb.description}</p>
                    <p className="text-xs text-zinc-400">
                      {fb.authorName} · {fb.feedbackDate.slice(0, 10)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
