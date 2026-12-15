"use client";

import React from "react";
import { ShieldCheck, UserCheck, CalendarRange, CheckCircle2 } from "lucide-react";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";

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
      <PageHeaderConfig
        title="Settings"
        subtitle="Switch between Manager and Employee views or change your default month."
        helpAnchor="settings"
      />

      <section className="surface-card p-6 space-y-5">
        <div>
          <h2 className="text-base font-medium text-[var(--text-main)]">Workspace view</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Try both roles at any time to preview how managers and specialists experience the workspace.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setViewMode("MANAGER")}
            className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors ${
              viewMode === "MANAGER"
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-card-solid)] hover:bg-[var(--accent-soft)]/60"
            }`}
          >
            <ShieldCheck className="h-5 w-5 text-[var(--text-main)] mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-[var(--text-main)]">Manager view</p>
              <p className="mt-0.5 text-xs opacity-85">
                Build schedules, manage pods &amp; brands, review gaps, assign tasks and send private feedback.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setViewMode("EMPLOYEE")}
            className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors ${
              viewMode === "EMPLOYEE"
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-card-solid)] hover:bg-[var(--accent-soft)]/60"
            }`}
          >
            <UserCheck className="h-5 w-5 text-[var(--text-main)] mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-[var(--text-main)]">Employee view</p>
              <p className="mt-0.5 text-xs opacity-85">
                Check in daily, start assigned tasks, view your schedule calendar and read feedback.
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
              Acting person (in Employee view)
            </label>
            <select
              id="settings-emp"
              value={selectedEmployeeId}
              onChange={(e) => setSelectedEmployeeId(e.target.value)}
              className="w-full rounded-full border border-[var(--border-subtle)] bg-white px-4 py-2 text-sm text-zinc-900"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeCode ? `${e.employeeCode} · ` : ""}
                  {e.name} ({e.podName ?? "No pod"})
                </option>
              ))}
            </select>
            {selectedEmployee && (
              <p className="mt-1 text-[11px] text-zinc-500">
                Active: {selectedEmployee.name} · {selectedEmployee.roleTitle}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="settings-month"
              className="block text-xs font-semibold text-zinc-700 mb-1.5"
            >
              Default schedule month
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
                className="w-full rounded-full border border-[var(--border-subtle)] bg-white px-4 py-2 text-sm text-zinc-900"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-[var(--border-subtle)] bg-white p-6">
        <div className="flex items-center gap-2 text-sm font-bold text-zinc-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <span>Built-in protections</span>
        </div>
        <ul className="mt-3 space-y-2 text-xs text-zinc-600 list-disc pl-5">
          <li>Approved leave, process training, daily workload limits and weekly rest rules are never silently skipped.</li>
          <li>Daily check-ins and attendance stay completely separate from the planned schedule.</li>
          <li>Private manager feedback is only visible to managers and the person it was written for.</li>
        </ul>
      </section>
    </div>
  );
}
