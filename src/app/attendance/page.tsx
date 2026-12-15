"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, CheckCircle2, AlertCircle, Clock } from "lucide-react";
import { useViewMode } from "@/components/ViewModeContext";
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
  PRESENT: "bg-[#55D99A]/20 text-[#065F46] border-[#55D99A]/50",
  LATE: "bg-amber-50 text-amber-800 border-amber-200",
  HALF_DAY: "bg-[#B9A0F5]/20 text-[#4C1D95] border-[#B9A0F5]/40",
  ABSENT: "bg-red-50 text-red-700 border-red-200",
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
      if (attRes.ok) {
        setData(await attRes.json());
      }
      if (podRes.ok) {
        setPods(await podRes.json());
      }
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
        setMessage({ type: "err", text: json.error ?? "Failed to update attendance." });
      } else {
        setMessage({
          type: "ok",
          text: `Recorded ${status} on ${date} for ${json.employee?.name ?? "employee"}.`,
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            Attendance Tracking
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Actual verified check-ins stored separately from planned roster shifts (W ≠ Present).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            aria-label="Attendance date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-xl border border-[#E9EBEA] bg-white px-3 py-2 text-xs font-medium text-zinc-800"
          />
          {viewMode === "MANAGER" && (
            <select
              aria-label="Filter by pod"
              value={podFilter}
              onChange={(e) => setPodFilter(e.target.value)}
              className="rounded-xl border border-[#E9EBEA] bg-white px-3 py-2 text-xs font-medium text-zinc-800"
            >
              <option value="ALL">All Pods</option>
              {pods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
        </div>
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

      {/* Summary KPI Row */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-5">
          <p className="text-xs font-medium text-zinc-500">Verified Present</p>
          <p className="mt-2 text-3xl font-bold text-[#065F46]">
            {summary?.present ?? 0}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Late: {summary?.late ?? 0} · Half-Day: {summary?.halfDay ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-5">
          <p className="text-xs font-medium text-zinc-500">Unmarked / Exceptions</p>
          <p className="mt-2 text-3xl font-bold text-amber-700">
            {summary?.unmarkedOnDay ?? 0}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Absent recorded: {summary?.absent ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-5">
          <p className="text-xs font-medium text-zinc-500">Scheduled to Work (W/CO)</p>
          <p className="mt-2 text-3xl font-bold text-zinc-900">
            {summary?.scheduledWorkingOnDay ?? 0}
          </p>
          <p className="mt-1 text-xs text-zinc-500">From generated monthly roster</p>
        </div>
        <div className="rounded-2xl border border-[#E9EBEA] bg-white p-5">
          <p className="text-xs font-medium text-zinc-500">Leave / Off / Holiday</p>
          <p className="mt-2 text-3xl font-bold text-[#4C1D95]">
            {(summary?.onApprovedLeaveOnDay ?? 0) +
              (summary?.weeklyOffOnDay ?? 0) +
              (summary?.holidayOnDay ?? 0)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {summary?.onApprovedLeaveOnDay ?? 0} leave · {summary?.weeklyOffOnDay ?? 0} WO
          </p>
        </div>
      </section>

      {/* Employee View Self Check-In & Personal History */}
      {viewMode === "EMPLOYEE" && myRow && (
        <section className="rounded-2xl border border-[#E9EBEA] bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-zinc-900">
                My Attendance on {date}
              </h2>
              <p className="text-xs text-zinc-500">
                Roster Status:{" "}
                <strong className="text-zinc-900">
                  {myRow.rosterStatus ?? "No roster generated"}
                </strong>{" "}
                · Attendance Status:{" "}
                <strong className="text-zinc-900">
                  {myRow.attendanceStatus ?? "Not Checked In"}
                </strong>
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={savingId === myRow.employee.id}
                onClick={() =>
                  void markAttendance(myRow.employee.id, "PRESENT", "Employee check-in")
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                <CheckCircle2 className="h-4 w-4 text-[#55D99A]" />
                Check In Present
              </button>
              <button
                type="button"
                disabled={savingId === myRow.employee.id}
                onClick={() =>
                  void markAttendance(myRow.employee.id, "LATE", "Late check-in")
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E9EBEA] px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                <Clock className="h-3.5 w-3.5 text-amber-600" />
                Check In Late
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E9EBEA]">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-3">
              Month History ({date.slice(0, 7)})
            </h3>
            <div className="grid gap-2 sm:grid-cols-3">
              {(data?.records ?? []).map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-xl border border-[#E9EBEA] px-3 py-2 text-xs"
                >
                  <span className="font-medium text-zinc-800">{r.date.slice(0, 10)}</span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      ATT_STYLE[r.status]
                    }`}
                  >
                    {r.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Manager View: Full Roster vs Actual Attendance Table */}
      {viewMode === "MANAGER" && (
        <section className="rounded-2xl border border-[#E9EBEA] bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E9EBEA] px-5 py-4">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-zinc-500" />
              <h2 className="text-sm font-bold text-zinc-900">
                Daily Attendance Register ({date})
              </h2>
            </div>
            <span className="text-xs text-zinc-500">{rows.length} active employees</span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-zinc-500">Loading attendance...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F5F6F5] text-zinc-500">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Employee
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Pod
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Roster Status
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Actual Attendance
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Recorded By
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold text-right">
                      Mark Attendance
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EBEA]">
                  {rows.map((row) => {
                    const needsAttention =
                      (row.rosterStatus === "W" || row.rosterStatus === "CO") &&
                      !row.attendanceStatus;
                    return (
                      <tr key={row.employee.id} className="hover:bg-[#F5F6F5]/60">
                        <td className="px-4 py-3 font-semibold text-zinc-900">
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
                            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                              Approved Leave
                            </span>
                          ) : row.rosterStatus ? (
                            <span className="rounded-md bg-[#F5F6F5] border border-[#E9EBEA] px-2 py-0.5 font-semibold text-zinc-800">
                              {row.rosterStatus}
                            </span>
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
                              {row.attendanceStatus}
                            </span>
                          ) : needsAttention ? (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                              <AlertCircle className="h-3.5 w-3.5" /> Unmarked (Scheduled W)
                            </span>
                          ) : (
                            <span className="text-zinc-400">Unmarked</span>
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
                                  className={`rounded-lg px-2 py-1 text-[11px] font-medium border transition-colors ${
                                    row.attendanceStatus === st
                                      ? "bg-[#111111] text-[#55D99A] border-[#111111]"
                                      : "bg-white text-zinc-600 border-[#E9EBEA] hover:bg-zinc-50"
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
