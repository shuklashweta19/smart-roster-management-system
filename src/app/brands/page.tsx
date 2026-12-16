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
import { CollapsibleSection, SidePanel } from "@/components/SidePanel";
import { HoverPreviewLink, MagneticWrap } from "@/components/MotionEffects";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { CALENDAR_TYPE_LABELS } from "@/lib/types";
import { formatDateISO } from "@/lib/validators";
import {
  fetchJsonCached,
  getCached,
  invalidateCacheDomains,
} from "@/lib/clientCache";
import {
  BRAND_STATUS_HUMAN_LABELS,
  PRIORITY_HUMAN_LABELS,
} from "@/lib/workforce";
import type { BrandPriority, BrandWorkStatus } from "@prisma/client";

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
  backupCount?: number;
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
  priority: BrandPriority;
  manualStatus: BrandWorkStatus | null;
  computedStatus: BrandWorkStatus;
  totalWorkloadWeight: number;
  contactName: string | null;
  contactChannel: string | null;
  handoverTasks: string | null;
  pendingItems: string | null;
  notes: string | null;
  brandProcesses: BrandProcessItem[];
}

const PRIORITY_STYLE: Record<BrandPriority, string> = {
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

const PRIORITY_RANK: Record<BrandPriority, number> = {
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

function buildBrandSummaryLine(b: BrandItem): string {
  const activeCount = b.brandProcesses.filter((bp) => bp.isActive).length;
  const procWord = activeCount === 1 ? "active process" : "active processes";
  return `${activeCount} ${procWord} · ${b.totalWorkloadWeight} daily load`;
}

export default function BrandsPage() {
  const { viewMode, selectedEmployeeId, selectedMonth } = useViewMode();
  const brandCacheKey =
    viewMode === "EMPLOYEE"
      ? `brands:emp:${selectedEmployeeId}`
      : "brands:manager";
  const [brands, setBrands] = useState<BrandItem[]>(
    () => getCached<BrandItem[]>(brandCacheKey) ?? []
  );
  const [pods, setPods] = useState<PodOption[]>(
    () => getCached<PodOption[]>("pods:all") ?? []
  );
  const [processes, setProcesses] = useState<ProcessOption[]>(
    () => getCached<ProcessOption[]>("processes:all") ?? []
  );
  const [bandwidthList, setBandwidthList] = useState<BandwidthPerson[]>(
    () => getCached<{ employees?: BandwidthPerson[] }>("bandwidth:today")?.employees ?? []
  );
  const [loading, setLoading] = useState(
    () => !(viewMode === "EMPLOYEE" && !selectedEmployeeId) && !getCached<BrandItem[]>(brandCacheKey)
  );
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Filters & Sort
  const [search, setSearch] = useState("");
  const [podFilter, setPodFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<"priority" | "name">("priority");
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

  const ensureBandwidthLoaded = useCallback(
    async (forceRefresh = false) => {
      if (viewMode !== "MANAGER") return;
      try {
        const bwJson = await fetchJsonCached<{ employees?: BandwidthPerson[] }>(
          "/api/bandwidth",
          {
            key: "bandwidth:today",
            staleAfterMs: 120_000,
            forceRefresh,
            onBackgroundUpdate: (updated) => {
              if (updated?.employees) setBandwidthList(updated.employees);
            },
          }
        );
        setBandwidthList(bwJson.employees ?? []);
      } catch {
        // Ignore silent failure
      }
    },
    [viewMode]
  );

  const loadAll = useCallback(
    async (forceRefresh = false) => {
      if (viewMode === "EMPLOYEE" && !selectedEmployeeId) {
        setBrands([]);
        setBandwidthList([]);
        setLoading(false);
        return;
      }

      const brandParams = new URLSearchParams();
      if (viewMode === "EMPLOYEE") {
        brandParams.set("viewerRole", "Employee");
        brandParams.set("viewerEmployeeId", selectedEmployeeId);
      } else {
        brandParams.set("viewerRole", "Manager");
      }
      const bKey =
        viewMode === "EMPLOYEE"
          ? `brands:emp:${selectedEmployeeId}`
          : "brands:manager";

      const cachedB = !forceRefresh ? getCached<BrandItem[]>(bKey) : undefined;
      if (cachedB) {
        setBrands(cachedB);
        setLoading(false);
      } else {
        setLoading(true);
      }

      try {
        const [list, podList, procList] = await Promise.all([
          fetchJsonCached<BrandItem[]>(`/api/brands?${brandParams.toString()}`, {
            key: bKey,
            staleAfterMs: 120_000,
            forceRefresh,
            onBackgroundUpdate: (updated) => {
              setBrands(updated);
              setSelectedBrand((prev) =>
                prev ? updated.find((x) => x.id === prev.id) ?? null : null
              );
            },
          }),
          fetchJsonCached<PodOption[]>("/api/pods", {
            key: "pods:all",
            staleAfterMs: 180_000,
            forceRefresh,
            onBackgroundUpdate: setPods,
          }),
          fetchJsonCached<ProcessOption[]>("/api/processes", {
            key: "processes:all",
            staleAfterMs: 300_000,
            forceRefresh,
            onBackgroundUpdate: setProcesses,
          }),
        ]);
        setBrands(list);
        setSelectedBrand((prev) =>
          prev ? list.find((x) => x.id === prev.id) ?? null : null
        );
        setPods(podList);
        setProcesses(procList);
        if (forceRefresh && viewMode === "MANAGER") {
          await ensureBandwidthLoaded(true);
        }
      } finally {
        setLoading(false);
      }
    },
    [viewMode, selectedEmployeeId, ensureBandwidthLoaded]
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadAll(false);
    });
    return () => {
      active = false;
    };
  }, [loadAll]);

  // Lazy-load bandwidth only when the manager opens a Brand detail drawer or wizard
  useEffect(() => {
    if (viewMode === "MANAGER" && (selectedBrand || wizardOpen)) {
      let active = true;
      void Promise.resolve().then(() => {
        if (active) void ensureBandwidthLoaded(false);
      });
      return () => {
        active = false;
      };
    }
  }, [viewMode, selectedBrand, wizardOpen, ensureBandwidthLoaded]);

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
      if (sortBy === "priority") {
        const diff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (diff !== 0) return diff;
      }
      return a.name.localeCompare(b.name);
    });
  }, [brands, search, podFilter, statusFilter, priorityFilter, sortBy, riskOnly]);

  const handlePatchBrand = async (
    brandId: string,
    payload: { manualStatus?: BrandWorkStatus | null; priority?: BrandPriority }
  ) => {
    const res = await fetch(`/api/brands/${brandId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setMessage({ type: "ok", text: "Brand updated." });
      invalidateCacheDomains(["brands", "overview", "roster", "insights"]);
      await loadAll(true);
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
      invalidateCacheDomains(["brands", "roster", "overview", "insights"]);
      await loadAll(true);
    }
  };

  const handleOneClickAssign = async (
    bpId: string,
    employeeId: string,
    assignmentType: "PRIMARY" | "BACKUP",
    bpWeight = 1
  ) => {
    setMessage(null);
    const candidate = bandwidthList.find((e) => e.id === employeeId);
    if (
      assignmentType === "PRIMARY" &&
      candidate &&
      candidate.activeWorkload + bpWeight > candidate.dailyWorkloadLimit
    ) {
      const ok = confirm(
        `Warning: ${candidate.name} already has Working load ${candidate.activeWorkload}/${candidate.dailyWorkloadLimit}. Assigning them as Primary (+${bpWeight}) exceeds their daily limit and will be blocked. Continue anyway?`
      );
      if (!ok) return;
    }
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
      await fetch("/api/roster/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthKey: selectedMonth }),
      }).catch(() => {});
      setMessage({ type: "ok", text: "Person assigned and capacity checked." });
      invalidateCacheDomains([
        "brands",
        "bandwidth",
        "employees",
        "roster",
        "overview",
        "insights",
        "suggestions",
      ]);
      await loadAll(true);
    }
  };

  const handleRemoveAssignment = async (assignmentId: string) => {
    const res = await fetch(`/api/assignments?id=${encodeURIComponent(assignmentId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await fetch("/api/roster/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthKey: selectedMonth }),
      }).catch(() => {});
      invalidateCacheDomains([
        "brands",
        "bandwidth",
        "employees",
        "roster",
        "overview",
        "insights",
        "suggestions",
      ]);
      await loadAll(true);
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
      invalidateCacheDomains(["brands", "roster", "overview", "insights"]);
      await loadAll(true);
    }
  };

  const handleDeleteBrand = async (b: BrandItem) => {
    if (!confirm(`Remove "${b.name}"?`)) return;
    const res = await fetch(`/api/brands/${b.id}`, { method: "DELETE" });
    if (res.ok) {
      setSelectedBrand(null);
      setMessage({ type: "ok", text: `Removed ${b.name}.` });
      invalidateCacheDomains(["brands", "bandwidth", "employees", "roster", "overview", "insights"]);
      await loadAll(true);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeaderConfig
        title="Brands"
        subtitle={
          viewMode === "MANAGER"
            ? "Account priorities, operational status, backup coverage and one-click assignment."
            : "Your assigned brands, active processes and handover notes."
        }
        helpAnchor="brands"
        actions={
          viewMode === "MANAGER" ? (
            <MagneticWrap>
              <button
                type="button"
                onClick={() => setWizardOpen(true)}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90"
              >
                <Plus className="h-4 w-4" />
                Add brand
              </button>
            </MagneticWrap>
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
            { id: "ONGOING", label: "Ongoing" },
            { id: "NOT_STARTED", label: "Not started" },
            { id: "ON_HOLD", label: "On hold" },
            { id: "COMPLETED", label: "Completed" },
            { id: "INACTIVE", label: "Inactive" },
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
                setSortBy(e.target.value as "priority" | "name")
              }
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-2 text-[13px] font-semibold text-[var(--text-main)]"
            >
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
            const backupMap = new Map<string, string>();
            for (const bp of activeBps) {
              for (const a of bp.assignments) {
                if (a.assignmentType === "BACKUP") {
                  backupMap.set(a.employeeId, a.employee.name);
                }
              }
            }
            const backupNames = Array.from(backupMap.values());
            const processWord = activeBps.length === 1 ? "process" : "processes";
            const backupStatusLabel =
              backedUpBps === 0
                ? "No backup person"
                : backedUpBps === activeBps.length
                  ? `Backup ready: all ${activeBps.length} ${processWord}`
                  : `Backup on ${backedUpBps} of ${activeBps.length} ${processWord}`;
            const backupNamesText =
              backupNames.length === 0
                ? null
                : `Backup: ${backupNames.slice(0, 2).join(", ")}${
                    backupNames.length > 2 ? ` +${backupNames.length - 2}` : ""
                  }`;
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
              <div key={brand.id} className="h-full">
                <button
                  type="button"
                  onClick={() => setSelectedBrand(brand)}
                  className="surface-card w-full h-full overflow-hidden text-left hover:shadow-md transition-all flex flex-col"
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
                            {brand.pod?.name ?? "No pod"}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Priority & Status Badges */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        title="Account priority tier"
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          PRIORITY_STYLE[brand.priority]
                        }`}
                      >
                        Priority: {PRIORITY_HUMAN_LABELS[brand.priority]}
                      </span>
                      <span
                        title="Manager-controlled operational status"
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          WORK_STATUS_STYLE[brand.computedStatus]
                        }`}
                      >
                        Status: {BRAND_STATUS_HUMAN_LABELS[brand.computedStatus]}
                      </span>
                    </div>

                    {/* Show coverage bar only when processes are short */}
                    {activeBps.length > 0 && coveredBps < activeBps.length && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[var(--text-muted)]">Coverage</span>
                          <span className="font-semibold text-[var(--status-gap-text)]">
                            {coveredBps} of {activeBps.length} processes
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--accent-soft)]">
                          <div
                            className="h-full rounded-full bg-[var(--status-gap)]"
                            style={{ width: `${coveragePct}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* People Avatars + Single Coverage Badge + Named Backups */}
                  <div className="space-y-1.5 pt-3 border-t border-[var(--border-subtle)] text-xs">
                    <div className="flex items-center justify-between gap-2">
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

                      {coveredBps < activeBps.length ? (
                        <StatusBadge status="gap" label="Needs cover" />
                      ) : (
                        <StatusBadge
                          status={backedUpBps === activeBps.length && activeBps.length > 0 ? "covered" : "at_risk"}
                          label={backupStatusLabel}
                        />
                      )}
                    </div>
                    {backupNamesText && (
                      <p className="text-xs font-medium text-[var(--text-muted)]">
                        {backupNamesText}
                      </p>
                    )}
                  </div>
                </div>
                </button>
              </div>
            );
          })}
        </section>
      )}

      {/* Brand Detail Drawer */}
      {selectedBrand &&
        (() => {
          const dActive = selectedBrand.brandProcesses.filter((bp) => bp.isActive);
          const dCovered = dActive.filter((bp) =>
            bp.assignments.some((a) => a.assignmentType === "PRIMARY")
          ).length;
          const dBacked = dActive.filter((bp) =>
            bp.assignments.some((a) => a.assignmentType === "BACKUP")
          ).length;
          const dProcWord = dActive.length === 1 ? "process" : "processes";
          const dBackupSummary =
            dBacked === 0
              ? "No backup person"
              : dBacked === dActive.length
                ? `Backup ready: all ${dActive.length} ${dProcWord}`
                : `Backup on ${dBacked} of ${dActive.length} ${dProcWord}`;
          return (
            <SidePanel
              title={selectedBrand.name}
              subtitle={
                selectedBrand.websiteUrl ? (
                  <span className="inline-flex items-center gap-1">
                    <Globe className="h-3.5 w-3.5" />
                    <HoverPreviewLink
                      href={selectedBrand.websiteUrl}
                      label={selectedBrand.websiteUrl}
                      previewTitle={selectedBrand.name}
                      previewDetail={`${selectedBrand.pod?.name ?? "No pod"} · ${buildBrandSummaryLine(selectedBrand)}`}
                      previewTag={BRAND_STATUS_HUMAN_LABELS[selectedBrand.computedStatus]}
                    />
                  </span>
                ) : (
                  selectedBrand.pod?.name ?? "No pod"
                )
              }
              badges={
                <>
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
                </>
              }
              headerExtra={
                viewMode === "MANAGER" ? (
                  <button
                    type="button"
                    onClick={() => void handleDeleteBrand(selectedBrand)}
                    aria-label="Remove brand"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-red-200 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                ) : undefined
              }
              summaryFacts={[
                { label: "Pod", value: selectedBrand.pod?.name ?? "No pod" },
                {
                  label: "Coverage",
                  value: `${dCovered} of ${dActive.length} processes`,
                },
                {
                  label: "Backups",
                  value: dBackupSummary,
                },
              ]}
              onClose={() => setSelectedBrand(null)}
              primaryFooter={
                <button
                  type="button"
                  onClick={() => setSelectedBrand(null)}
                  className="rounded-full bg-[var(--accent-primary)] px-6 py-2.5 text-[14px] font-bold text-[var(--accent-primary-text)] hover:opacity-90"
                >
                  Done
                </button>
              }
            >
              {/* 1. Processes & Backups (Open first) */}
              <CollapsibleSection
                title="Processes & backups"
                badge={`${dActive.length} processes`}
                defaultOpen
              >
                {selectedBrand.brandProcesses.map((bp) => {
                const alreadyIds = new Set(bp.assignments.map((a) => a.employeeId));
                const qualified = bandwidthList.filter(
                  (e) => e.isActive && e.skills.some((s) => s.processId === bp.processId)
                );
                const unassignedQualified = qualified.filter((e) => !alreadyIds.has(e.id));
                const alreadyAssigned = qualified.filter((e) => alreadyIds.has(e.id));
                const freeFirst = unassignedQualified.filter((e) => e.isFreeToAssign);
                const restQualified = unassignedQualified.filter((e) => !e.isFreeToAssign);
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
                          Daily load {bp.workloadWeight} · Minimum {bp.minStaff}{" "}
                          {bp.minStaff === 1 ? "person" : "people"}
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
                                    void handleOneClickAssign(
                                      bp.id,
                                      emp.id,
                                      targetType,
                                      bp.workloadWeight
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-900 hover:bg-[var(--status-covered-bg)]"
                                >
                                  <Plus className="h-3 w-3 text-emerald-600" />
                                  {emp.name} · Working load {emp.activeWorkload}/{emp.dailyWorkloadLimit} ({emp.availablePercent}% free) · Backup for {emp.backupCount ?? 0}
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
                                void handleOneClickAssign(
                                  bp.id,
                                  e.target.value,
                                  targetType,
                                  bp.workloadWeight
                                );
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
                                {e.name} — Working load {e.activeWorkload}/{e.dailyWorkloadLimit} · Backup for {e.backupCount ?? 0}
                                {e.onApprovedLeave
                                  ? " (Away on leave)"
                                  : e.remainingBandwidth < bp.workloadWeight && targetType === "PRIMARY"
                                  ? " (Over limit)"
                                  : ""}
                              </option>
                            ))}
                          </select>
                        )}

                        {alreadyAssigned.length > 0 && (
                          <div className="pt-1 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                              Already assigned:
                            </span>
                            {alreadyAssigned.map((emp) => (
                              <span
                                key={emp.id}
                                className="inline-flex items-center gap-1 rounded-full border border-[var(--priority-low-border)] bg-[var(--priority-low-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--priority-low-text)]"
                              >
                                {emp.name} · Working load {emp.activeWorkload}/{emp.dailyWorkloadLimit} · Backup for {emp.backupCount ?? 0}
                              </span>
                            ))}
                          </div>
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
              </CollapsibleSection>

              {/* 2. Overview & Status Controls */}
              <CollapsibleSection title="Overview & status" defaultOpen={false}>
                <div className="space-y-3">
                  <p className="text-[15px] text-zinc-700">
                    {buildBrandSummaryLine(selectedBrand)}
                  </p>
                  {viewMode === "MANAGER" && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-[14px] font-semibold text-[var(--text-muted)]">
                        Priority
                        <select
                          aria-label="Brand priority"
                          value={selectedBrand.priority}
                          onChange={(e) =>
                            void handlePatchBrand(selectedBrand.id, {
                              priority: e.target.value as BrandPriority,
                            })
                          }
                          className="mt-1.5 w-full rounded-full border border-[var(--border-subtle)] bg-white px-3.5 py-2 text-[15px] font-semibold text-[var(--text-primary)]"
                        >
                          <option value="URGENT">Urgent</option>
                          <option value="HIGH">High</option>
                          <option value="MEDIUM">Normal</option>
                          <option value="LOW">Low</option>
                        </select>
                      </label>
                      <label className="block text-[14px] font-semibold text-[var(--text-muted)]">
                        Status
                        <select
                          aria-label="Brand operational status"
                          value={selectedBrand.computedStatus}
                          onChange={(e) =>
                            void handlePatchBrand(selectedBrand.id, {
                              manualStatus: e.target.value as BrandWorkStatus,
                            })
                          }
                          className="mt-1.5 w-full rounded-full border border-[var(--border-subtle)] bg-white px-3.5 py-2 text-[15px] font-semibold text-[var(--text-primary)]"
                        >
                          <option value="NOT_STARTED">Not started</option>
                          <option value="ONGOING">Ongoing</option>
                          <option value="ON_HOLD">On hold</option>
                          <option value="COMPLETED">Completed</option>
                          <option value="INACTIVE">Inactive</option>
                        </select>
                      </label>
                    </div>
                  )}
                </div>
              </CollapsibleSection>

              {/* 3. Handover Notes */}
              <CollapsibleSection title="Handover" defaultOpen={false}>
                <HandoverCard
                  brand={selectedBrand}
                  processesLabel={selectedBrand.brandProcesses
                    .filter((bp) => bp.isActive)
                    .map((bp) => bp.process.code)
                    .join(", ")}
                  canEdit={viewMode === "MANAGER"}
                  onUpdated={() => {
                    invalidateCacheDomains(["brands", "roster", "suggestions"]);
                    void loadAll(true);
                  }}
                />
              </CollapsibleSection>
            </SidePanel>
          );
        })()}

      <AddBrandWizard
        open={wizardOpen}
        pods={pods}
        processes={processes}
        onClose={() => setWizardOpen(false)}
        onCreated={() => {
          invalidateCacheDomains([
            "brands",
            "bandwidth",
            "employees",
            "roster",
            "overview",
            "insights",
          ]);
          void loadAll(true);
        }}
      />
    </div>
  );
}
