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
import { CALENDAR_TYPE_LABELS } from "@/lib/types";
import { formatDateISO } from "@/lib/validators";
import type { BrandWorkStatus } from "@prisma/client";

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

interface EmployeeOption {
  id: string;
  name: string;
  podId: string | null;
  isActive: boolean;
  skills: Array<{ processId: string; proficiency: string }>;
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
  tasks: Array<{
    id: string;
    title: string;
    priority: string;
    status: string;
    deadline: string | null;
    assignments: Array<{ employee: { id: string; name: string } }>;
  }>;
  brandProcesses: BrandProcessItem[];
}

const WORK_STATUS_STYLE: Record<BrandWorkStatus, string> = {
  ONGOING: "bg-[#55D99A]/20 text-[#065F46] border-[#55D99A]/40",
  NOT_STARTED: "bg-zinc-100 text-zinc-700 border-zinc-200",
  ON_HOLD: "bg-amber-50 text-amber-800 border-amber-200",
  COMPLETED: "bg-[#B9A0F5]/20 text-[#4C1D95] border-[#B9A0F5]/40",
  INACTIVE: "bg-red-50 text-red-700 border-red-200",
};

export default function BrandsPage() {
  const { viewMode } = useViewMode();
  const [brands, setBrands] = useState<BrandItem[]>([]);
  const [pods, setPods] = useState<PodOption[]>([]);
  const [processes, setProcesses] = useState<ProcessOption[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Filters
  const [search, setSearch] = useState("");
  const [podFilter, setPodFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [riskOnly, setRiskOnly] = useState(false);

  // Wizard & Detail Drawer
  const [wizardOpen, setWizardOpen] = useState(false);
  const [selectedBrand, setSelectedBrand] = useState<BrandItem | null>(null);

  // Assignment & Override inline controls inside Drawer
  const [assignEmpByBp, setAssignEmpByBp] = useState<Record<string, string>>({});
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
      const [bRes, pRes, prRes, eRes] = await Promise.all([
        fetch("/api/brands"),
        fetch("/api/pods"),
        fetch("/api/processes"),
        fetch("/api/employees"),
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
      if (eRes.ok) setEmployees(await eRes.json());
    } finally {
      setLoading(false);
    }
  }, []);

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
      }
    }, 0);
    return () => clearTimeout(t);
  }, [viewMode]);

  const filteredBrands = useMemo(() => {
    const q = search.trim().toLowerCase();
    return brands.filter((b) => {
      if (podFilter !== "ALL" && b.podId !== podFilter) return false;
      if (statusFilter !== "ALL" && b.computedStatus !== statusFilter) return false;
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
  }, [brands, search, podFilter, statusFilter, riskOnly]);

  const handleManualBrandStatus = async (brandId: string, val: string) => {
    const res = await fetch(`/api/brands/${brandId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ manualStatus: val === "AUTO" ? null : val }),
    });
    if (res.ok) {
      setMessage({ type: "ok", text: "Brand status setting updated." });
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
      setMessage({ type: "err", text: json.error ?? "Failed to update process rule." });
    } else {
      await loadAll();
    }
  };

  const handleAssignEmployee = async (bpId: string) => {
    const employeeId = assignEmpByBp[bpId];
    if (!employeeId) return;
    const assignmentType = assignTypeByBp[bpId] ?? "PRIMARY";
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
      setMessage({ type: "err", text: json.error ?? "Failed to assign specialist." });
    } else {
      setMessage({ type: "ok", text: "Specialist allocated and validated." });
      setAssignEmpByBp((p) => ({ ...p, [bpId]: "" }));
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
    if (!confirm(`Delete brand "${b.name}" and its process configurations?`)) return;
    const res = await fetch(`/api/brands/${b.id}`, { method: "DELETE" });
    if (res.ok) {
      setSelectedBrand(null);
      setMessage({ type: "ok", text: `Deleted ${b.name}.` });
      await loadAll();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            Brands &amp; Website Operations
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Monitor live brand status derived from active tasks, staffing coverage, and handover notes.
          </p>
        </div>

        {viewMode === "MANAGER" && (
          <button
            type="button"
            onClick={() => setWizardOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-4 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <Plus className="h-4 w-4 text-[#55D99A]" />
            Add Brand / Website
          </button>
        )}
      </div>

      {message && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            message.type === "ok"
              ? "border-[#55D99A]/50 bg-[#55D99A]/15 text-[#065F46]"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Search & Filters */}
      <section className="rounded-2xl border border-[#E9EBEA] bg-white p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search brand name, website, or pod..."
            aria-label="Search brands"
            className="w-full rounded-xl border border-[#E9EBEA] bg-[#F5F6F5] py-2 pl-9 pr-3 text-sm text-zinc-900 focus:border-[#111111] focus:bg-white focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by pod"
          value={podFilter}
          onChange={(e) => setPodFilter(e.target.value)}
          className="rounded-xl border border-[#E9EBEA] bg-white px-3 py-2 text-xs font-medium text-zinc-700"
        >
          <option value="ALL">All Pods</option>
          {pods.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by work status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-[#E9EBEA] bg-white px-3 py-2 text-xs font-medium text-zinc-700"
        >
          <option value="ALL">All Statuses</option>
          <option value="ONGOING">Ongoing</option>
          <option value="NOT_STARTED">Not Started</option>
          <option value="ON_HOLD">On Hold</option>
          <option value="COMPLETED">Completed</option>
          <option value="INACTIVE">Inactive</option>
        </select>

        <button
          type="button"
          onClick={() => setRiskOnly((r) => !r)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
            riskOnly
              ? "border-amber-300 bg-amber-50 text-amber-900"
              : "border-[#E9EBEA] bg-white text-zinc-600 hover:bg-zinc-50"
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Missing Backup Only
        </button>
      </section>

      {/* Concise Brand Cards */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-2xl border border-[#E9EBEA] bg-white"
            />
          ))}
        </div>
      ) : filteredBrands.length === 0 ? (
        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-12 text-center">
          <Store className="mx-auto h-8 w-8 text-zinc-400" />
          <p className="mt-3 text-sm font-semibold text-zinc-900">No matching brands</p>
        </div>
      ) : (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredBrands.map((brand) => {
            const uniqueStaff = new Set(
              brand.brandProcesses.flatMap((bp) =>
                bp.assignments.map((a) => a.employeeId)
              )
            ).size;
            const missingBackup = brand.brandProcesses.some(
              (bp) =>
                bp.isActive && !bp.assignments.some((a) => a.assignmentType === "BACKUP")
            );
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
                className="text-left rounded-2xl border border-[#E9EBEA] bg-white p-5 hover:border-zinc-400 transition-all space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F5F6F5] border border-[#E9EBEA] text-xs font-bold text-zinc-900">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-zinc-900">
                        {brand.name}
                      </p>
                      <p className="truncate text-xs text-zinc-500">
                        {brand.pod?.name ?? "Unassigned"}
                        {brand.websiteUrl ? ` · ${brand.websiteUrl.replace(/^https?:\/\//, "")}` : ""}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      WORK_STATUS_STYLE[brand.computedStatus]
                    }`}
                  >
                    {brand.computedStatus.replaceAll("_", " ")}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {brand.brandProcesses
                    .filter((bp) => bp.isActive)
                    .map((bp) => (
                      <span
                        key={bp.id}
                        className="rounded-lg bg-[#F5F6F5] px-2 py-0.5 text-[11px] font-medium text-zinc-700"
                      >
                        {bp.process.code}
                      </span>
                    ))}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#E9EBEA] text-xs text-zinc-600">
                  <span>{uniqueStaff} specialists</span>
                  <span>
                    {brand.ongoingTasksCount} ongoing · {brand.pendingTasksCount} pending
                  </span>
                  {missingBackup ? (
                    <StatusBadge status="at_risk" label="No Backup" />
                  ) : (
                    <StatusBadge status="covered" label="Backed up" />
                  )}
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
          <div className="w-full max-w-2xl bg-white h-full overflow-y-auto p-6 shadow-2xl border-l border-[#E9EBEA] space-y-6">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#E9EBEA]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-zinc-900">
                    {selectedBrand.name}
                  </h2>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      WORK_STATUS_STYLE[selectedBrand.computedStatus]
                    }`}
                  >
                    {selectedBrand.computedStatus.replaceAll("_", " ")}
                  </span>
                </div>
                {selectedBrand.websiteUrl && (
                  <a
                    href={selectedBrand.websiteUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-xs text-[#065F46] hover:underline"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    {selectedBrand.websiteUrl}
                  </a>
                )}
                {selectedBrand.description && (
                  <p className="mt-1.5 text-xs text-zinc-600">
                    {selectedBrand.description}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                {viewMode === "MANAGER" && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteBrand(selectedBrand)}
                    aria-label="Delete brand"
                    className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedBrand(null)}
                  aria-label="Close drawer"
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Activity Summary + Optional Manual Hold Override */}
            <div className="rounded-2xl bg-[#F5F6F5] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap gap-4">
                <span>
                  Ongoing tasks: <strong>{selectedBrand.ongoingTasksCount}</strong>
                </span>
                <span>
                  Pending: <strong>{selectedBrand.pendingTasksCount}</strong>
                </span>
                <span>
                  Completed: <strong>{selectedBrand.completedTasksCount}</strong>
                </span>
                <span>
                  Total weight: <strong>{selectedBrand.totalWorkloadWeight}</strong>
                </span>
              </div>
              {viewMode === "MANAGER" && (
                <div className="flex items-center gap-2">
                  <label className="text-zinc-500">Lifecycle:</label>
                  <select
                    value={selectedBrand.manualStatus ?? "AUTO"}
                    onChange={(e) =>
                      void handleManualBrandStatus(selectedBrand.id, e.target.value)
                    }
                    className="rounded-xl border border-[#E9EBEA] bg-white px-2.5 py-1 text-xs font-medium"
                  >
                    <option value="AUTO">Auto (From Tasks)</option>
                    <option value="ON_HOLD">On Hold</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </div>
              )}
            </div>

            {/* Handover Card (Retained & Styled) */}
            <HandoverCard
              brand={selectedBrand}
              processesLabel={selectedBrand.brandProcesses
                .filter((bp) => bp.isActive)
                .map((bp) => bp.process.code)
                .join(", ")}
              canEdit={viewMode === "MANAGER"}
              onUpdated={() => void loadAll()}
            />

            {/* Operational Processes & Assignments */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-zinc-900">
                Processes, Staffing &amp; Calendar Rules
              </h3>
              {selectedBrand.brandProcesses.map((bp) => {
                const qualified = employees.filter(
                  (e) =>
                    e.isActive &&
                    e.skills.some((s) => s.processId === bp.processId) &&
                    !bp.assignments.some((a) => a.employeeId === e.id)
                );
                return (
                  <div
                    key={bp.id}
                    className="rounded-2xl border border-[#E9EBEA] p-4 space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-zinc-900">
                          {bp.process.code} — {bp.process.name}
                        </p>
                        <p className="text-zinc-500">
                          Weight {bp.workloadWeight} · Min Staff {bp.minStaff}
                        </p>
                      </div>

                      {viewMode === "MANAGER" && (
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`${bp.process.code} calendar type`}
                            value={bp.calendarType}
                            onChange={(e) =>
                              void handleUpdateBp(bp.id, {
                                calendarType: e.target.value,
                              })
                            }
                            className="rounded-xl border border-[#E9EBEA] bg-white px-2.5 py-1.5 text-xs"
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
                            className="inline-flex items-center gap-1 rounded-xl border border-[#E9EBEA] px-2.5 py-1.5 font-medium text-zinc-700 hover:bg-[#F5F6F5]"
                          >
                            <Calendar className="h-3.5 w-3.5" />
                            Override ({bp.overrides.length})
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Assigned Employees */}
                    <div className="flex flex-wrap gap-2">
                      {bp.assignments.length === 0 ? (
                        <span className="text-red-600 font-medium">
                          No specialist assigned
                        </span>
                      ) : (
                        bp.assignments.map((a) => (
                          <span
                            key={a.id}
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium border ${
                              a.assignmentType === "PRIMARY"
                                ? "bg-[#55D99A]/20 text-[#065F46] border-[#55D99A]/40"
                                : "bg-[#B9A0F5]/20 text-[#4C1D95] border-[#B9A0F5]/40"
                            }`}
                          >
                            {a.assignmentType}: {a.employee.name}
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

                    {/* Add Assignment */}
                    {viewMode === "MANAGER" && qualified.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <select
                          value={assignEmpByBp[bp.id] ?? ""}
                          onChange={(e) =>
                            setAssignEmpByBp((p) => ({ ...p, [bp.id]: e.target.value }))
                          }
                          className="flex-1 min-w-[160px] rounded-xl border border-[#E9EBEA] px-2.5 py-1.5 bg-white"
                        >
                          <option value="">Assign qualified employee...</option>
                          {qualified.map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.name}
                            </option>
                          ))}
                        </select>
                        <select
                          value={assignTypeByBp[bp.id] ?? "PRIMARY"}
                          onChange={(e) =>
                            setAssignTypeByBp((p) => ({
                              ...p,
                              [bp.id]: e.target.value as "PRIMARY" | "BACKUP",
                            }))
                          }
                          className="rounded-xl border border-[#E9EBEA] px-2.5 py-1.5 bg-white"
                        >
                          <option value="PRIMARY">Primary</option>
                          <option value="BACKUP">Backup</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => void handleAssignEmployee(bp.id)}
                          className="rounded-xl bg-[#111111] px-3 py-1.5 font-semibold text-white"
                        >
                          Assign
                        </button>
                      </div>
                    )}

                    {/* Date Overrides inline */}
                    {overrideBpId === bp.id && (
                      <div className="rounded-xl bg-[#F5F6F5] p-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="date"
                            value={overrideDate}
                            onChange={(e) => setOverrideDate(e.target.value)}
                            className="rounded-lg border border-[#E9EBEA] bg-white px-2 py-1"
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
                              className="w-14 rounded-lg border border-[#E9EBEA] bg-white px-2 py-1"
                            />
                          )}
                          <input
                            value={overrideReason}
                            onChange={(e) => setOverrideReason(e.target.value)}
                            placeholder="Reason..."
                            className="flex-1 rounded-lg border border-[#E9EBEA] bg-white px-2 py-1"
                          />
                          <button
                            type="button"
                            onClick={() => void handleAddOverride(bp.id)}
                            className="rounded-lg bg-[#111111] px-3 py-1 font-semibold text-white"
                          >
                            Save Override
                          </button>
                        </div>
                        {bp.overrides.map((ov) => (
                          <div
                            key={ov.id}
                            className="flex items-center justify-between text-[11px] text-zinc-600"
                          >
                            <span>
                              {formatDateISO(ov.date)}:{" "}
                              {ov.isOpen ? `Min ${ov.minStaffOverride ?? 1}` : "Closed"} (
                              {ov.reason ?? "Override"})
                            </span>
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

      {/* 4-Step Add Brand / Website Wizard */}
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
