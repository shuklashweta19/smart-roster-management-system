"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Search,
  Users,
  Layers,
  Award,
  X,
  Shield,
  LayoutGrid,
  List,
  MoreVertical,
} from "lucide-react";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import {
  EmployeeProfileDrawer,
  type TeamEmployeeRecord,
} from "@/components/EmployeeProfileDrawer";
import { MagneticWrap } from "@/components/MotionEffects";
import { FloatingPopover } from "@/components/FloatingPopover";
import { DAY_NAMES, WEEKLY_OFF_MODE_LABELS } from "@/lib/types";
import {
  fetchJsonCached,
  getCached,
  invalidateCacheDomains,
  setCached,
} from "@/lib/clientCache";

interface ProcessItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  defaultWorkloadWeight: number;
}

interface PodItem {
  id: string;
  name: string;
  description: string | null;
  leadId: string | null;
  lead: { id: string; name: string; email: string } | null;
  _count: { employees: number; brands: number };
}

interface FairnessRow {
  employeeId: string;
  fairnessScore: number;
  totalDaysWorked: number;
  weeklyOffsCount: number;
  extraDaysWorked: number;
}

export default function TeamPage() {
  const { viewMode, selectedEmployeeId, selectedMonth, refreshEmployees } = useViewMode();
  const [employees, setEmployees] = useState<TeamEmployeeRecord[]>(
    () => getCached<TeamEmployeeRecord[]>("employees:full") ?? []
  );
  const [pods, setPods] = useState<PodItem[]>(
    () => getCached<PodItem[]>("pods:all") ?? []
  );
  const [processes, setProcesses] = useState<ProcessItem[]>(
    () => getCached<ProcessItem[]>("processes:all") ?? []
  );
  const [fairnessMap, setFairnessMap] = useState<Record<string, FairnessRow>>(() => {
    const cachedIns = getCached<{
      fairnessScores?: Array<{
        employeeId: string;
        score?: number;
        fairnessScore?: number;
        workingDays?: number;
        totalDaysWorked?: number;
        weeklyOffs?: number;
        weeklyOffsCount?: number;
        replacementShifts?: number;
        extraDaysWorked?: number;
      }>;
    }>(`insights:fairness:${selectedMonth}`);
    if (!cachedIns?.fairnessScores) return {};
    const map: Record<string, FairnessRow> = {};
    for (const row of cachedIns.fairnessScores) {
      map[row.employeeId] = {
        employeeId: row.employeeId,
        fairnessScore: Number(row.score ?? row.fairnessScore ?? 0),
        totalDaysWorked: Number(row.workingDays ?? row.totalDaysWorked ?? 0),
        weeklyOffsCount: Number(row.weeklyOffs ?? row.weeklyOffsCount ?? 0),
        extraDaysWorked: Number(row.replacementShifts ?? row.extraDaysWorked ?? 0),
      };
    }
    return map;
  });
  const [loading, setLoading] = useState(
    () => !getCached<TeamEmployeeRecord[]>("employees:full")
  );
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Instant search with clear button + filters
  const [searchInput, setSearchInput] = useState("");
  const [podFilter, setPodFilter] = useState("ALL");
  const [brandFilter, setBrandFilter] = useState("ALL");
  const [availabilityFilter, setAvailabilityFilter] = useState("ALL");
  const [viewLayout, setViewLayout] = useState<"grid" | "list">("grid");
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [openMenuEmpId, setOpenMenuEmpId] = useState<string | null>(null);
  const openMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const [drawerDefaultTab, setDrawerDefaultTab] = useState<"overview" | "skills" | "brands" | "leave">("overview");

  const [selectedEmp, setSelectedEmp] = useState<TeamEmployeeRecord | null>(null);
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<TeamEmployeeRecord | null>(null);
  const [podsModalOpen, setPodsModalOpen] = useState(false);

  useEffect(() => {
    if (!empModalOpen && !podsModalOpen && !showMoreOptions) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setEmpModalOpen(false);
        setPodsModalOpen(false);
        setShowMoreOptions(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [empModalOpen, podsModalOpen, showMoreOptions]);

  const [empForm, setEmpForm] = useState({
    employeeCode: "",
    name: "",
    email: "",
    phone: "",
    roleTitle: "Operations Specialist",
    podId: "",
    isActive: true,
    weeklyOffMode: "PREFERRED" as "FIXED" | "PREFERRED" | "ROTATIONAL",
    weeklyOffCount: 1,
    preferredOffDays: [0] as number[],
    dailyWorkloadLimit: 5,
    availabilityNotes: "",
    skills: [] as Array<{
      processId: string;
      proficiency: "TRAINED" | "EXPERT" | "LEAD";
    }>,
  });
  const [savingEmp, setSavingEmp] = useState(false);

  const [podName, setPodName] = useState("");
  const [podDesc, setPodDesc] = useState("");
  const [podLeadId, setPodLeadId] = useState("");
  const [savingPod, setSavingPod] = useState(false);

  const loadData = useCallback(
    async (forceRefresh = false) => {
      if (!forceRefresh && !getCached("employees:full")) {
        setLoading(true);
      }
      const applyFairness = (ins: {
        fairnessScores?: Array<{
          employeeId: string;
          score?: number;
          fairnessScore?: number;
          workingDays?: number;
          totalDaysWorked?: number;
          weeklyOffs?: number;
          weeklyOffsCount?: number;
          replacementShifts?: number;
          extraDaysWorked?: number;
        }>;
      } | null) => {
        if (!ins) return;
        const map: Record<string, FairnessRow> = {};
        for (const row of ins.fairnessScores ?? []) {
          map[row.employeeId] = {
            employeeId: row.employeeId,
            fairnessScore: Number(row.score ?? row.fairnessScore ?? 0),
            totalDaysWorked: Number(row.workingDays ?? row.totalDaysWorked ?? 0),
            weeklyOffsCount: Number(row.weeklyOffs ?? row.weeklyOffsCount ?? 0),
            extraDaysWorked: Number(row.replacementShifts ?? row.extraDaysWorked ?? 0),
          };
        }
        setFairnessMap(map);
      };

      try {
        // Primary single DB roundtrip for employees + pods + processes directory
        const cachedEmps = !forceRefresh
          ? getCached<TeamEmployeeRecord[]>("employees:full")
          : undefined;
        const cachedPods = !forceRefresh ? getCached<PodItem[]>("pods:all") : undefined;
        const cachedProcs = !forceRefresh
          ? getCached<ProcessItem[]>("processes:all")
          : undefined;

        if (cachedEmps && cachedPods && cachedProcs) {
          setEmployees(cachedEmps);
          setSelectedEmp((prev) =>
            prev ? cachedEmps.find((x) => x.id === prev.id) ?? null : null
          );
          setPods(cachedPods);
          setProcesses(cachedProcs);
          setLoading(false);
        }

        const dir = await fetchJsonCached<{
          employees: TeamEmployeeRecord[];
          pods: PodItem[];
          processes: ProcessItem[];
        }>("/api/employees?withDirectory=1", {
          key: "employees:directory",
          staleAfterMs: 120_000,
          forceRefresh,
          onBackgroundUpdate: (updated) => {
            setEmployees(updated.employees);
            setSelectedEmp((prev) =>
              prev ? updated.employees.find((x) => x.id === prev.id) ?? null : null
            );
            setPods(updated.pods);
            setProcesses(updated.processes);
            setCached("employees:full", updated.employees, 120_000);
            setCached("pods:all", updated.pods, 180_000);
            setCached("processes:all", updated.processes, 300_000);
          },
        });

        setEmployees(dir.employees);
        setSelectedEmp((prev) =>
          prev ? dir.employees.find((x) => x.id === prev.id) ?? null : null
        );
        setPods(dir.pods);
        setProcesses(dir.processes);
        setCached("employees:full", dir.employees, 120_000);
        setCached("pods:all", dir.pods, 180_000);
        setCached("processes:all", dir.processes, 300_000);
        setLoading(false);

        // Non-blocking secondary fairness badges fetched AFTER primary content renders
        void fetchJsonCached<{
          fairnessScores?: Array<{
            employeeId: string;
            score?: number;
            fairnessScore?: number;
            workingDays?: number;
            totalDaysWorked?: number;
            weeklyOffs?: number;
            weeklyOffsCount?: number;
            replacementShifts?: number;
            extraDaysWorked?: number;
          }>;
        }>(`/api/insights?month=${encodeURIComponent(selectedMonth)}&include=fairnessOnly`, {
          key: `insights:fairness:${selectedMonth}`,
          staleAfterMs: 120_000,
          forceRefresh,
          onBackgroundUpdate: applyFairness,
        })
          .then((ins) => {
            applyFairness(ins);
          })
          .catch(() => {});
      } finally {
        setLoading(false);
      }
    },
    [selectedMonth]
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadData(false);
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (typeof window !== "undefined") {
        const sp = new URLSearchParams(window.location.search);
        const eid = sp.get("employeeId");
        if (eid && employees.length > 0) {
          const found = employees.find((e) => e.id === eid);
          if (found) setSelectedEmp(found);
        }
        if (sp.get("action") === "new" && viewMode === "MANAGER") {
          setEditingEmp(null);
          setEmpModalOpen(true);
        }
      }
    }, 0);
    return () => clearTimeout(t);
  }, [employees, viewMode]);

  const brandOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const emp of employees) {
      for (const a of emp.assignments) {
        map.set(a.brandProcess.brand.id, a.brandProcess.brand.name);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [employees]);

  const visibleEmployees = useMemo(() => {
    const scoped =
      viewMode === "EMPLOYEE" && selectedEmployeeId
        ? employees.filter((e) => e.id === selectedEmployeeId)
        : employees;

    const q = searchInput.trim().toLowerCase();
    return scoped.filter((emp) => {
      if (podFilter !== "ALL" && emp.podId !== podFilter) return false;
      if (
        brandFilter !== "ALL" &&
        !emp.assignments.some((a) => a.brandProcess.brand.id === brandFilter)
      ) {
        return false;
      }
      if (availabilityFilter === "FREE_TO_ASSIGN" && !emp.bandwidth?.isFreeToAssign) {
        return false;
      }
      if (
        availabilityFilter !== "ALL" &&
        availabilityFilter !== "FREE_TO_ASSIGN" &&
        emp.bandwidth?.availabilityStatus !== availabilityFilter
      ) {
        return false;
      }
      if (q) {
        const hay = [
          emp.name,
          emp.employeeCode ?? "",
          emp.roleTitle,
          emp.pod?.name ?? "",
          ...emp.skills.map((s) => `${s.process.code} ${s.process.name}`),
          ...emp.assignments.map((a) => a.brandProcess.brand.name),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    employees,
    viewMode,
    selectedEmployeeId,
    searchInput,
    podFilter,
    brandFilter,
    availabilityFilter,
  ]);

  const openNewEmployee = useCallback(() => {
    setEditingEmp(null);
    setEmpForm({
      employeeCode: "",
      name: "",
      email: "",
      phone: "",
      roleTitle: "Operations Specialist",
      podId: pods[0]?.id ?? "",
      isActive: true,
      weeklyOffMode: "PREFERRED",
      weeklyOffCount: 1,
      preferredOffDays: [0],
      dailyWorkloadLimit: 5,
      availabilityNotes: "",
      skills: processes.slice(0, 2).map((p) => ({ processId: p.id, proficiency: "TRAINED" })),
    });
    setEmpModalOpen(true);
  }, [pods, processes]);

  const openEditEmployee = (emp: TeamEmployeeRecord) => {
    setEditingEmp(emp);
    setEmpForm({
      employeeCode: emp.employeeCode ?? "",
      name: emp.name,
      email: emp.email,
      phone: emp.phone ?? "",
      roleTitle: emp.roleTitle,
      podId: emp.podId ?? "",
      isActive: emp.isActive,
      weeklyOffMode: emp.weeklyOffMode,
      weeklyOffCount: emp.weeklyOffCount,
      preferredOffDays: emp.preferredOffDays,
      dailyWorkloadLimit: emp.dailyWorkloadLimit,
      availabilityNotes: emp.availabilityNotes ?? "",
      skills: emp.skills.map((s) => ({
        processId: s.processId,
        proficiency: s.proficiency,
      })),
    });
    setEmpModalOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEmp(true);
    setMessage(null);
    try {
      const url = editingEmp ? `/api/employees/${editingEmp.id}` : "/api/employees";
      const method = editingEmp ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...empForm,
          podId: empForm.podId || null,
          employeeCode: empForm.employeeCode.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: json.error ?? "Could not save team member." });
      } else {
        setMessage({
          type: "ok",
          text: `${editingEmp ? "Updated" : "Added"} ${json.name}.`,
        });
        setEmpModalOpen(false);
        invalidateCacheDomains([
          "employees",
          "pods",
          "roster",
          "overview",
          "insights",
          "bandwidth",
          "brands",
          "suggestions",
        ]);
        await loadData(true);
        await refreshEmployees();
      }
    } finally {
      setSavingEmp(false);
    }
  };

  const handleDeleteEmployee = async (emp: TeamEmployeeRecord) => {
    if (!confirm(`Remove ${emp.name} from the team?`)) return;
    const res = await fetch(`/api/employees/${emp.id}`, { method: "DELETE" });
    if (res.ok) {
      setMessage({ type: "ok", text: `Removed ${emp.name}.` });
      setSelectedEmp(null);
      invalidateCacheDomains([
        "employees",
        "pods",
        "roster",
        "overview",
        "insights",
        "bandwidth",
        "brands",
        "suggestions",
      ]);
      await loadData(true);
      await refreshEmployees();
    } else {
      const json = await res.json();
      setMessage({ type: "err", text: json.error ?? "Could not remove." });
    }
  };

  const handleCreatePod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!podName.trim()) return;
    setSavingPod(true);
    try {
      const res = await fetch("/api/pods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: podName.trim(),
          description: podDesc.trim() || null,
          leadId: podLeadId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: json.error ?? "Could not create pod." });
      } else {
        setPodName("");
        setPodDesc("");
        setPodLeadId("");
        invalidateCacheDomains(["pods", "employees", "brands", "overview", "roster"]);
        await loadData(true);
      }
    } finally {
      setSavingPod(false);
    }
  };

  const toggleSkill = (processId: string) => {
    setEmpForm((prev) => {
      const exists = prev.skills.some((s) => s.processId === processId);
      return {
        ...prev,
        skills: exists
          ? prev.skills.filter((s) => s.processId !== processId)
          : [...prev.skills, { processId, proficiency: "TRAINED" }],
      };
    });
  };

  const freeCount = employees.filter((e) => e.bandwidth?.isFreeToAssign).length;

  if (viewMode === "EMPLOYEE") {
    return (
      <div className="surface-card p-8 text-center space-y-4">
        <PageHeaderConfig
          title="Team"
          subtitle="Team directory and workload controls are for Managers."
          helpAnchor="roster"
        />
        <Users className="mx-auto h-8 w-8 text-[var(--text-muted)]" aria-hidden="true" />
        <p className="text-[15px] text-[var(--text-muted)]">
          Switch to My Schedule to view your shifts and assigned brands.
        </p>
        <Link
          href="/roster"
          className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 py-2.5 text-[14px] font-bold text-[var(--accent-primary-text)]"
        >
          Open My Schedule
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeaderConfig
        title="Team"
        subtitle={`See who is free to assign (${freeCount} under 70% load), busy or away.`}
        helpAnchor="team"
        actions={
          viewMode === "MANAGER" ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPodsModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
              >
                <Layers className="h-3.5 w-3.5" />
                Pods ({pods.length})
              </button>
              <MagneticWrap>
                <button
                  type="button"
                  onClick={openNewEmployee}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] hover:opacity-90"
                >
                  <Plus className="h-4 w-4" />
                  Add team member
                </button>
              </MagneticWrap>
            </div>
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

      {/* Search, Filter Chips & More Options */}
      <section className="surface-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, EMP ID, pod, skill or brand..."
              aria-label="Search team"
              className="w-full rounded-full border border-[var(--border-subtle)] bg-[var(--accent-soft)]/50 py-2 pl-10 pr-9 text-[15px] text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:bg-[var(--bg-card-solid)] focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                aria-label="Clear team search"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-main)]"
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
            { id: "ALL", label: "Everyone" },
            { id: "FREE_TO_ASSIGN", label: "Free to assign" },
            { id: "PARTIALLY_AVAILABLE", label: "Busy" },
            { id: "FULLY_OCCUPIED", label: "Full" },
            { id: "ON_LEAVE", label: "On leave" },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setAvailabilityFilter(pill.id)}
              className={`min-h-[40px] rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors ${
                availabilityFilter === pill.id
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              {pill.label}
            </button>
          ))}
          <span className="ml-auto text-[13px] text-[var(--text-muted)]">
            Showing {visibleEmployees.length} of {employees.length}
          </span>
        </div>

        {showMoreOptions && (
          <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-3">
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

            <select
              aria-label="Filter by brand"
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3.5 py-2 text-[13px] font-semibold text-[var(--text-main)]"
            >
              <option value="ALL">All brands</option>
              {brandOptions.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-full bg-[var(--accent-soft)] p-1" role="group" aria-label="View layout">
              <button
                type="button"
                onClick={() => setViewLayout("grid")}
                aria-label="Grid view"
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[13px] font-semibold transition-colors ${
                  viewLayout === "grid"
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                Grid
              </button>
              <button
                type="button"
                onClick={() => setViewLayout("list")}
                aria-label="List view"
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[13px] font-semibold transition-colors ${
                  viewLayout === "list"
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                }`}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                List
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Team Directory: Card Grid or List */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="surface-card h-48 animate-pulse"
            />
          ))}
        </div>
      ) : visibleEmployees.length === 0 ? (
        <div className="surface-card p-12 text-center space-y-2">
          <Users className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
          <p className="text-sm font-medium text-[var(--text-main)]">No one matches your search</p>
          <p className="text-xs text-[var(--text-muted)]">
            Clear your search or try switching the pod, brand or availability filter.
          </p>
        </div>
      ) : viewLayout === "list" ? (
        <section className="surface-card no-hover-lift overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <th className="px-4 py-3 font-semibold">Team member</th>
                <th className="px-4 py-3 font-semibold">Pod</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Availability</th>
                <th className="px-4 py-3 font-semibold">Brands &amp; skills</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {visibleEmployees.map((emp) => {
                const bw = emp.bandwidth;
                const brandCount = new Set(emp.assignments.map((a) => a.brandProcess.brand.id)).size;
                const initials = emp.name
                  .split(" ")
                  .map((p) => p[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase();
                const badge = bw?.isFreeToAssign
                  ? {
                      text: "Free to assign",
                      cls: "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)]",
                    }
                  : bw?.availabilityStatus === "ON_LEAVE"
                  ? {
                      text: "On leave",
                      cls: "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)]",
                    }
                  : bw?.availabilityStatus === "INACTIVE"
                  ? {
                      text: "Inactive",
                      cls: "bg-[var(--status-gap-bg)] text-[var(--status-gap-text)]",
                    }
                  : {
                      text: "Busy",
                      cls: "bg-[var(--accent-soft)] text-[var(--text-main)]",
                    };
                return (
                  <tr
                    key={emp.id}
                    onClick={() => {
                      setDrawerDefaultTab("overview");
                      setSelectedEmp(emp);
                    }}
                    className="cursor-pointer hover:bg-[var(--accent-soft)]/40"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-dark)] text-xs font-bold text-[var(--accent-primary)]">
                          {initials}
                        </span>
                        <div>
                          <p className="font-semibold text-[var(--text-main)]">{emp.name}</p>
                          <p className="text-xs text-[var(--text-muted)]">
                            {emp.roleTitle} · {emp.employeeCode ?? "—"}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[var(--text-main)]">{emp.pod?.name ?? "No pod"}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
                        {badge.text}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--text-main)]">
                      {bw ? `${bw.availablePercent}% free` : "—"}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-muted)]">
                      {brandCount} {brandCount === 1 ? "brand" : "brands"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDrawerDefaultTab("overview");
                          setSelectedEmp(emp);
                        }}
                        className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-1 font-semibold text-[var(--text-main)] hover:bg-[var(--accent-soft)]"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ) : (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleEmployees.map((emp) => {
            const bw = emp.bandwidth;
            const brandCount = new Set(
              emp.assignments.map((a) => a.brandProcess.brand.id)
            ).size;
            const initials = emp.name
              .split(" ")
              .map((p) => p[0])
              .join("")
              .slice(0, 2)
              .toUpperCase();

            const badge = bw?.isFreeToAssign
              ? {
                  text: "Free to assign",
                  cls: "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)]",
                }
              : bw?.availabilityStatus === "ON_LEAVE"
              ? {
                  text: "On leave",
                  cls: "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)]",
                }
              : bw?.availabilityStatus === "FULLY_OCCUPIED"
              ? {
                  text: "Busy",
                  cls: "bg-[var(--status-gap-bg)] text-[var(--status-gap-text)]",
                }
              : bw?.availabilityStatus === "INACTIVE"
              ? {
                  text: "Inactive",
                  cls: "bg-[var(--status-gap-bg)] text-[var(--status-gap-text)]",
                }
              : {
                  text: "Busy",
                  cls: "bg-[var(--accent-soft)] text-[var(--text-main)]",
                };

            const menuOpen = openMenuEmpId === emp.id;

            return (
              <div key={emp.id}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setOpenMenuEmpId(null);
                    setDrawerDefaultTab("overview");
                    setSelectedEmp(emp);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setDrawerDefaultTab("overview");
                      setSelectedEmp(emp);
                    }
                  }}
                  className="surface-card relative text-left p-5 cursor-pointer hover:shadow-md transition-all space-y-4 h-full"
                >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--bg-dark)] text-xs font-bold text-[var(--accent-primary)]">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--text-main)]">
                        {emp.name}
                      </p>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {emp.roleTitle} · {emp.pod?.name ?? "No pod"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                    <div className="relative">
                      <button
                        type="button"
                        aria-label={`More actions for ${emp.name}`}
                        aria-expanded={menuOpen}
                        onClick={(e) => {
                          e.stopPropagation();
                          openMenuBtnRef.current = e.currentTarget;
                          setOpenMenuEmpId(menuOpen ? null : emp.id);
                        }}
                        className="rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-main)]"
                      >
                        <MoreVertical className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>

                {bw && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--text-muted)]">Availability</span>
                      <span className="font-semibold text-[var(--text-main)]">
                        {bw.availablePercent}% free
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--accent-soft)]">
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
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs">
                  <span className="font-medium text-[var(--text-muted)]">
                    {brandCount} {brandCount === 1 ? "brand" : "brands"}
                  </span>
                  {fairnessMap[emp.id] && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-covered)]">
                      <Award className="h-3.5 w-3.5" aria-hidden="true" />
                      Fairness {fairnessMap[emp.id].fairnessScore}
                    </span>
                  )}
                </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {(() => {
        const menuEmp = employees.find((e) => e.id === openMenuEmpId) ?? null;
        return (
          <FloatingPopover
            open={Boolean(menuEmp)}
            onClose={() => setOpenMenuEmpId(null)}
            anchorRef={openMenuBtnRef}
            align="right"
            widthClass="w-44"
            className="p-1.5 text-xs"
            ariaLabel={menuEmp ? `Actions for ${menuEmp.name}` : "Member actions"}
          >
            {menuEmp && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuEmpId(null);
                    setDrawerDefaultTab("overview");
                    setSelectedEmp(menuEmp);
                  }}
                  className="w-full text-left rounded-xl px-3 py-2 font-medium text-[var(--text-main)] hover:bg-[var(--accent-soft)]"
                >
                  View profile
                </button>
                {viewMode === "MANAGER" && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuEmpId(null);
                      openEditEmployee(menuEmp);
                    }}
                    className="w-full text-left rounded-xl px-3 py-2 font-medium text-[var(--text-main)] hover:bg-[var(--accent-soft)]"
                  >
                    Edit details
                  </button>
                )}
              </>
            )}
          </FloatingPopover>
        );
      })()}

      {/* 6-Tab Profile Drawer */}
      <EmployeeProfileDrawer
        key={`${selectedEmp?.id ?? "none"}-${drawerDefaultTab}`}
        employee={selectedEmp}
        fairnessScore={selectedEmp ? fairnessMap[selectedEmp.id] ?? null : null}
        isManager={viewMode === "MANAGER"}
        defaultTab={drawerDefaultTab}
        onClose={() => setSelectedEmp(null)}
        onEdit={(emp) => openEditEmployee(emp)}
        onDelete={(emp) => void handleDeleteEmployee(emp)}
        onDataChanged={() => {
          invalidateCacheDomains([
            "employees",
            "brands",
            "bandwidth",
            "roster",
            "overview",
            "insights",
            "suggestions",
          ]);
          void loadData(true);
        }}
      />

      {/* Add / Edit Modal */}
      {empModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingEmp ? "Edit team member" : "Add team member"}
          onClick={(e) => {
            if (e.target === e.currentTarget) setEmpModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <h2 className="text-lg font-bold text-zinc-900">
                {editingEmp ? `Edit ${editingEmp.name}` : "Add team member"}
              </h2>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                aria-label="Close modal"
                className="rounded-full p-1.5 text-zinc-400 hover:bg-[var(--bg-page)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="mt-4 space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">
                    Full name <span className="text-red-600">*</span>
                  </label>
                  <input
                    required
                    value={empForm.name}
                    onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">
                    Email <span className="text-red-600">*</span>
                  </label>
                  <input
                    required
                    type="email"
                    value={empForm.email}
                    onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">
                    Code
                  </label>
                  <input
                    value={empForm.employeeCode}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, employeeCode: e.target.value })
                    }
                    placeholder="Auto (EMP-xxx)"
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">Role</label>
                  <input
                    value={empForm.roleTitle}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, roleTitle: e.target.value })
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">Pod</label>
                  <select
                    value={empForm.podId}
                    onChange={(e) => setEmpForm({ ...empForm, podId: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm bg-white"
                  >
                    <option value="">No Pod</option>
                    {pods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">
                    Rest schedule
                  </label>
                  <select
                    value={empForm.weeklyOffMode}
                    onChange={(e) =>
                      setEmpForm({
                        ...empForm,
                        weeklyOffMode: e.target.value as typeof empForm.weeklyOffMode,
                      })
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm bg-white"
                  >
                    {Object.entries(WEEKLY_OFF_MODE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">
                    Days off / wk
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={3}
                    value={empForm.weeklyOffCount}
                    onChange={(e) =>
                      setEmpForm({
                        ...empForm,
                        weeklyOffCount: Number(e.target.value) || 1,
                      })
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">
                    Daily load limit
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={empForm.dailyWorkloadLimit}
                    onChange={(e) =>
                      setEmpForm({
                        ...empForm,
                        dailyWorkloadLimit: Number(e.target.value) || 5,
                      })
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 mb-1">
                  Preferred off days
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {DAY_NAMES.map((d, idx) => {
                    const active = empForm.preferredOffDays.includes(idx);
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() =>
                          setEmpForm((prev) => ({
                            ...prev,
                            preferredOffDays: active
                              ? prev.preferredOffDays.filter((x) => x !== idx)
                              : [...prev.preferredOffDays, idx],
                          }))
                        }
                        className={`rounded-full px-3 py-1 font-semibold border ${
                          active
                            ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)] border-transparent"
                            : "bg-[var(--bg-card-solid)] text-[var(--text-muted)] border-[var(--border-subtle)]"
                        }`}
                      >
                        {d}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 mb-1">
                  Trained processes
                </label>
                <div className="flex flex-wrap gap-2">
                  {processes.map((proc) => {
                    const checked = empForm.skills.some((s) => s.processId === proc.id);
                    return (
                      <label
                        key={proc.id}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 cursor-pointer font-semibold ${
                          checked
                            ? "border-emerald-300 bg-[var(--status-covered-bg)] text-[var(--status-covered-text)]"
                            : "border-[var(--border-subtle)] text-zinc-600"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSkill(proc.id)}
                        />
                        {proc.code}
                      </label>
                    );
                  })}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 font-semibold text-zinc-700">
                <input
                  type="checkbox"
                  checked={empForm.isActive}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, isActive: e.target.checked })
                  }
                />
                Active team member
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
                  className="rounded-full border border-[var(--border-subtle)] px-4 py-2 font-semibold text-zinc-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEmp}
                  className="rounded-full bg-[var(--accent-primary)] px-5 py-2 font-bold text-[var(--accent-primary-text)]"
                >
                  {savingEmp ? "Saving..." : editingEmp ? "Save changes" : "Add person"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pods Modal */}
      {podsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Manage pods"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPodsModalOpen(false);
          }}
        >
          <div className="w-full max-w-2xl rounded-2xl border border-[var(--border-subtle)] bg-white p-6 shadow-2xl max-h-[85vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <h2 className="text-lg font-bold text-zinc-900">Pods &amp; Leads</h2>
              <button
                type="button"
                onClick={() => setPodsModalOpen(false)}
                aria-label="Close modal"
                className="rounded-full p-1.5 text-zinc-400 hover:bg-[var(--bg-page)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {pods.map((pod) => (
                <div
                  key={pod.id}
                  className="rounded-2xl border border-[var(--border-subtle)] p-4 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-zinc-900">{pod.name}</p>
                    <Shield className="h-4 w-4 text-emerald-600" />
                  </div>
                  <p className="text-zinc-600">
                    Lead: <strong>{pod.lead?.name ?? "Unassigned"}</strong>
                  </p>
                  <p className="text-zinc-500">
                    {pod._count.employees} people · {pod._count.brands} brands
                  </p>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleCreatePod}
              className="rounded-2xl bg-[var(--bg-page)] p-4 space-y-3 text-xs"
            >
              <p className="font-bold text-zinc-900">Add a new pod</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  required
                  value={podName}
                  onChange={(e) => setPodName(e.target.value)}
                  placeholder="Pod name"
                  className="rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2"
                />
                <input
                  value={podDesc}
                  onChange={(e) => setPodDesc(e.target.value)}
                  placeholder="Focus (optional)"
                  className="rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2"
                />
                <select
                  value={podLeadId}
                  onChange={(e) => setPodLeadId(e.target.value)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2"
                >
                  <option value="">Choose pod lead (optional)</option>
                  {employees
                    .filter((e) => e.isActive && !e.ledPod)
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={savingPod}
                className="rounded-full bg-[var(--accent-primary)] px-4 py-2 font-bold text-[var(--accent-primary-text)]"
              >
                {savingPod ? "Creating..." : "Create pod"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
