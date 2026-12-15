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
} from "lucide-react";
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
  brandName: string;
  processCode: string;
  processId: string;
  workloadWeight: number;
}

export function EmployeeProfileDrawer({
  employee,
  fairnessScore,
  isManager,
  onClose,
  onEdit,
  onDelete,
  onDataChanged,
}: {
  employee: TeamEmployeeRecord | null;
  fairnessScore?: { fairnessScore: number; totalDaysWorked: number; weeklyOffsCount: number; extraDaysWorked: number } | null;
  isManager: boolean;
  onClose: () => void;
  onEdit: (emp: TeamEmployeeRecord) => void;
  onDelete: (emp: TeamEmployeeRecord) => void;
  onDataChanged: () => void;
}) {
  const [tab, setTab] = useState<"overview" | "work" | "history" | "feedback">(
    "overview"
  );
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRec[]>([]);
  const [bpOptions, setBpOptions] = useState<BrandProcessOption[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Allocate brand-process form
  const [allocBpId, setAllocBpId] = useState("");
  const [allocType, setAllocType] = useState<"PRIMARY" | "BACKUP">("PRIMARY");
  const [allocBusy, setAllocBusy] = useState(false);

  // Manager feedback form
  const [fbTitle, setFbTitle] = useState("");
  const [fbDesc, setFbDesc] = useState("");
  const [fbCategory, setFbCategory] = useState<FeedbackCategory>("WORK_QUALITY");
  const [fbRating, setFbRating] = useState<string>("5");
  const [fbDate, setFbDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [fbBusy, setFbBusy] = useState(false);

  const loadDrawerDetails = useCallback(async () => {
    if (!employee) return;
    try {
      const [fbRes, lvRes, attRes, brRes] = await Promise.all([
        fetch(
          `/api/feedback?employeeId=${employee.id}&viewerRole=${
            isManager ? "Manager" : "Employee"
          }&viewerEmployeeId=${employee.id}`
        ),
        fetch(`/api/leave?employeeId=${employee.id}`),
        fetch(
          `/api/attendance?employeeId=${employee.id}&viewerRole=${
            isManager ? "Manager" : "Employee"
          }&viewerEmployeeId=${employee.id}`
        ),
        fetch("/api/brands"),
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
        for (const b of brands) {
          for (const bp of b.brandProcesses ?? []) {
            opts.push({
              id: bp.id,
              brandName: b.name,
              processCode: bp.process.code,
              processId: bp.processId,
              workloadWeight: bp.workloadWeight,
            });
          }
        }
        setBpOptions(opts);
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
        setStatusMsg({ type: "err", text: json.error ?? "Allocation rejected." });
      } else {
        setStatusMsg({ type: "ok", text: "Brand-process allocated with validated capacity." });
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
    if (!fbTitle.trim() || !fbDesc.trim()) return;
    setFbBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: "Manager",
          actorName: "Operations Manager",
          employeeId: employee.id,
          title: fbTitle.trim(),
          description: fbDesc.trim(),
          category: fbCategory,
          feedbackDate: fbDate,
          rating: fbRating ? Number(fbRating) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: "err", text: json.error ?? "Failed to save feedback." });
      } else {
        setStatusMsg({ type: "ok", text: "Private manager feedback recorded and employee notified." });
        setFbTitle("");
        setFbDesc("");
        await loadDrawerDetails();
      }
    } finally {
      setFbBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label={`Profile details for ${employee.name}`}
    >
      <div className="w-full max-w-2xl bg-white h-full overflow-y-auto p-6 shadow-2xl border-l border-[#E9EBEA] space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E9EBEA]">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#111111] text-sm font-bold text-[#55D99A]">
              {employee.name
                .split(" ")
                .map((p) => p[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-zinc-900">{employee.name}</h2>
                {employee.employeeCode && (
                  <span className="rounded-md bg-[#F5F6F5] px-2 py-0.5 text-xs font-medium text-zinc-600">
                    {employee.employeeCode}
                  </span>
                )}
                {employee.ledPod && (
                  <span className="rounded-full bg-[#B9A0F5]/25 px-2.5 py-0.5 text-[11px] font-semibold text-[#4C1D95]">
                    Pod Lead · {employee.ledPod.name}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-500 mt-0.5">
                {employee.roleTitle} · {employee.pod?.name ?? "Unassigned Pod"} ·{" "}
                {employee.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile drawer"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Manager Actions Strip */}
        {isManager && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F5F6F5] px-4 py-2.5">
            <span className="text-xs font-semibold text-zinc-600">Manager Actions</span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onEdit(employee)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E9EBEA] bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Profile
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("feedback");
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                <MessageSquarePlus className="h-3.5 w-3.5 text-[#55D99A]" />
                Give Feedback
              </button>
              <button
                type="button"
                onClick={() => onDelete(employee)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          </div>
        )}

        {statusMsg && (
          <div
            className={`rounded-xl border px-3.5 py-2 text-xs ${
              statusMsg.type === "ok"
                ? "border-[#55D99A]/50 bg-[#55D99A]/15 text-[#065F46]"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Navigation Tabs inside Drawer */}
        <div className="inline-flex flex-wrap rounded-xl bg-[#F5F6F5] p-1">
          {[
            { id: "overview", label: "Bandwidth & Skills" },
            { id: "work", label: "Brands & Tasks" },
            { id: "history", label: "Attendance & Leave" },
            { id: "feedback", label: `Feedback (${feedbacks.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === t.id ? "bg-white text-zinc-900 shadow-xs" : "text-zinc-500"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* TAB 1: Bandwidth, Info & Skills */}
        {tab === "overview" && (
          <div className="space-y-5">
            {bw && (
              <div className="rounded-2xl border border-[#E9EBEA] p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-900">
                    Workload &amp; Availability Bandwidth
                  </span>
                  <span className="font-semibold text-[#065F46]">
                    Available: {bw.availablePercent}% · Occupied: {bw.occupiedPercent}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-100">
                  <div
                    className={`h-full rounded-full ${
                      bw.occupiedPercent >= 100
                        ? "bg-red-500"
                        : bw.occupiedPercent >= 70
                        ? "bg-amber-500"
                        : "bg-[#55D99A]"
                    }`}
                    style={{ width: `${Math.min(100, bw.occupiedPercent)}%` }}
                  />
                </div>
                <p className="text-xs text-zinc-500">
                  Active workload: <strong>{bw.activeWorkload}</strong> /{" "}
                  <strong>{bw.dailyWorkloadLimit}</strong> daily points · Remaining:{" "}
                  <strong>{bw.remainingBandwidth}</strong> pts
                </p>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div className="rounded-2xl border border-[#E9EBEA] p-4 space-y-1.5">
                <p className="font-semibold text-zinc-900">Details &amp; Schedule Rules</p>
                <p className="text-zinc-600">Phone: {employee.phone ?? "—"}</p>
                <p className="text-zinc-600">
                  Joining Date: {employee.joiningDate ? employee.joiningDate.slice(0, 10) : "—"}
                </p>
                <p className="text-zinc-600">
                  Weekly Off: {WEEKLY_OFF_MODE_LABELS[employee.weeklyOffMode]} (
                  {employee.weeklyOffCount}/wk ·{" "}
                  {employee.preferredOffDays.map((d) => DAY_NAMES[d]).join(", ") || "Flex"})
                </p>
              </div>

              <div className="rounded-2xl border border-[#E9EBEA] p-4 space-y-2">
                <p className="font-semibold text-zinc-900">Process Qualifications</p>
                <div className="flex flex-wrap gap-1.5">
                  {employee.skills.map((s) => (
                    <span
                      key={s.processId}
                      className="rounded-full bg-[#F5F6F5] border border-[#E9EBEA] px-2.5 py-0.5 text-[11px] font-medium text-zinc-800"
                    >
                      {s.process.code} ({s.proficiency})
                    </span>
                  ))}
                </div>
                {fairnessScore && (
                  <div className="pt-2 border-t border-[#E9EBEA] flex items-center gap-2 text-xs text-zinc-700">
                    <Award className="h-4 w-4 text-[#065F46]" />
                    <span>
                      Fairness Score: <strong>{fairnessScore.fairnessScore}/100</strong> ·{" "}
                      {fairnessScore.weeklyOffsCount} WOs · {fairnessScore.totalDaysWorked} W
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Validated Brand Allocation */}
            {isManager && (
              <form
                onSubmit={handleAllocate}
                className="rounded-2xl border border-[#E9EBEA] p-4 space-y-3"
              >
                <p className="text-xs font-semibold text-zinc-900">
                  Allocate Brand-Process (Validated Capacity &amp; Skill Check)
                </p>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={allocBpId}
                    onChange={(e) => setAllocBpId(e.target.value)}
                    className="flex-1 min-w-[200px] rounded-xl border border-[#E9EBEA] px-3 py-2 text-xs bg-white"
                  >
                    <option value="">
                      Select qualified brand-process ({eligibleBpOptions.length} eligible)...
                    </option>
                    {eligibleBpOptions.map((bp) => (
                      <option key={bp.id} value={bp.id}>
                        {bp.brandName} · {bp.processCode} (Weight {bp.workloadWeight})
                      </option>
                    ))}
                  </select>
                  <select
                    value={allocType}
                    onChange={(e) =>
                      setAllocType(e.target.value as "PRIMARY" | "BACKUP")
                    }
                    className="rounded-xl border border-[#E9EBEA] px-3 py-2 text-xs bg-white"
                  >
                    <option value="PRIMARY">Primary</option>
                    <option value="BACKUP">Backup</option>
                  </select>
                  <button
                    type="submit"
                    disabled={!allocBpId || allocBusy}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#111111] px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#55D99A]" />
                    Allocate
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* TAB 2: Assigned Brands & Active Tasks */}
        {tab === "work" && (
          <div className="space-y-4 text-xs">
            <div>
              <h3 className="font-semibold text-zinc-900 mb-2">
                Assigned Brands &amp; Processes ({employee.assignments.length})
              </h3>
              {employee.assignments.length === 0 ? (
                <p className="text-zinc-500">No brand processes assigned yet.</p>
              ) : (
                <div className="space-y-2">
                  {employee.assignments.map((a, i) => (
                    <div
                      key={`${a.brandProcess.id}-${i}`}
                      className="flex items-center justify-between rounded-xl border border-[#E9EBEA] px-3.5 py-2.5"
                    >
                      <span className="font-medium text-zinc-900">
                        {a.brandProcess.brand.name} · {a.brandProcess.process.code}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          a.assignmentType === "PRIMARY"
                            ? "bg-[#55D99A]/20 text-[#065F46]"
                            : "bg-[#B9A0F5]/20 text-[#4C1D95]"
                        }`}
                      >
                        {a.assignmentType} (w={a.brandProcess.workloadWeight})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="font-semibold text-zinc-900 mb-2">
                Current Active Tasks ({employee.taskAssignments?.length ?? 0})
              </h3>
              {(employee.taskAssignments ?? []).length === 0 ? (
                <p className="text-zinc-500">No active tasks currently assigned.</p>
              ) : (
                <div className="space-y-2">
                  {employee.taskAssignments?.map(({ task }) => (
                    <div
                      key={task.id}
                      className="flex items-center justify-between rounded-xl bg-[#F5F6F5] px-3.5 py-2.5"
                    >
                      <span className="font-medium text-zinc-900">{task.title}</span>
                      <span className="text-zinc-600">
                        {task.priority} · {task.status.replaceAll("_", " ")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: Attendance & Leave History */}
        {tab === "history" && (
          <div className="space-y-4 text-xs">
            <div>
              <h3 className="font-semibold text-zinc-900 mb-2 inline-flex items-center gap-1.5">
                <ClipboardCheck className="h-4 w-4 text-zinc-500" />
                Recent Attendance Records ({attendance.length})
              </h3>
              {attendance.length === 0 ? (
                <p className="text-zinc-500">No attendance check-ins recorded this month.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {attendance.slice(0, 10).map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between rounded-xl border border-[#E9EBEA] px-3 py-2"
                    >
                      <span className="font-medium text-zinc-800">{r.date.slice(0, 10)}</span>
                      <span className="rounded-full bg-[#55D99A]/20 px-2 py-0.5 font-semibold text-[#065F46]">
                        {r.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="font-semibold text-zinc-900 mb-2 inline-flex items-center gap-1.5">
                <CalendarOff className="h-4 w-4 text-zinc-500" />
                Leave History ({leaves.length})
              </h3>
              {leaves.length === 0 ? (
                <p className="text-zinc-500">No leave requests on record.</p>
              ) : (
                <div className="space-y-2">
                  {leaves.map((l) => (
                    <div
                      key={l.id}
                      className="flex items-center justify-between rounded-xl bg-[#F5F6F5] px-3.5 py-2"
                    >
                      <span>
                        {l.startDate.slice(0, 10)} → {l.endDate.slice(0, 10)} ({l.leaveType})
                      </span>
                      <span className="font-semibold text-zinc-800">{l.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: Private Manager-to-Employee Feedback */}
        {tab === "feedback" && (
          <div className="space-y-4">
            {isManager && (
              <form
                onSubmit={handleSubmitFeedback}
                className="rounded-2xl border border-[#E9EBEA] bg-[#F5F6F5]/60 p-4 space-y-3"
              >
                <p className="text-xs font-semibold text-zinc-900">
                  Add Private Manager Feedback (Visible only to Manager &amp; {employee.name})
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    required
                    value={fbTitle}
                    onChange={(e) => setFbTitle(e.target.value)}
                    placeholder="Feedback title..."
                    className="rounded-xl border border-[#E9EBEA] bg-white px-3 py-2 text-xs"
                  />
                  <select
                    value={fbCategory}
                    onChange={(e) =>
                      setFbCategory(e.target.value as FeedbackCategory)
                    }
                    className="rounded-xl border border-[#E9EBEA] bg-white px-3 py-2 text-xs"
                  >
                    <option value="WORK_QUALITY">Work Quality</option>
                    <option value="TIMELINESS">Timeliness</option>
                    <option value="COMMUNICATION">Communication</option>
                    <option value="OWNERSHIP">Ownership</option>
                    <option value="TEAMWORK">Teamwork</option>
                    <option value="IMPROVEMENT_REQUIRED">Improvement Required</option>
                    <option value="APPRECIATION">Appreciation</option>
                  </select>
                </div>
                <textarea
                  required
                  rows={2}
                  value={fbDesc}
                  onChange={(e) => setFbDesc(e.target.value)}
                  placeholder="Write constructive feedback..."
                  className="w-full rounded-xl border border-[#E9EBEA] bg-white px-3 py-2 text-xs"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <label className="text-zinc-600">Date:</label>
                    <input
                      type="date"
                      value={fbDate}
                      onChange={(e) => setFbDate(e.target.value)}
                      className="rounded-lg border border-[#E9EBEA] bg-white px-2 py-1 text-xs"
                    />
                    <label className="text-zinc-600 ml-2">Rating:</label>
                    <select
                      value={fbRating}
                      onChange={(e) => setFbRating(e.target.value)}
                      className="rounded-lg border border-[#E9EBEA] bg-white px-2 py-1 text-xs"
                    >
                      <option value="5">5 / 5</option>
                      <option value="4">4 / 5</option>
                      <option value="3">3 / 5</option>
                      <option value="2">2 / 5</option>
                      <option value="1">1 / 5</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={fbBusy}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#55D99A]" />
                    {fbBusy ? "Saving..." : "Submit Feedback"}
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2.5">
              {feedbacks.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500">
                  No feedback history for {employee.name} yet.
                </p>
              ) : (
                feedbacks.map((fb) => (
                  <div
                    key={fb.id}
                    className="rounded-2xl border border-[#E9EBEA] p-4 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-zinc-900">{fb.title}</p>
                      <span className="rounded-full bg-[#B9A0F5]/20 px-2 py-0.5 text-[10px] font-semibold text-[#4C1D95]">
                        {fb.category.replaceAll("_", " ")}
                      </span>
                    </div>
                    <p className="text-zinc-700 leading-relaxed">{fb.description}</p>
                    <p className="text-[11px] text-zinc-400">
                      {fb.authorName} · {fb.feedbackDate.slice(0, 10)}
                      {fb.rating ? ` · ★ ${fb.rating}/5` : ""}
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
