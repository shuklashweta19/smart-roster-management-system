"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Search,
  Users,
  Layers,
  Award,
  X,
  Shield,
} from "lucide-react";
import { useViewMode } from "@/components/ViewModeContext";
import {
  EmployeeProfileDrawer,
  type TeamEmployeeRecord,
} from "@/components/EmployeeProfileDrawer";
import { DAY_NAMES, WEEKLY_OFF_MODE_LABELS } from "@/lib/types";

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
  const [employees, setEmployees] = useState<TeamEmployeeRecord[]>([]);
  const [pods, setPods] = useState<PodItem[]>([]);
  const [processes, setProcesses] = useState<ProcessItem[]>([]);
  const [fairnessMap, setFairnessMap] = useState<Record<string, FairnessRow>>({});
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Filters with debounced search
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [podFilter, setPodFilter] = useState("ALL");
  const [availabilityFilter, setAvailabilityFilter] = useState("ALL");

  // Drawers & Modals
  const [selectedEmp, setSelectedEmp] = useState<TeamEmployeeRecord | null>(null);
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<TeamEmployeeRecord | null>(null);
  const [podsModalOpen, setPodsModalOpen] = useState(false);

  // Employee Form State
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
    skills: [] as Array<{ processId: string; proficiency: "TRAINED" | "EXPERT" | "LEAD" }>,
  });
  const [savingEmp, setSavingEmp] = useState(false);

  // Pod Form State
  const [podName, setPodName] = useState("");
  const [podDesc, setPodDesc] = useState("");
  const [podLeadId, setPodLeadId] = useState("");
  const [savingPod, setSavingPod] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput), 200);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [eRes, pRes, prRes, insRes] = await Promise.all([
        fetch("/api/employees"),
        fetch("/api/pods"),
        fetch("/api/processes"),
        fetch(`/api/insights?month=${encodeURIComponent(selectedMonth)}`),
      ]);
      if (eRes.ok) {
        const list: TeamEmployeeRecord[] = await eRes.json();
        setEmployees(list);
        setSelectedEmp((prev) =>
          prev ? list.find((x) => x.id === prev.id) ?? null : null
        );
      }
      if (pRes.ok) setPods(await pRes.json());
      if (prRes.ok) setProcesses(await prRes.json());
      if (insRes.ok) {
        const ins = await insRes.json();
        const map: Record<string, FairnessRow> = {};
        for (const row of ins.fairnessScores ?? []) {
          map[row.employeeId] = row;
        }
        setFairnessMap(map);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedMonth]);

  useEffect(() => {
    let active = true;
    (async () => {
      await Promise.resolve();
      if (active) await loadData();
    })();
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

  const visibleEmployees = useMemo(() => {
    const scoped =
      viewMode === "EMPLOYEE" && selectedEmployeeId
        ? employees.filter((e) => e.id === selectedEmployeeId)
        : employees;

    const q = debouncedSearch.trim().toLowerCase();
    return scoped.filter((emp) => {
      if (podFilter !== "ALL" && emp.podId !== podFilter) return false;
      if (
        availabilityFilter !== "ALL" &&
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
  }, [employees, viewMode, selectedEmployeeId, debouncedSearch, podFilter, availabilityFilter]);

  const openNewEmployee = () => {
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
  };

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
        setMessage({ type: "err", text: json.error ?? "Failed to save employee." });
      } else {
        setMessage({
          type: "ok",
          text: `${editingEmp ? "Updated" : "Added"} ${json.name}.`,
        });
        setEmpModalOpen(false);
        await loadData();
        await refreshEmployees();
      }
    } finally {
      setSavingEmp(false);
    }
  };

  const handleDeleteEmployee = async (emp: TeamEmployeeRecord) => {
    if (!confirm(`Delete ${emp.name}? This will remove their schedule entries.`)) return;
    const res = await fetch(`/api/employees/${emp.id}`, { method: "DELETE" });
    if (res.ok) {
      setMessage({ type: "ok", text: `Deleted ${emp.name}.` });
      setSelectedEmp(null);
      await loadData();
      await refreshEmployees();
    } else {
      const json = await res.json();
      setMessage({ type: "err", text: json.error ?? "Delete failed." });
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
        setMessage({ type: "err", text: json.error ?? "Failed to create pod." });
      } else {
        setPodName("");
        setPodDesc("");
        setPodLeadId("");
        await loadData();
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            Employees &amp; Capacity Directory
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Search specialists, inspect real-time bandwidth, review fairness scores, and manage pods.
          </p>
        </div>

        {viewMode === "MANAGER" && (
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => setPodsModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E9EBEA] bg-white px-3.5 py-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <Layers className="h-4 w-4 text-zinc-500" />
              Pods &amp; Leads ({pods.length})
            </button>
            <button
              type="button"
              onClick={openNewEmployee}
              className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-4 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              <Plus className="h-4 w-4 text-[#55D99A]" />
              Add Employee
            </button>
          </div>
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
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by name, EMP ID, pod, skill, or assigned brand..."
            aria-label="Search employees"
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
          aria-label="Filter by availability"
          value={availabilityFilter}
          onChange={(e) => setAvailabilityFilter(e.target.value)}
          className="rounded-xl border border-[#E9EBEA] bg-white px-3 py-2 text-xs font-medium text-zinc-700"
        >
          <option value="ALL">All Availability</option>
          <option value="AVAILABLE">Available</option>
          <option value="PARTIALLY_AVAILABLE">Partially Available</option>
          <option value="FULLY_OCCUPIED">Fully Occupied</option>
          <option value="ON_LEAVE">On Leave</option>
          <option value="INACTIVE">Inactive</option>
        </select>
      </section>

      {/* Concise Employee Profile Cards */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-2xl border border-[#E9EBEA] bg-white"
            />
          ))}
        </div>
      ) : visibleEmployees.length === 0 ? (
        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-12 text-center">
          <Users className="mx-auto h-8 w-8 text-zinc-400" />
          <p className="mt-3 text-sm font-semibold text-zinc-900">
            No employees match your filters
          </p>
        </div>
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
            const availLabel =
              bw?.availabilityStatus === "AVAILABLE"
                ? { text: "Available", cls: "bg-[#55D99A]/20 text-[#065F46]" }
                : bw?.availabilityStatus === "PARTIALLY_AVAILABLE"
                ? { text: "Partial", cls: "bg-[#B9A0F5]/20 text-[#4C1D95]" }
                : bw?.availabilityStatus === "ON_LEAVE"
                ? { text: "On Leave", cls: "bg-amber-100 text-amber-800" }
                : bw?.availabilityStatus === "FULLY_OCCUPIED"
                ? { text: "Fully Occupied", cls: "bg-zinc-100 text-zinc-700" }
                : { text: "Inactive", cls: "bg-red-50 text-red-700" };

            return (
              <button
                key={emp.id}
                type="button"
                onClick={() => setSelectedEmp(emp)}
                className="text-left rounded-2xl border border-[#E9EBEA] bg-white p-5 hover:border-zinc-400 transition-all space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#111111] text-xs font-bold text-[#55D99A]">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-zinc-900">
                        {emp.name}
                      </p>
                      <p className="truncate text-xs text-zinc-500">
                        {emp.employeeCode ?? "—"} · {emp.roleTitle}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${availLabel.cls}`}
                  >
                    {availLabel.text}
                  </span>
                </div>

                {/* Bandwidth Meter */}
                {bw && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-500">
                        {emp.pod?.name ?? "No Pod"}
                        {emp.ledPod ? " · Pod Lead" : ""}
                      </span>
                      <span className="font-semibold text-zinc-800">
                        Available: {bw.availablePercent}% · Occupied: {bw.occupiedPercent}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100">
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
                  </div>
                )}

                <div className="flex items-center justify-between pt-1 border-t border-[#E9EBEA] text-xs text-zinc-600">
                  <span>{brandCount} brands</span>
                  <span>{emp.activeTasksCount ?? 0} active tasks</span>
                  {fairnessMap[emp.id] && (
                    <span className="inline-flex items-center gap-1 font-medium text-[#065F46]">
                      <Award className="h-3.5 w-3.5" />
                      {fairnessMap[emp.id].fairnessScore}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* Employee Full Profile + Feedback + Allocation Drawer */}
      <EmployeeProfileDrawer
        employee={selectedEmp}
        fairnessScore={selectedEmp ? fairnessMap[selectedEmp.id] ?? null : null}
        isManager={viewMode === "MANAGER"}
        onClose={() => setSelectedEmp(null)}
        onEdit={(emp) => openEditEmployee(emp)}
        onDelete={(emp) => void handleDeleteEmployee(emp)}
        onDataChanged={() => void loadData()}
      />

      {/* Add / Edit Employee Modal */}
      {empModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingEmp ? "Edit employee" : "Add employee"}
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#E9EBEA] bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E9EBEA]">
              <h2 className="text-lg font-bold text-zinc-900">
                {editingEmp ? `Edit ${editingEmp.name}` : "Add Employee"}
              </h2>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="mt-4 space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">
                    Full Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    required
                    value={empForm.name}
                    onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })}
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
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
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">
                    Employee ID
                  </label>
                  <input
                    value={empForm.employeeCode}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, employeeCode: e.target.value })
                    }
                    placeholder="Auto (EMP-xxx)"
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">Role</label>
                  <input
                    value={empForm.roleTitle}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, roleTitle: e.target.value })
                    }
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">Pod</label>
                  <select
                    value={empForm.podId}
                    onChange={(e) => setEmpForm({ ...empForm, podId: e.target.value })}
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm bg-white"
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
                    Weekly Off Mode
                  </label>
                  <select
                    value={empForm.weeklyOffMode}
                    onChange={(e) =>
                      setEmpForm({
                        ...empForm,
                        weeklyOffMode: e.target.value as typeof empForm.weeklyOffMode,
                      })
                    }
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm bg-white"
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
                    Weekly Offs / Week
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
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">
                    Daily Workload Limit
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
                    className="w-full rounded-xl border border-[#E9EBEA] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 mb-1">
                  Preferred Off Days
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
                        className={`rounded-lg px-2.5 py-1 font-medium border ${
                          active
                            ? "bg-[#111111] text-[#55D99A] border-[#111111]"
                            : "bg-white text-zinc-600 border-[#E9EBEA]"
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
                  Qualified Processes
                </label>
                <div className="flex flex-wrap gap-2">
                  {processes.map((proc) => {
                    const checked = empForm.skills.some((s) => s.processId === proc.id);
                    return (
                      <label
                        key={proc.id}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 cursor-pointer ${
                          checked
                            ? "border-[#55D99A] bg-[#55D99A]/15 text-[#065F46]"
                            : "border-[#E9EBEA] text-zinc-600"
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

              <label className="inline-flex items-center gap-2 font-medium text-zinc-700">
                <input
                  type="checkbox"
                  checked={empForm.isActive}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, isActive: e.target.checked })
                  }
                />
                Employee is Active
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E9EBEA]">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
                  className="rounded-xl border border-[#E9EBEA] px-4 py-2 font-medium text-zinc-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEmp}
                  className="rounded-xl bg-[#111111] px-4 py-2 font-semibold text-white"
                >
                  {savingEmp ? "Saving..." : editingEmp ? "Save Changes" : "Create Employee"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pods & Leads Management Modal */}
      {podsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Manage pods and pod leads"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-[#E9EBEA] bg-white p-6 shadow-2xl max-h-[85vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#E9EBEA]">
              <h2 className="text-lg font-bold text-zinc-900">Pods &amp; Pod Leads</h2>
              <button
                type="button"
                onClick={() => setPodsModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {pods.map((pod) => (
                <div
                  key={pod.id}
                  className="rounded-2xl border border-[#E9EBEA] p-4 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-zinc-900">{pod.name}</p>
                    <Shield className="h-4 w-4 text-[#065F46]" />
                  </div>
                  <p className="text-zinc-500">
                    Lead: <strong>{pod.lead?.name ?? "Unassigned"}</strong>
                  </p>
                  <p className="text-zinc-500">
                    {pod._count.employees} employees · {pod._count.brands} brands
                  </p>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleCreatePod}
              className="rounded-2xl bg-[#F5F6F5] p-4 space-y-3 text-xs"
            >
              <p className="font-semibold text-zinc-900">Create New Pod</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  required
                  value={podName}
                  onChange={(e) => setPodName(e.target.value)}
                  placeholder="Pod name (e.g. Pod Echo)"
                  className="rounded-xl border border-[#E9EBEA] bg-white px-3 py-2"
                />
                <input
                  value={podDesc}
                  onChange={(e) => setPodDesc(e.target.value)}
                  placeholder="Focus area (optional)"
                  className="rounded-xl border border-[#E9EBEA] bg-white px-3 py-2"
                />
                <select
                  value={podLeadId}
                  onChange={(e) => setPodLeadId(e.target.value)}
                  className="rounded-xl border border-[#E9EBEA] bg-white px-3 py-2"
                >
                  <option value="">Select Pod Lead (Optional)</option>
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
                className="rounded-xl bg-[#111111] px-4 py-2 font-semibold text-white"
              >
                {savingPod ? "Creating..." : "Create Pod"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
