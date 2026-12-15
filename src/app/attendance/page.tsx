"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, CheckCircle2, AlertCircle } from "lucide-react";
import { useViewMode } from "@/components/ViewModeContext";
import { PageHeaderConfig } from "@/components/PageHeaderContext";
import { RosterStatusPill, type RosterCode } from "@/components/RosterStatusPill";
import { EmployeeCalendar } from "@/components/EmployeeCalendar";
import type { AttendanceStatus } from "@prisma/client";

interface ComparisonRow {
  employee: {
    id: string;
    employeeCode: string | null;
    name: string;
    roleTitle: string;
    pod: { id: string; name: string } | null;
  };
  date: string;
  attendanceStatus: AttendanceStatus | null;
  checkInNote: string | null;
  markedByRole: string | null;
  markedByName: string | null;
  markedAt: string | null;
  rosterStatus: string | null;
  onApprovedLeave: boolean;
  isHoliday: boolean;
}

interface AttendanceResponse {
  summary: {
    date: string;
    month: string;
    totalEmployees: number;
    present: number;
    absent: number;
    halfDay: number;
    late: number;
    monthLeaveDays?: number;
    leaveDates?: string[];
    unmarkedOnDay: number;
    scheduledWorkingOnDay: number;
    onApprovedLeaveOnDay: number;
    weeklyOffOnDay: number;
    holidayOnDay: number;
  };
  records: Array<{
    id: string;
    date: string;
    status: AttendanceStatus;
    checkInNote: string | null;
    markedByRole: string;
    markedByName: string;
    employee: { id: string; name: string; employeeCode: string | null };
  }>;
  dailyComparison: ComparisonRow[];
}

interface PodOption {
  id: string;
  name: string;
}

const ATT_STYLE: Record<AttendanceStatus, string> = {
  PRESENT: "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)] border-emerald-200",
  LATE: "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)] border-amber-200",
  HALF_DAY:
    "bg-[var(--accent-soft)] text-[var(--text-main)] border-[var(--border-subtle)]",
  ABSENT: "bg-[var(--status-gap-bg)] text-[var(--status-gap-text)] border-red-200",
};

