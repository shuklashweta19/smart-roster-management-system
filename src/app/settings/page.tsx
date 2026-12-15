"use client";

import React from "react";
import { ShieldCheck, UserCheck, CalendarRange } from "lucide-react";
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
          <h2 className="type-section-heading">Workspace view</h2>
          <p className="type-helper mt-1">
            Switch between Manager and Employee view or choose your active person and schedule month.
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
            <ShieldCheck className="h-5 w-5 text-[var(--text-primary)] mt-0.5 shrink-0" />
            <div>
              <p className="text-[15px] font-semibold">Manager view</p>
              <p className="mt-0.5 text-[13px] opacity-85">
                Build schedules, fix coverage gaps, manage team &amp; brands and review leave.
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
            <UserCheck className="h-5 w-5 text-[var(--text-primary)] mt-0.5 shrink-0" />
            <div>
              <p className="text-[15px] font-semibold">Employee view</p>
              <p className="mt-0.5 text-[13px] opacity-85">
                Check in daily, update tasks, view your calendar and read feedback.
              </p>
            </div>
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 pt-2">
          <div>
            <label
              htmlFor="settings-emp"
              className="block text-[13px] font-semibold text-[var(--text-primary)] mb-1.5"
            >
              Acting person (in Employee view)
            </label>
            <select
              id="settings-emp"
              value={selectedEmployeeId}
              onChange={(e) => setSelectedEmployeeId(e.target.value)}
              className="w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-4 py-2 text-[15px] text-[var(--text-primary)]"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeCode ? `${e.employeeCode} · ` : ""}
                  {e.name} ({e.podName ?? "No pod"})
                </option>
              ))}
            </select>
            {selectedEmployee && (
              <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                Active: {selectedEmployee.name} · {selectedEmployee.roleTitle}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="settings-month"
              className="block text-[13px] font-semibold text-[var(--text-primary)] mb-1.5"
            >
              Default schedule month
            </label>
            <div className="flex items-center gap-2">
              <CalendarRange className="h-4 w-4 text-[var(--text-muted)]" />
              <input
                id="settings-month"
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  if (e.target.value) setSelectedMonth(e.target.value);
                }}
                className="w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-4 py-2 text-[15px] text-[var(--text-primary)]"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
