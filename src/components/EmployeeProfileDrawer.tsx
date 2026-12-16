"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Pencil,
  Trash2,
  Plus,
  CalendarOff,
  Award,
} from "lucide-react";
import { CollapsibleSection, SidePanel } from "@/components/SidePanel";
import type { BandwidthResult } from "@/lib/workforce";
import { DAY_NAMES, WEEKLY_OFF_MODE_LABELS } from "@/lib/types";
import { fetchJsonCached, invalidateCacheDomains } from "@/lib/clientCache";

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
}

interface LeaveItem {
  id: string;
  startDate: string;
  endDate: string;
  leaveType: string;
  status: string;
  reason: string | null;
}

interface BrandProcessOption {
  id: string;
  brandId: string;
  brandName: string;
  processCode: string;
  processId: string;
  workloadWeight: number;
}

type DrawerTab = "overview" | "skills" | "brands" | "leave";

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
  void defaultTab;
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);
  const [bpOptions, setBpOptions] = useState<BrandProcessOption[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const [allocBpId, setAllocBpId] = useState("");
  const [allocType, setAllocType] = useState<"PRIMARY" | "BACKUP">("PRIMARY");
  const [allocBusy, setAllocBusy] = useState(false);

  const loadDrawerDetails = useCallback(async (forceRefresh = false) => {
    if (!employee) return;
    try {
      const [allLeaves, brands] = await Promise.all([
        fetchJsonCached<LeaveItem[]>(`/api/leaves?employeeId=${employee.id}`, {
          key: `leaves:emp:${employee.id}`,
          staleAfterMs: 30_000,
          forceRefresh,
        }).catch(() => []),
        fetchJsonCached<
          Array<{
            id: string;
            name: string;
            brandProcesses?: Array<{
              id: string;
              processId: string;
              workloadWeight: number;
              process: { code: string };
            }>;
          }>
        >("/api/brands?viewerRole=Manager", {
          key: "brands:manager",
          staleAfterMs: 30_000,
          forceRefresh,
        }).catch(() => []),
      ]);
      if (Array.isArray(allLeaves)) {
        setLeaves(allLeaves);
      }
      if (Array.isArray(brands)) {
        const opts: BrandProcessOption[] = [];
        for (const b of brands) {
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
      }
    } catch {
      // ignore
    }
  }, [employee]);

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
  const backupCount =
    bw?.backupCount ??
    employee.assignments.filter((a) => a.assignmentType === "BACKUP").length;
  const skilledProcessIds = new Set(employee.skills.map((s) => s.processId));
  const assignedBpIds = new Set(employee.assignments.map((a) => a.brandProcess.id));
  const eligibleBpOptions = bpOptions.filter(
    (bp) => skilledProcessIds.has(bp.processId) && !assignedBpIds.has(bp.id)
  );
  const alreadyAssignedBpOptions = bpOptions.filter(
    (bp) => skilledProcessIds.has(bp.processId) && assignedBpIds.has(bp.id)
  );
  const selectedBpOption = bpOptions.find((bp) => bp.id === allocBpId);
  const wouldExceedLimit = Boolean(
    allocType === "PRIMARY" &&
      bw &&
      selectedBpOption &&
      bw.activeWorkload + selectedBpOption.workloadWeight > bw.dailyWorkloadLimit
  );

  const handleAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocBpId) return;
    if (wouldExceedLimit && bw && selectedBpOption) {
      const proceed = confirm(
        `Warning: ${employee.name}'s Working load is already ${bw.activeWorkload}/${bw.dailyWorkloadLimit}. Adding ${selectedBpOption.brandName} (${selectedBpOption.processCode}) as Primary (+${selectedBpOption.workloadWeight}) exceeds their daily limit. Continue anyway?`
      );
      if (!proceed) return;
    }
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
        invalidateCacheDomains([
          "employees",
          "brands",
          "bandwidth",
          "roster",
          "overview",
          "insights",
          "suggestions",
        ]);
        onDataChanged();
        await loadDrawerDetails(true);
      }
    } finally {
      setAllocBusy(false);
    }
  };

  if (!employee) return null;

  const uniqueBrandsCount = new Set(
    employee.assignments.map((a) => a.brandProcess.brand.id)
  ).size;

  return (
    <SidePanel
      title={employee.name}
      subtitle={`${employee.roleTitle} · ${employee.pod?.name ?? "No Pod"} · ${employee.email}`}
      badges={
        <>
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
        </>
      }
      headerExtra={
        isManager ? (
          <button
            type="button"
            onClick={() => onDelete(employee)}
            aria-label="Remove team member"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--status-gap)]/30 text-[var(--status-gap-text)] hover:bg-[var(--status-gap-bg)]"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        ) : undefined
      }
      summaryFacts={[
        {
          label: "Working load",
          value: bw ? `${bw.activeWorkload} of ${bw.dailyWorkloadLimit}` : "—",
        },
        {
          label: "Backup for",
          value: `${backupCount} ${backupCount === 1 ? "process" : "processes"}`,
        },
        {
          label: "Fairness score",
          value: fairnessScore ? `${fairnessScore.fairnessScore} / 100` : "—",
        },
      ]}
      onClose={onClose}
      secondaryFooter={
        <button
          type="button"
          onClick={onClose}
          className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-[14px] font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
        >
          Close
        </button>
      }
      primaryFooter={
        isManager ? (
          <button
            type="button"
            onClick={() => onEdit(employee)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-5 py-2.5 text-[14px] font-bold text-[var(--accent-primary-text)] hover:opacity-90"
          >
            <Pencil className="h-4 w-4" />
            Edit details
          </button>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[var(--accent-primary)] px-5 py-2.5 text-[14px] font-bold text-[var(--accent-primary-text)]"
          >
            Done
          </button>
        )
      }
    >
      {statusMsg && (
        <div
          className={`rounded-2xl border px-4 py-3 text-[15px] font-medium ${
            statusMsg.type === "ok"
              ? "border-emerald-200 bg-[var(--status-covered-bg)] text-[var(--status-covered-text)]"
              : "border-red-200 bg-[var(--status-gap-bg)] text-[var(--status-gap-text)]"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* 1. OVERVIEW */}
      <CollapsibleSection title="Overview" defaultOpen>
        {bw && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[15px]">
              <span className="font-semibold text-[var(--text-main)]">
                Current availability
              </span>
              <span
                className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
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
            <p className="text-[14px] text-zinc-600">
              Working load: <strong>{bw.activeWorkload}</strong> of{" "}
              <strong>{bw.dailyWorkloadLimit}</strong> · Remaining:{" "}
              <strong>{bw.remainingBandwidth}</strong> · Backup for:{" "}
              <strong>{backupCount}</strong>{" "}
              {backupCount === 1 ? "process" : "processes"}
            </p>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 text-[14px] pt-2">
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
                <Award className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  Fairness score: <strong>{fairnessScore.fairnessScore}/100</strong> (
                  {fairnessScore.weeklyOffsCount} days off ·{" "}
                  {fairnessScore.totalDaysWorked} working days)
                </span>
              </div>
            )}
          </div>
        </div>
      </CollapsibleSection>

      {/* 2. BRANDS & PROCESSES */}
      <CollapsibleSection
        title="Processes & brand assignments"
        badge={`${uniqueBrandsCount} brands`}
        defaultOpen={false}
      >
        {isManager && (
          <form
            onSubmit={handleAllocate}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-page)]/60 p-4 space-y-3"
          >
            <p className="font-bold text-zinc-900 text-[15px]">
              Assign to a brand (capacity checked)
            </p>
            <div className="flex flex-wrap gap-2">
              <select
                value={allocBpId}
                onChange={(e) => setAllocBpId(e.target.value)}
                className="flex-1 min-w-[200px] rounded-full border border-[var(--border-subtle)] bg-white px-3.5 py-2 text-[14px]"
              >
                <option value="">
                  Choose qualified brand ({eligibleBpOptions.length} open)...
                </option>
                {eligibleBpOptions.map((bp) => (
                  <option key={bp.id} value={bp.id}>
                    {bp.brandName} · {bp.processCode} (+{bp.workloadWeight} load)
                  </option>
                ))}
              </select>
              <select
                value={allocType}
                onChange={(e) =>
                  setAllocType(e.target.value as "PRIMARY" | "BACKUP")
                }
                className="rounded-full border border-[var(--border-subtle)] bg-white px-3.5 py-2 text-[14px]"
              >
                <option value="PRIMARY">Primary</option>
                <option value="BACKUP">Backup</option>
              </select>
              <button
                type="submit"
                disabled={!allocBpId || allocBusy}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                Assign
              </button>
            </div>
            {wouldExceedLimit && bw && selectedBpOption && (
              <p className="text-[13px] font-semibold text-[var(--status-risk-text)]">
                Heads up: Primary assignment would push Working load to{" "}
                {bw.activeWorkload + selectedBpOption.workloadWeight}/{bw.dailyWorkloadLimit} (over limit). Switch to Backup or pick another person.
              </p>
            )}
            {alreadyAssignedBpOptions.length > 0 && (
              <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                <span className="font-semibold">Already assigned:</span>
                {alreadyAssignedBpOptions.slice(0, 6).map((bp) => (
                  <span
                    key={bp.id}
                    className="rounded-full bg-[var(--priority-low-bg)] border border-[var(--priority-low-border)] px-2.5 py-0.5"
                  >
                    {bp.brandName} · {bp.processCode}
                  </span>
                ))}
              </div>
            )}
          </form>
        )}

        {employee.assignments.length === 0 ? (
          <p className="text-zinc-500 text-[15px]">Not assigned to any brands yet.</p>
        ) : (
          <div className="space-y-2">
            {employee.assignments.map((a, i) => (
              <div
                key={`${a.brandProcess.id}-${i}`}
                className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] px-4 py-3 text-[15px]"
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
                  {a.assignmentType === "PRIMARY" ? "Primary" : "Backup"} (load{" "}
                  {a.brandProcess.workloadWeight})
                </span>
              </div>
            ))}
          </div>
        )}
      </CollapsibleSection>

      {/* 3. SKILLS */}
      <CollapsibleSection
        title="Trained skills"
        badge={employee.skills.length}
        defaultOpen={false}
      >
        <p className="text-[14px] text-zinc-600">
          {employee.name} can only be assigned to brands running these processes.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {employee.skills.map((s) => (
            <div
              key={s.processId}
              className="flex items-center justify-between rounded-xl bg-[var(--bg-page)] px-3.5 py-2.5 text-[15px]"
            >
              <div>
                <p className="font-bold text-zinc-900">{s.process.name}</p>
                <p className="text-xs text-zinc-500">{s.process.code}</p>
              </div>
              <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-main)]">
                {s.proficiency === "LEAD"
                  ? "Lead"
                  : s.proficiency === "EXPERT"
                  ? "Expert"
                  : "Trained"}
              </span>
            </div>
          ))}
        </div>
      </CollapsibleSection>

      {/* 4. LEAVE REQUESTS */}
      <CollapsibleSection
        title="Leave history"
        badge={leaves.length}
        defaultOpen={false}
      >
        {leaves.length === 0 ? (
          <p className="py-4 text-center text-[15px] text-zinc-500">
            No leave requests on file.
          </p>
        ) : (
          <div className="space-y-2">
            {leaves.map((l) => (
              <div
                key={l.id}
                className="flex items-center justify-between rounded-xl bg-[var(--bg-page)] px-3.5 py-2.5 text-[14px]"
              >
                <div>
                  <span className="font-semibold text-zinc-900 inline-flex items-center gap-1.5">
                    <CalendarOff className="h-4 w-4 text-zinc-500" />
                    {l.startDate.slice(0, 10)} → {l.endDate.slice(0, 10)}
                  </span>
                  <span className="ml-2 text-zinc-500">({l.leaveType})</span>
                  {l.reason && <p className="text-zinc-500 mt-0.5">{l.reason}</p>}
                </div>
                <span className="font-bold text-zinc-800">{l.status}</span>
              </div>
            ))}
          </div>
        )}
      </CollapsibleSection>
    </SidePanel>
  );
}
