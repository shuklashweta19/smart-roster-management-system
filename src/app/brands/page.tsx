"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Search,
  Store,
  Globe,
  X,
  Trash2,
  AlertTriangle,
  Calendar,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { HandoverCard } from "@/components/HandoverCard";
import { AddBrandWizard } from "@/components/AddBrandWizard";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { CALENDAR_TYPE_LABELS } from "@/lib/types";
import { formatDateISO } from "@/lib/validators";
import {
  BRAND_STATUS_HUMAN_LABELS,
  PRIORITY_HUMAN_LABELS,
} from "@/lib/workforce";
import type { BrandWorkStatus, TaskPriority } from "@prisma/client";

interface PodOption {
  id: string;
  name: string;
}

interface ProcessOption {
  id: string;
  code: string;
  name: string;
  defaultWorkloadWeight: number;
}

interface BandwidthPerson {
  id: string;
  name: string;
  employeeCode: string | null;
  isActive: boolean;
  onApprovedLeave: boolean;
  activeWorkload: number;
  dailyWorkloadLimit: number;
  remainingBandwidth: number;
  availablePercent: number;
  isFreeToAssign: boolean;
  skills: Array<{ processId: string }>;
}

interface BrandProcessItem {
  id: string;
  processId: string;
  calendarType: "DAYS_365" | "DAILY_EXCEPT_HOLIDAYS" | "OFF_SUNDAYS_AND_HOLIDAYS";
  minStaff: number;
  workloadWeight: number;
  isActive: boolean;
  process: { id: string; code: string; name: string };
  overrides: Array<{
    id: string;
    date: string;
    isOpen: boolean;
    minStaffOverride: number | null;
    reason: string | null;
  }>;
  assignments: Array<{
    id: string;
    employeeId: string;
    assignmentType: "PRIMARY" | "BACKUP";
    priority: number;
    employee: { id: string; name: string; employeeCode: string | null; podId: string | null };
  }>;
}

interface BrandItem {
  id: string;
  name: string;
  websiteUrl: string | null;
  description: string | null;
  podId: string | null;
  pod: { id: string; name: string } | null;
  isActive: boolean;
  priority: TaskPriority;
  manualStatus: BrandWorkStatus | null;
  computedStatus: BrandWorkStatus;
  ongoingTasksCount: number;
  pendingTasksCount: number;
  completedTasksCount: number;
  urgentTasksCount: number;
  totalWorkloadWeight: number;
  contactName: string | null;
  contactChannel: string | null;
  handoverTasks: string | null;
  pendingItems: string | null;
  notes: string | null;
  brandProcesses: BrandProcessItem[];
}

const PRIORITY_STYLE: Record<TaskPriority, string> = {
  URGENT:
    "bg-[var(--priority-urgent-bg)] text-[var(--priority-urgent-text)] border-[var(--priority-urgent-border)]",
  HIGH:
    "bg-[var(--priority-high-bg)] text-[var(--priority-high-text)] border-[var(--priority-high-border)]",
  MEDIUM:
    "bg-[var(--priority-normal-bg)] text-[var(--priority-normal-text)] border-[var(--priority-normal-border)]",
  LOW:
    "bg-[var(--priority-low-bg)] text-[var(--priority-low-text)] border-[var(--priority-low-border)]",
};

const WORK_STATUS_STYLE: Record<BrandWorkStatus, string> = {
  ONGOING: "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)] border-[var(--status-covered)]/30",
  NOT_STARTED: "bg-[var(--priority-low-bg)] text-[var(--priority-low-text)] border-[var(--priority-low-border)]",
  ON_HOLD: "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)] border-[var(--status-risk)]/30",
  COMPLETED: "bg-[var(--accent-soft)] text-[var(--text-main)] border-[var(--border-subtle)]",
  INACTIVE: "bg-[var(--status-gap-bg)] text-[var(--status-gap-text)] border-[var(--status-gap)]/30",
};