export default function AttendancePage() {
  const { viewMode, selectedEmployeeId, employees } = useViewMode();
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [podFilter, setPodFilter] = useState("ALL");
  const [pods, setPods] = useState<PodOption[]>([]);
  const [data, setData] = useState<AttendanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        date,
        month: date.slice(0, 7),
        viewerRole: viewMode === "MANAGER" ? "Manager" : "Employee",
      });
      if (viewMode === "EMPLOYEE" && selectedEmployeeId) {
        params.set("viewerEmployeeId", selectedEmployeeId);
      }
      if (viewMode === "MANAGER" && podFilter !== "ALL") {
        params.set("podId", podFilter);
      }

      const [attRes, podRes] = await Promise.all([
        fetch(`/api/attendance?${params.toString()}`),
        fetch("/api/pods"),
      ]);
      if (attRes.ok) setData(await attRes.json());
      if (podRes.ok) setPods(await podRes.json());
    } finally {
      setLoading(false);
    }
  }, [date, podFilter, viewMode, selectedEmployeeId]);

  useEffect(() => {
    let active = true;
    (async () => {
      await Promise.resolve();
      if (active) await loadAttendance();
    })();
    return () => {
      active = false;
    };
  }, [loadAttendance]);

  const markAttendance = async (
    employeeId: string,
    status: AttendanceStatus,
    note?: string
  ) => {
    setSavingId(employeeId);
    setMessage(null);
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId,
          date,
          status,
          checkInNote: note ?? undefined,
          actorRole: viewMode === "MANAGER" ? "Manager" : "Employee",
          actorEmployeeId: viewMode === "EMPLOYEE" ? selectedEmployeeId : undefined,
          actorName:
            viewMode === "MANAGER"
              ? "Operations Manager"
              : selectedEmployee?.name ?? "Employee",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: json.error ?? "Could not save check-in." });
      } else {
        setMessage({
          type: "ok",
          text: `Saved ${status.toLowerCase()} check-in on ${date} for ${
            json.employee?.name ?? "team member"
          }.`,
        });
        await loadAttendance();
      }
    } finally {
      setSavingId(null);
    }
  };

  const summary = data?.summary;
  const rows = data?.dailyComparison ?? [];
  const myRow = rows[0] ?? null;

  const monthKey = date.slice(0, 7);
  const [mY, mM] = monthKey.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(mY, mM, 0)).getUTCDate();
  const recordByDate = new Map(
    (data?.records ?? []).map((r) => [r.date.slice(0, 10), r.status])
  );
  const leaveDatesSet = new Set(summary?.leaveDates ?? []);
  const employeeCalDays = Array.from({ length: daysInMonth }, (_, i) => {
    const iso = `${monthKey}-${String(i + 1).padStart(2, "0")}`;
    return {
      date: iso,
      rosterStatus: leaveDatesSet.has(iso) ? ("L" as const) : null,
      attendanceStatus: recordByDate.get(iso) ?? null,
    };
  });

  return (
    <div className="space-y-6">
      <PageHeaderConfig
        title="Attendance"
        subtitle="Real daily check-ins and monthly presence, kept separate from the planned roster."
        helpAnchor="attendance"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Attendance date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white"
            />
            {viewMode === "MANAGER" && (
              <select
                aria-label="Filter by pod"
                value={podFilter}
                onChange={(e) => setPodFilter(e.target.value)}
                className="rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <option value="ALL" className="text-zinc-900">
                  All pods
                </option>
                {pods.map((p) => (
                  <option key={p.id} value={p.id} className="text-zinc-900">
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>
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

      {/* Simple 3-Number Monthly Summary + Primary Action */}
      <section className="grid gap-4 sm:grid-cols-4">
        <div className="surface-card p-5 flex flex-col justify-between gap-3">
          <div>
            <p className="text-[12px] font-semibold text-[var(--text-muted)]">
              {viewMode === "EMPLOYEE" ? "Today's check-in" : "Selected date"}
            </p>
            <p className="mt-1 text-[16px] font-semibold text-[var(--text-primary)]">
              {viewMode === "EMPLOYEE"
                ? myRow?.attendanceStatus ?? "Not checked in"
                : date}
            </p>
          </div>
          {viewMode === "EMPLOYEE" && myRow ? (
            <button
              type="button"
              disabled={savingId === myRow.employee.id}
              onClick={() =>
                void markAttendance(myRow.employee.id, "PRESENT", "Checked in present")
              }
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[15px] font-bold text-[var(--accent-primary-text)] hover:opacity-90 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {savingId === myRow.employee.id ? "Checking in..." : "Check in"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowDetails((d) => !d)}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-[15px] font-bold text-[var(--accent-primary-text)] hover:opacity-90"
            >
              <ClipboardCheck className="h-4 w-4" />
              {showDetails ? "Hide details" : "View details"}
            </button>
          )}
        </div>

        <div className="surface-card p-5">
          <p className="text-[12px] font-semibold text-[var(--text-muted)]">
            Present (this month)
          </p>
          <p className="mt-2 text-3xl font-bold text-[var(--status-covered)]">
            {summary?.present ?? 0}
          </p>
          <p className="mt-1 text-[13px] text-[var(--text-muted)]">
            Recorded check-ins
          </p>
        </div>

        <div className="surface-card p-5">
          <p className="text-[12px] font-semibold text-[var(--text-muted)]">
            Absent (this month)
          </p>
          <p className="mt-2 text-3xl font-bold text-[var(--status-gap)]">
            {summary?.absent ?? 0}
          </p>
          <p className="mt-1 text-[13px] text-[var(--text-muted)]">
            Not checked in today: {summary?.unmarkedOnDay ?? 0}
          </p>
        </div>

        <div className="surface-card p-5">
          <p className="text-[12px] font-semibold text-[var(--text-muted)]">
            {viewMode === "EMPLOYEE" ? "Leave days (this month)" : `Leave (${date})`}
          </p>
          <p className="mt-2 text-3xl font-bold text-[var(--text-primary)]">
            {viewMode === "EMPLOYEE"
              ? summary?.monthLeaveDays ?? 0
              : summary?.onApprovedLeaveOnDay ?? 0}
          </p>
          <p className="mt-1 text-[13px] text-[var(--text-muted)]">
            {viewMode === "EMPLOYEE"
              ? "Approved leave in month"
              : "Approved leave on date"}
          </p>
        </div>
      </section>

      {viewMode === "EMPLOYEE" && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setShowDetails((d) => !d)}
            className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-4 py-2 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
          >
            {showDetails ? "Hide calendar details" : "View details"}
          </button>
        </div>
      )}

      {/* Employee View: Monthly Attendance Calendar behind View details */}
      {viewMode === "EMPLOYEE" && showDetails && myRow && (
        <EmployeeCalendar
          monthKey={monthKey}
          onMonthChange={(nextM) => setDate(`${nextM}-01`)}
          days={employeeCalDays}
          mode="attendance"
          title="Monthly attendance calendar"
        />
      )}

      {/* Manager View: Daily Register Table behind View details */}
      {viewMode === "MANAGER" && showDetails && (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-zinc-500" />
              <h2 className="text-sm font-bold text-zinc-900">
                Daily check-in register ({date})
              </h2>
            </div>
            <span className="text-xs text-[var(--text-muted)]">
              {rows.length} active team members
            </span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-zinc-500">
              Loading check-ins...
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-page)] text-[var(--text-muted)]">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">Person</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Pod</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Shift plan</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Actual attendance</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Recorded by</th>
                    <th scope="col" className="px-4 py-3 font-semibold text-right">
                      Mark attendance
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {rows.map((row) => {
                    const needsAttention =
                      (row.rosterStatus === "W" || row.rosterStatus === "CO") &&
                      !row.attendanceStatus;
                    return (
                      <tr key={row.employee.id} className="hover:bg-[var(--bg-page)]/50">
                        <td className="px-4 py-3 font-bold text-zinc-900">
                          {row.employee.name}
                          {row.employee.employeeCode && (
                            <span className="ml-1.5 text-xs font-normal text-[var(--text-muted)]">
                              {row.employee.employeeCode}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-zinc-600">
                          {row.employee.pod?.name ?? "—"}
                        </td>
                        <td className="px-4 py-3">
                          {row.onApprovedLeave ? (
                            <RosterStatusPill code="L" />
                          ) : row.rosterStatus ? (
                            <RosterStatusPill code={row.rosterStatus as RosterCode} />
                          ) : (
                            <span className="text-zinc-400">No roster</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {row.attendanceStatus ? (
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                ATT_STYLE[row.attendanceStatus]
                              }`}
                            >
                              {row.attendanceStatus === "HALF_DAY"
                                ? "Half day"
                                : row.attendanceStatus.charAt(0) +
                                  row.attendanceStatus.slice(1).toLowerCase()}
                            </span>
                          ) : needsAttention ? (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                              <AlertCircle className="h-3.5 w-3.5" /> Not checked in
                            </span>
                          ) : (
                            <span className="text-zinc-400">Not checked in</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-zinc-500">
                          {row.markedByName ?? "—"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1">
                            {(["PRESENT", "LATE", "HALF_DAY", "ABSENT"] as AttendanceStatus[]).map(
                              (st) => (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={savingId === row.employee.id}
                                  onClick={() => void markAttendance(row.employee.id, st)}
                                  className={`rounded-full px-2.5 py-1 text-xs font-semibold border transition-colors ${
                                    row.attendanceStatus === st
                                      ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)] border-transparent"
                                      : "bg-[var(--bg-card-solid)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:bg-[var(--accent-soft)]"
                                  }`}
                                >
                                  {st === "HALF_DAY"
                                    ? "Half"
                                    : st.charAt(0) + st.slice(1).toLowerCase()}
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
