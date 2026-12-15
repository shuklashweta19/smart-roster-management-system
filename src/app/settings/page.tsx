"use client";

import React from "react";
import { ShieldCheck, UserCheck, CalendarRange, CheckCircle2 } from "lucide-react";
import { useViewMode } from "@/components/ViewModeContext";

export default function SettingsPage() {
  const {
    viewMode,
    setViewMode,
    selectedEmployeeId,
    setSelectedEmployeeId,
    employees,
    selectedMonth,
    setSelectedMonth,
  } = useViewMode();

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId);

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
          Workspace Settings
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          Configure your active workspace role, acting employee account, and default roster month.
        </p>
      </div>

      <section className="rounded-2xl border border-[#E9EBEA] bg-white p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">
            Role &amp; Workspace Mode
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Switch between Operations Manager (full administrative permissions) and Employee View (personal schedule, tasks, check-in, and private feedback).
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setViewMode("MANAGER")}
            className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors ${
              viewMode === "MANAGER"
                ? "border-[#55D99A] bg-[#55D99A]/10"
                : "border-[#E9EBEA] hover:bg-[#F5F6F5]"
            }`}
          >
            <ShieldCheck className="h-5 w-5 text-[#065F46] mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-zinc-900">Operations Manager</p>
              <p className="mt-0.5 text-xs text-zinc-600">
                Manage employees, pods, brands, generate rosters, review conflicts, and assign tasks.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setViewMode("EMPLOYEE")}
            className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors ${
              viewMode === "EMPLOYEE"
                ? "border-[#B9A0F5] bg-[#B9A0F5]/15"
                : "border-[#E9EBEA] hover:bg-[#F5F6F5]"
            }`}
          >
            <UserCheck className="h-5 w-5 text-[#4C1D95] mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-zinc-900">Employee View</p>
              <p className="mt-0.5 text-xs text-zinc-600">
                Check in for attendance, update task progress, view schedule, request leave, and read feedback.
              </p>
            </div>
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 pt-2">
          <div>
            <label
              htmlFor="settings-emp"
              className="block text-xs font-semibold text-zinc-700 mb-1.5"
            >
              Acting Employee Profile (for Employee View)
            </label>
            <select
              id="settings-emp"
              value={selectedEmployeeId}
              onChange={(e) => setSelectedEmployeeId(e.target.value)}
              className="w-full rounded-xl border border-[#E9EBEA] bg-white px-3 py-2 text-sm text-zinc-900"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeCode ? `${e.employeeCode} · ` : ""}
                  {e.name} ({e.podName ?? "No Pod"})
                </option>
              ))}
            </select>
            {selectedEmployee && (
              <p className="mt-1 text-[11px] text-zinc-500">
                Currently selected: {selectedEmployee.name} · {selectedEmployee.roleTitle}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="settings-month"
              className="block text-xs font-semibold text-zinc-700 mb-1.5"
            >
              Default Workspace Roster Month
            </label>
            <div className="flex items-center gap-2">
              <CalendarRange className="h-4 w-4 text-zinc-400" />
              <input
                id="settings-month"
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  if (e.target.value) setSelectedMonth(e.target.value);
                }}
                className="w-full rounded-xl border border-[#E9EBEA] bg-white px-3 py-2 text-sm text-zinc-900"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-[#E9EBEA] bg-white p-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
          <CheckCircle2 className="h-4 w-4 text-[#065F46]" />
          <span>Active Scheduling &amp; Security Guarantees</span>
        </div>
        <ul className="mt-3 space-y-2 text-xs text-zinc-600 list-disc pl-5">
          <li>Hard constraints (approved leave, daily workload limits, skill qualifications, min 1 weekly off) are strictly enforced.</li>
          <li>Roster Status (W) and Attendance (Present/Absent/Late/Half-Day) remain strictly separated across tables and reports.</li>
          <li>Employee private feedback is scoped solely to the recipient employee and authorized managers.</li>
        </ul>
      </section>
    </div>
  );
}