const PRIORITY_RANK: Record<TaskPriority, number> = {
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

function buildBrandSummaryLine(b: BrandItem): string {
  const parts: string[] = [];
  if (b.ongoingTasksCount > 0) parts.push(`${b.ongoingTasksCount} task(s) in progress`);
  if (b.urgentTasksCount > 0) parts.push(`${b.urgentTasksCount} urgent task(s)`);
  if (parts.length === 0 && b.pendingTasksCount > 0) {
    parts.push(`${b.pendingTasksCount} task(s) waiting to start`);
  }
  if (parts.length === 0 && b.completedTasksCount > 0) {
    parts.push(`${b.completedTasksCount} completed task(s)`);
  }
  if (parts.length === 0) {
    if (b.priority === "URGENT" || b.priority === "HIGH") {
      return `No tasks yet · ${PRIORITY_HUMAN_LABELS[b.priority]} SLA tier`;
    }
    return "No tasks added yet";
  }
  return parts.join(", ");
}

export default function BrandsPage() {
  const { viewMode, selectedEmployeeId } = useViewMode();
  const [brands, setBrands] = useState<BrandItem[]>([]);
  const [pods, setPods] = useState<PodOption[]>([]);
  const [processes, setProcesses] = useState<ProcessOption[]>([]);
  const [bandwidthList, setBandwidthList] = useState<BandwidthPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Filters & Sort
  const [search, setSearch] = useState("");
  const [podFilter, setPodFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<"active_first" | "priority" | "name">(
    "active_first"
  );
  const [riskOnly, setRiskOnly] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [selectedBrand, setSelectedBrand] = useState<BrandItem | null>(null);

  const [assignTypeByBp, setAssignTypeByBp] = useState<
    Record<string, "PRIMARY" | "BACKUP">
  >({});
  const [overrideDate, setOverrideDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [overrideOpen, setOverrideOpen] = useState(true);
  const [overrideMinStaff, setOverrideMinStaff] = useState("2");
  const [overrideReason, setOverrideReason] = useState("Campaign day");
  const [overrideBpId, setOverrideBpId] = useState<string>("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const brandParams = new URLSearchParams();
      if (viewMode === "EMPLOYEE") {
        if (!selectedEmployeeId) {
          setBrands([]);
          return;
        }
        brandParams.set("viewerRole", "Employee");
        brandParams.set("viewerEmployeeId", selectedEmployeeId);
      } else {
        brandParams.set("viewerRole", "Manager");
      }

      const [bRes, pRes, prRes, bwRes] = await Promise.all([
        fetch(`/api/brands?${brandParams.toString()}`),
        fetch("/api/pods"),
        fetch("/api/processes"),
        viewMode === "MANAGER" ? fetch("/api/bandwidth") : Promise.resolve(null),
      ]);
      if (bRes.ok) {
        const list: BrandItem[] = await bRes.json();
        setBrands(list);
        setSelectedBrand((prev) =>
          prev ? list.find((x) => x.id === prev.id) ?? null : null
        );
      }
      if (pRes.ok) setPods(await pRes.json());
      if (prRes.ok) setProcesses(await prRes.json());
      if (bwRes && bwRes.ok) {
        const bwJson = await bwRes.json();
        setBandwidthList(bwJson.employees ?? []);
      } else if (viewMode === "EMPLOYEE") {
        setBandwidthList([]);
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
        if (sp.get("action") === "new" && viewMode === "MANAGER") {
          setWizardOpen(true);
        }
        if (sp.get("risk") === "1") {
          setRiskOnly(true);
        }
      }
    }, 0);
    return () => clearTimeout(t);
  }, [viewMode]);

  const filteredBrands = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = brands.filter((b) => {
      if (podFilter !== "ALL" && b.podId !== podFilter) return false;
      if (statusFilter !== "ALL" && b.computedStatus !== statusFilter) return false;
      if (priorityFilter !== "ALL" && b.priority !== priorityFilter) return false;
      const missingBackup = b.brandProcesses.some(
        (bp) => bp.isActive && !bp.assignments.some((a) => a.assignmentType === "BACKUP")
      );
      if (riskOnly && !missingBackup) return false;
      if (q) {
        const hay = [
          b.name,
          b.websiteUrl ?? "",
          b.pod?.name ?? "",
          b.contactName ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === "active_first") {
        const aHasActive = a.ongoingTasksCount > 0 || a.urgentTasksCount > 0 ? 0 : 1;
        const bHasActive = b.ongoingTasksCount > 0 || b.urgentTasksCount > 0 ? 0 : 1;
        if (aHasActive !== bHasActive) return aHasActive - bHasActive;
        const diff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (diff !== 0) return diff;
      } else if (sortBy === "priority") {
        const diff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (diff !== 0) return diff;
      }
      return a.name.localeCompare(b.name);
    });
  }, [brands, search, podFilter, statusFilter, priorityFilter, sortBy, riskOnly]);

  const handlePatchBrand = async (
    brandId: string,
    payload: { manualStatus?: string | null; priority?: TaskPriority }
  ) => {
    const res = await fetch(`/api/brands/${brandId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setMessage({ type: "ok", text: "Brand updated." });
      await loadAll();
    }
  };

  const handleUpdateBp = async (
    bpId: string,
    payload: { calendarType?: string; minStaff?: number; isActive?: boolean }
  ) => {
    const res = await fetch(`/api/brand-processes/${bpId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: json.error ?? "Could not update process rule." });
    } else {
      await loadAll();
    }
  };

  const handleOneClickAssign = async (
    bpId: string,
    employeeId: string,
    assignmentType: "PRIMARY" | "BACKUP"
  ) => {
    setMessage(null);
    const res = await fetch("/api/bandwidth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brandProcessId: bpId,
        employeeId,
        assignmentType,
        actorRole: "Manager",
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: json.error ?? "Could not assign person." });
    } else {
      setMessage({ type: "ok", text: "Person assigned and capacity checked." });
      await loadAll();
    }
  };

  const handleRemoveAssignment = async (assignmentId: string) => {
    const res = await fetch(`/api/assignments?id=${encodeURIComponent(assignmentId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await loadAll();
    }
  };

  const handleAddOverride = async (bpId: string) => {
    const res = await fetch(`/api/brand-processes/${bpId}/overrides`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: overrideDate,
        isOpen: overrideOpen,
        minStaffOverride: overrideOpen ? Number(overrideMinStaff) || 1 : null,
        reason: overrideReason,
      }),
    });
    if (res.ok) {
      setOverrideBpId("");
      await loadAll();
    }
  };

  const handleDeleteBrand = async (b: BrandItem) => {
    if (!confirm(`Remove "${b.name}"?`)) return;
    const res = await fetch(`/api/brands/${b.id}`, { method: "DELETE" });
    if (res.ok) {
      setSelectedBrand(null);
      setMessage({ type: "ok", text: `Removed ${b.name}.` });
      await loadAll();
    }
  };

  return (
    <div className="space-y-6">
      <PageHeaderConfig
        title="Brands"
        subtitle={
          viewMode === "MANAGER"
            ? "Account priorities, live work status, backup coverage and one-click assignment."
            : "Your assigned brands, active processes and handover notes."
        }
        helpAnchor="brands"
        actions={
          viewMode === "MANAGER" ? (
            <button
              type="button"
              onClick={() => setWizardOpen(true)}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              Add brand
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

      {/* Search, Status Chips & More Options */}
      <section className="surface-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search brand name, website or pod..."
              aria-label="Search brands"
              className="w-full rounded-full border border-[var(--border-subtle)] bg-[var(--accent-soft)]/50 py-2 pl-10 pr-9 text-[15px] text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:bg-[var(--bg-card-solid)] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear brand search"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[var(--text-muted)] hover:bg-[var(--accent-soft)]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowMoreOptions((m) => !m)}
            className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-4 py-2 text-[13px] font-semibold text-[var(--text-main)] hover:bg-[var(--accent-soft)]"
          >
            {showMoreOptions ? "Fewer options" : "More options"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "ALL", label: "All brands" },
            { id: "ONGOING", label: "Work in progress" },
            { id: "NOT_STARTED", label: "Not started" },
            { id: "ON_HOLD", label: "On hold" },
            { id: "COMPLETED", label: "Completed" },
          ].map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`min-h-[40px] rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors ${
                statusFilter === st.id
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              {st.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setRiskOnly((r) => !r)}
            className={`ml-auto min-h-[40px] inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-[13px] font-semibold ${
              riskOnly
                ? "border-[var(--status-risk)]/40 bg-[var(--status-risk-bg)] text-[var(--status-risk-text)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-card-solid)] text-[var(--text-muted)] hover:bg-[var(--accent-soft)]"
            }`}
          >
            <AlertTriangle className="h-4 w-4" />
            At-risk brands
          </button>
        </div>

        {showMoreOptions && (
          <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-3">
            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-2 text-[13px] font-semibold text-[var(--text-main)]"
            >
              <option value="ALL">All priorities</option>
              <option value="URGENT">Urgent</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Normal</option>
              <option value="LOW">Low</option>
            </select>

            <select
              aria-label="Sort brands"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as "active_first" | "priority" | "name")
              }
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-2 text-[13px] font-semibold text-[var(--text-main)]"
            >
              <option value="active_first">Sort: Active work first</option>
              <option value="priority">Sort: Priority tier first</option>
              <option value="name">Sort: A to Z</option>
            </select>

            {viewMode === "MANAGER" && (
              <select
                aria-label="Filter by pod"
                value={podFilter}
                onChange={(e) => setPodFilter(e.target.value)}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-2 text-[13px] font-semibold text-[var(--text-main)]"
              >
                <option value="ALL">All pods</option>
                {pods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </section>

      {/* Brand Cards */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="surface-card h-52 animate-pulse"
            />
          ))}
        </div>
      ) : filteredBrands.length === 0 ? (
        <div className="surface-card p-12 text-center space-y-2">
          <Store className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
          <p className="text-sm font-medium text-[var(--text-main)]">No brands match these filters</p>
          <p className="text-xs text-[var(--text-muted)]">
            Clear your search or add a new brand using the button above.
          </p>
        </div>
      ) : (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredBrands.map((brand) => {
            const staffMap = new Map<string, string>();
            for (const bp of brand.brandProcesses) {
              for (const a of bp.assignments) {
                staffMap.set(a.employeeId, a.employee.name);
              }
            }
            const assignedPeople = Array.from(staffMap.values());
            const activeBps = brand.brandProcesses.filter((bp) => bp.isActive);
            const coveredBps = activeBps.filter((bp) =>
              bp.assignments.some((a) => a.assignmentType === "PRIMARY")
            ).length;
            const backedUpBps = activeBps.filter((bp) =>
              bp.assignments.some((a) => a.assignmentType === "BACKUP")
            ).length;
            const coveragePct =
              activeBps.length > 0
                ? Math.round((coveredBps / activeBps.length) * 100)
                : 100;
            const missingBackup = activeBps.some(
              (bp) => !bp.assignments.some((a) => a.assignmentType === "BACKUP")
            );
            const singlePersonRisk = assignedPeople.length <= 1 && missingBackup;
            const stripColor =
              assignedPeople.length === 0 || coveredBps < activeBps.length
                ? "bg-[var(--status-gap)]"
                : missingBackup
                  ? "bg-[var(--status-risk)]"
                  : "bg-[var(--status-covered)]";

            const initials = brand.name
              .split(" ")
              .map((w) => w[0])
              .join("")
              .slice(0, 2)
              .toUpperCase();

            return (
              <button
                key={brand.id}
                type="button"
                onClick={() => setSelectedBrand(brand)}
                className="surface-card overflow-hidden text-left hover:shadow-md transition-all flex flex-col"
              >
                {/* Coloured Top Strip */}
                <div className={`h-1.5 w-full ${stripColor}`} />

                <div className="p-5 space-y-4 flex-1 flex flex-col justify-between w-full">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--bg-dark)] text-xs font-bold text-[var(--accent-primary)]">
                          {initials}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--text-main)]">
                            {brand.name}
                          </p>
                          <p className="truncate text-xs text-[var(--text-muted)]">
                            {brand.pod?.name ?? "No pod"} · {activeBps.length} active process(es)
                          </p>
                        </div>
                      </div>
                      <span
                        title="Account priority tier (separate from live task work status)"
                        className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          PRIORITY_STYLE[brand.priority]
                        }`}
                      >
                        Priority: {PRIORITY_HUMAN_LABELS[brand.priority]}
                      </span>
                    </div>

                    {/* Work Status & 1-Line Task Summary */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        title="Live work status calculated from brand tasks"
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          WORK_STATUS_STYLE[brand.computedStatus]
                        }`}
                      >
                        Status: {BRAND_STATUS_HUMAN_LABELS[brand.computedStatus]}
                      </span>
                      <span className="text-xs text-[var(--text-muted)]">
                        {buildBrandSummaryLine(brand)}
                      </span>
                    </div>

                    {/* Separate Days Covered & Backup Lines (No Contradiction) */}
                    <div className="space-y-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[var(--text-muted)]">Days covered</span>
                          <span className="font-semibold text-[var(--text-main)]">
                            {activeBps.length === 0
                              ? "No processes"
                              : coveredBps === activeBps.length
                                ? "All required days"
                                : `${coveredBps} of ${activeBps.length} processes`}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--accent-soft)]">
                          <div
                            className={`h-full rounded-full ${
                              assignedPeople.length === 0 || coveredBps < activeBps.length
                                ? "bg-[var(--status-gap)]"
                                : "bg-[var(--status-covered)]"
                            }`}
                            style={{ width: `${coveragePct}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text-muted)]">Backup</span>
                        <span
                          className={`font-semibold ${
                            backedUpBps === 0
                              ? "text-[var(--status-risk-text)]"
                              : "text-[var(--status-covered-text)]"
                          }`}
                        >
                          {backedUpBps === 0
                            ? "No backup person"
                            : backedUpBps === 1
                              ? "1 backup ready"
                              : `${backedUpBps} backups ready`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* People Avatars + Single-Person Risk Warning */}
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--border-subtle)] text-xs">
                    <div className="flex items-center -space-x-2">
                      {assignedPeople.slice(0, 4).map((personName) => {
                        const pInit = personName
                          .split(" ")
                          .map((x) => x[0])
                          .join("")
                          .slice(0, 2)
                          .toUpperCase();
                        return (
                          <span
                            key={personName}
                            title={personName}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-[var(--bg-card-solid)] bg-[var(--accent-soft)] text-xs font-bold text-[var(--text-main)]"
                          >
                            {pInit}
                          </span>
                        );
                      })}
                      {assignedPeople.length > 4 && (
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-[var(--bg-card-solid)] bg-[var(--bg-dark)] text-xs font-bold text-[var(--accent-primary)]">
                          +{assignedPeople.length - 4}
                        </span>
                      )}
                      {assignedPeople.length === 0 && (
                        <span className="text-xs font-medium text-[var(--status-gap)]">
                          Nobody assigned
                        </span>
                      )}
                    </div>

                    {singlePersonRisk ? (
                      <StatusBadge status="at_risk" label="No backup person" />
                    ) : missingBackup ? (
                      <StatusBadge status="at_risk" label="Needs backup" />
                    ) : (
                      <StatusBadge
                        status="covered"
                        label={
                          backedUpBps === 1
                            ? "1 backup ready"
                            : `${backedUpBps} backups ready`
                        }
                      />
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* Brand Detail Drawer */}
      {selectedBrand && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45"
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedBrand.name} details`}
        >
          <div className="w-full max-w-2xl bg-white h-full overflow-y-auto p-6 shadow-2xl border-l border-[var(--border-subtle)] space-y-6">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-zinc-900">
                    {selectedBrand.name}
                  </h2>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      PRIORITY_STYLE[selectedBrand.priority]
                    }`}
                  >
                    Priority: {PRIORITY_HUMAN_LABELS[selectedBrand.priority]}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      WORK_STATUS_STYLE[selectedBrand.computedStatus]
                    }`}
                  >
                    Status: {BRAND_STATUS_HUMAN_LABELS[selectedBrand.computedStatus]}
                  </span>
                </div>
                {selectedBrand.websiteUrl && (
                  <a
                    href={selectedBrand.websiteUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-zinc-600 hover:underline"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    {selectedBrand.websiteUrl}
                  </a>
                )}
              </div>

              <div className="flex items-center gap-2">
                {viewMode === "MANAGER" && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteBrand(selectedBrand)}
                    aria-label="Remove brand"
                    className="rounded-full border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedBrand(null)}
                  aria-label="Close drawer"
                  className="rounded-full p-1.5 text-zinc-400 hover:bg-[var(--bg-page)]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Priority & Manual Status Controls */}
            <div className="rounded-2xl bg-[var(--bg-page)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5 text-zinc-700">
                <p>
                  {buildBrandSummaryLine(selectedBrand)} · Total weight: {selectedBrand.totalWorkloadWeight}u
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Account priority sets importance tier; Work status reflects task progress.
                </p>
              </div>
              {viewMode === "MANAGER" && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                    Priority
                    <select
                      aria-label="Brand priority"
                      value={selectedBrand.priority}
                      onChange={(e) =>
                        void handlePatchBrand(selectedBrand.id, {
                          priority: e.target.value as TaskPriority,
                        })
                      }
                      className="rounded-full border border-[var(--border-subtle)] bg-white px-3 py-1 text-xs font-semibold text-[var(--text-primary)]"
                    >
                      <option value="URGENT">Urgent</option>
                      <option value="HIGH">High</option>
                      <option value="MEDIUM">Normal</option>
                      <option value="LOW">Low</option>
                    </select>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                    Work status
                    <select
                      aria-label="Brand status override"
                      value={selectedBrand.manualStatus ?? "AUTO"}
                      onChange={(e) =>
                        void handlePatchBrand(selectedBrand.id, {
                          manualStatus: e.target.value === "AUTO" ? null : e.target.value,
                        })
                      }
                      className="rounded-full border border-[var(--border-subtle)] bg-white px-3 py-1 text-xs font-semibold text-[var(--text-primary)]"
                    >
                      <option value="AUTO">Auto (from tasks)</option>
                      <option value="ON_HOLD">On hold</option>
                      <option value="COMPLETED">Completed</option>
                      <option value="INACTIVE">Inactive</option>
                    </select>
                  </label>
                </div>
              )}
            </div>

            <HandoverCard
              brand={selectedBrand}
              processesLabel={selectedBrand.brandProcesses
                .filter((bp) => bp.isActive)
                .map((bp) => bp.process.code)
                .join(", ")}
              canEdit={viewMode === "MANAGER"}
              onUpdated={() => void loadAll()}
            />

            {/* Processes + "Free to assign" First One-Click Assign */}
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-zinc-900">
                Processes, backups &amp; free-to-assign people
              </h3>
              {selectedBrand.brandProcesses.map((bp) => {
                const alreadyIds = new Set(bp.assignments.map((a) => a.employeeId));
                const qualified = bandwidthList.filter(
                  (e) =>
                    e.isActive &&
                    e.skills.some((s) => s.processId === bp.processId) &&
                    !alreadyIds.has(e.id)
                );
                const freeFirst = qualified.filter((e) => e.isFreeToAssign);
                const restQualified = qualified.filter((e) => !e.isFreeToAssign);
                const targetType = assignTypeByBp[bp.id] ?? "PRIMARY";

                return (
                  <div
                    key={bp.id}
                    className="rounded-2xl border border-[var(--border-subtle)] p-4 space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-zinc-900">
                          {bp.process.name} ({bp.process.code})
                        </p>
                        <p className="text-zinc-500">
                          Weight {bp.workloadWeight}u · Min {bp.minStaff} person(s)
                        </p>
                      </div>

                      {viewMode === "MANAGER" && (
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`${bp.process.code} schedule rule`}
                            value={bp.calendarType}
                            onChange={(e) =>
                              void handleUpdateBp(bp.id, {
                                calendarType: e.target.value,
                              })
                            }
                            className="rounded-full border border-[var(--border-subtle)] bg-white px-3 py-1.5 text-xs"
                          >
                            {Object.entries(CALENDAR_TYPE_LABELS).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setOverrideBpId((prev) => (prev === bp.id ? "" : bp.id))
                            }
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-3 py-1.5 font-semibold text-zinc-700 hover:bg-[var(--bg-page)]"
                          >
                            <Calendar className="h-3.5 w-3.5" />
                            Special days ({bp.overrides.length})
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Assigned Staff Pills */}
                    <div className="flex flex-wrap gap-2">
                      {bp.assignments.length === 0 ? (
                        <span className="text-red-600 font-semibold">
                          Nobody assigned yet
                        </span>
                      ) : (
                        bp.assignments.map((a) => (
                          <span
                            key={a.id}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold border ${
                              a.assignmentType === "PRIMARY"
                                ? "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)] border-[var(--status-covered)]/30"
                                : "bg-[var(--accent-soft)] text-[var(--text-main)] border-[var(--border-subtle)]"
                            }`}
                          >
                            {a.assignmentType === "PRIMARY" ? "Primary" : "Backup"}:{" "}
                            {a.employee.name}
                            {viewMode === "MANAGER" && (
                              <button
                                type="button"
                                onClick={() => void handleRemoveAssignment(a.id)}
                                aria-label={`Remove ${a.employee.name}`}
                                className="hover:text-red-700"
                              >
                                ×
                              </button>
                            )}
                          </span>
                        ))
                      )}
                    </div>

                    {/* Free to Assign One-Click Pills + Full Qualified List */}
                    {viewMode === "MANAGER" && qualified.length > 0 && (
                      <div className="rounded-xl bg-[var(--bg-page)] p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-zinc-700">
                            Assign as:
                          </span>
                          <div className="inline-flex rounded-full bg-white p-0.5 border border-[var(--border-subtle)]">
                            {(["PRIMARY", "BACKUP"] as const).map((t) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() =>
                                  setAssignTypeByBp((p) => ({ ...p, [bp.id]: t }))
                                }
                                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                  targetType === t
                                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                                    : "text-[var(--text-muted)]"
                                }`}
                              >
                                {t === "PRIMARY" ? "Primary" : "Backup"}
                              </button>
                            ))}
                          </div>
                        </div>

                        {freeFirst.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-xs font-semibold text-emerald-700">
                              Free to assign (&lt;70% loaded) — tap to assign:
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {freeFirst.slice(0, 6).map((emp) => (
                                <button
                                  key={emp.id}
                                  type="button"
                                  onClick={() =>
                                    void handleOneClickAssign(bp.id, emp.id, targetType)
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-900 hover:bg-[var(--status-covered-bg)]"
                                >
                                  <Plus className="h-3 w-3 text-emerald-600" />
                                  {emp.name} ({emp.availablePercent}% free)
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {restQualified.length > 0 && (
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              if (e.target.value) {
                                void handleOneClickAssign(bp.id, e.target.value, targetType);
                                e.target.value = "";
                              }
                            }}
                            className="w-full rounded-full border border-[var(--border-subtle)] bg-white px-3 py-1.5 text-xs"
                          >
                            <option value="">
                              Or choose busier / at-limit trained staff...
                            </option>
                            {restQualified.map((e) => (
                              <option key={e.id} value={e.id}>
                                {e.name} — {e.activeWorkload}/{e.dailyWorkloadLimit} load
                                {e.onApprovedLeave
                                  ? " (Away on leave)"
                                  : e.remainingBandwidth < bp.workloadWeight
                                  ? " (At limit — will block)"
                                  : ""}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}

                    {/* Date Overrides */}
                    {overrideBpId === bp.id && (
                      <div className="rounded-xl bg-[var(--bg-page)] p-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="date"
                            value={overrideDate}
                            onChange={(e) => setOverrideDate(e.target.value)}
                            className="rounded-lg border border-[var(--border-subtle)] bg-white px-2 py-1"
                          />
                          <label className="inline-flex items-center gap-1">
                            <input
                              type="checkbox"
                              checked={overrideOpen}
                              onChange={(e) => setOverrideOpen(e.target.checked)}
                            />
                            Open
                          </label>
                          {overrideOpen && (
                            <input
                              type="number"
                              min={1}
                              max={10}
                              value={overrideMinStaff}
                              onChange={(e) => setOverrideMinStaff(e.target.value)}
                              className="w-14 rounded-lg border border-[var(--border-subtle)] bg-white px-2 py-1"
                            />
                          )}
                          <input
                            value={overrideReason}
                            onChange={(e) => setOverrideReason(e.target.value)}
                            placeholder="Reason..."
                            className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-white px-2 py-1"
                          />
                          <button
                            type="button"
                            onClick={() => void handleAddOverride(bp.id)}
                            className="rounded-full bg-[var(--accent-primary)] px-3.5 py-1 font-bold text-[var(--accent-primary-text)]"
                          >
                            Save
                          </button>
                        </div>
                        {bp.overrides.map((ov) => (
                          <div
                            key={ov.id}
                            className="text-xs text-zinc-600"
                          >
                            {formatDateISO(ov.date)}:{" "}
                            {ov.isOpen ? `Min ${ov.minStaffOverride ?? 1}` : "Closed"} (
                            {ov.reason ?? "Special day"})
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <AddBrandWizard
        open={wizardOpen}
        pods={pods}
        processes={processes}
        onClose={() => setWizardOpen(false)}
        onCreated={() => void loadAll()}
      />
    </div>
  );
}
