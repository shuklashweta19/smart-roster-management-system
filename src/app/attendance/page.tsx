"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, CheckCircle2, AlertCircle, Clock } from "lucide-react";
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
  HALF_DAY: "bg-[var(--accent-lavender-soft)] text-[#1C1C21] border-[var(--accent-lavender)]/40",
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
  const employeeCalDays = Array.from({ length: daysInMonth }, (_, i) => {
    const iso = `${monthKey}-${String(i + 1).padStart(2, "0")}`;
    return {
      date: iso,
      rosterStatus: null,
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

      {/* 4 Summary Cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--accent-lavender-soft)] p-5">
          <p className="text-xs font-semibold text-[#1C1C21]">Present (this month)</p>
          <p className="mt-2 text-3xl font-bold text-[#1C1C21]">{summary?.present ?? 0}</p>
          <p className="mt-1 text-xs text-zinc-700">
            Late: {summary?.late ?? 0} · Half day: {summary?.halfDay ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
          <p className="text-xs font-semibold text-[var(--text-muted)]">
            Not checked in ({date})
          </p>
          <p className="mt-2 text-3xl font-bold text-amber-700">
            {summary?.unmarkedOnDay ?? 0}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Absent this month: {summary?.absent ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
          <p className="text-xs font-semibold text-[var(--text-muted)]">
            Planned to work ({date})
          </p>
          <p className="mt-2 text-3xl font-bold text-zinc-900">
            {summary?.scheduledWorkingOnDay ?? 0}
          </p>
          <p className="mt-1 text-xs text-zinc-500">From generated schedule</p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
          <p className="text-xs font-semibold text-[var(--text-muted)]">
            Away / Rest ({date})
          </p>
          <p className="mt-2 text-3xl font-bold text-zinc-900">
            {(summary?.onApprovedLeaveOnDay ?? 0) +
              (summary?.weeklyOffOnDay ?? 0) +
              (summary?.holidayOnDay ?? 0)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {summary?.onApprovedLeaveOnDay ?? 0} leave · {summary?.weeklyOffOnDay ?? 0} rest
          </p>
        </div>
      </section>

      {/* Employee View: Check-in + Monthly Attendance Calendar */}
      {viewMode === "EMPLOYEE" && myRow && (
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 rounded-2xl border border-[var(--border-subtle)] bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-zinc-900">
                  Your check-in on {date}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-zinc-600">
                  <span>Shift plan:</span>
                  {myRow.rosterStatus ? (
                    <RosterStatusPill code={myRow.rosterStatus as RosterCode} />
                  ) : (
                    <span>Not scheduled</span>
                  )}
                  <span>· Actual:</span>
                  <strong>{myRow.attendanceStatus ?? "Not checked in"}</strong>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                disabled={savingId === myRow.employee.id}
                onClick={() =>
                  void markAttendance(myRow.employee.id, "PRESENT", "Checked in present")
                }
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-lavender)] px-4 py-2 text-xs font-bold text-[#1C1C21] hover:opacity-90"
              >
                <CheckCircle2 className="h-4 w-4" />
                Check in present
              </button>
              <button
                type="button"
                disabled={savingId === myRow.employee.id}
                onClick={() =>
                  void markAttendance(myRow.employee.id, "LATE", "Checked in late")
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-[var(--bg-page)]"
              >
                <Clock className="h-3.5 w-3.5 text-amber-600" />
                Mark late
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <EmployeeCalendar
              monthKey={monthKey}
              onMonthChange={(nextM) => setDate(`${nextM}-01`)}
              days={employeeCalDays}
              mode="attendance"
              compact
              title="Monthly attendance calendar"
            />
          </div>
        </section>
      )}

      {/* Manager View: Daily Register Table */}
      {viewMode === "MANAGER" && (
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
                            <span className="ml-1.5 text-[11px] font-normal text-zinc-400">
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
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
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
                                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition-colors ${
                                    row.attendanceStatus === st
                                      ? "bg-[var(--accent-lavender)] text-[#1C1C21] border-transparent"
                                      : "bg-white text-zinc-600 border-[var(--border-subtle)] hover:bg-[var(--bg-page)]"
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
