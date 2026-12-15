"use client";

import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

export interface EmployeeCalendarDayInfo {
  date: string; // YYYY-MM-DD
  rosterStatus: "W" | "WO" | "L" | "H" | "CO" | null;
  attendanceStatus?: string | null;
  brands?: Array<{ brandName: string; processCode: string }>;
  tasksDue?: Array<{ id: string; title: string; priority: string; status: string }>;
  workloadPoints?: number;
  dailyWorkloadLimit?: number;
  holidayName?: string | null;
  leaveSafety?: "SAFE" | "RISKY" | "BLOCKED";
  leaveReason?: string;
  notes?: string | null;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const STATUS_SUBTLE_STYLE: Record<string, { pill: string; dot: string; label: string }> = {
  W: { pill: "bg-[#55D99A]/15 text-[#065F46]", dot: "bg-[#10B981]", label: "Working" },
  WO: { pill: "bg-zinc-100 text-zinc-700", dot: "bg-zinc-400", label: "Weekly Off" },
  L: { pill: "bg-amber-50 text-amber-800", dot: "bg-amber-500", label: "Leave" },
  CO: { pill: "bg-[#B9A0F5]/20 text-[#4C1D95]", dot: "bg-[#7C3AED]", label: "Comp-Off" },
  H: { pill: "bg-sky-50 text-sky-800", dot: "bg-sky-500", label: "Holiday" },
};

export function EmployeeCalendar({
  monthKey,
  onMonthChange,
  days,
  showLeaveSafety = false,
  title = "Monthly Schedule Calendar",
}: {
  monthKey: string; // YYYY-MM
  onMonthChange: (nextMonthKey: string) => void;
  days: EmployeeCalendarDayInfo[];
  showLeaveSafety?: boolean;
  title?: string;
}) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const [yearNum, monthNum] = monthKey.split("-").map(Number);
  const firstWeekday = new Date(Date.UTC(yearNum, monthNum - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();

  const dayMap = useMemo(() => {
    return new Map(days.map((d) => [d.date, d]));
  }, [days]);

  const shiftMonth = (delta: number) => {
    const dt = new Date(Date.UTC(yearNum, monthNum - 1 + delta, 1));
    onMonthChange(
      `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`
    );
    setSelectedDate(null);
  };

  const monthLabel = new Date(Date.UTC(yearNum, monthNum - 1, 1)).toLocaleDateString(
    "en-US",
    { month: "long", year: "numeric", timeZone: "UTC" }
  );

  const selectedDay = selectedDate ? dayMap.get(selectedDate) ?? null : null;

  const cells: Array<number | null> = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <div className="rounded-2xl border border-[#E9EBEA] bg-white p-5 space-y-4">
      {/* Calendar Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-zinc-900">{title}</h2>
          <p className="text-xs text-zinc-500">
            Click any date to inspect assigned brands, tasks, workload, and attendance.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
            className="rounded-xl border border-[#E9EBEA] p-2 text-zinc-600 hover:bg-[#F5F6F5]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[130px] text-center text-sm font-semibold text-zinc-900">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
            className="rounded-xl border border-[#E9EBEA] p-2 text-zinc-600 hover:bg-[#F5F6F5]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Minimal Legend */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-600">
        {Object.entries(STATUS_SUBTLE_STYLE).map(([code, cfg]) => (
          <span key={code} className="inline-flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${cfg.dot}`} />
            <strong>{code}</strong> {cfg.label}
          </span>
        ))}
        {showLeaveSafety && (
          <span className="ml-auto text-zinc-500">
            Leave readiness: Safe / Risky / Blocked
          </span>
        )}
      </div>

      {/* Responsive Clean Calendar Grid */}
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {WEEKDAYS.map((w) => (
          <div
            key={w}
            className="pb-1 text-center text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
          >
            {w}
          </div>
        ))}

        {cells.map((dayNum, idx) => {
          if (dayNum === null) {
            return <div key={`empty-${idx}`} className="h-16 sm:h-20 rounded-xl" />;
          }
          const iso = `${monthKey}-${String(dayNum).padStart(2, "0")}`;
          const info = dayMap.get(iso);
          const status = info?.rosterStatus ?? null;
          const stCfg = status ? STATUS_SUBTLE_STYLE[status] : null;
          const isSelected = selectedDate === iso;

          const safetyDot =
            showLeaveSafety && info?.leaveSafety
              ? info.leaveSafety === "BLOCKED"
                ? "bg-red-500"
                : info.leaveSafety === "RISKY"
                ? "bg-amber-500"
                : "bg-[#55D99A]"
              : null;

          return (
            <button
              key={iso}
              type="button"
              onClick={() =>
                setSelectedDate((prev) => (prev === iso ? null : iso))
              }
              className={`h-16 sm:h-20 rounded-xl border p-1.5 sm:p-2 text-left flex flex-col justify-between transition-all ${
                isSelected
                  ? "border-[#111111] ring-1 ring-[#111111] bg-[#F5F6F5]"
                  : "border-[#E9EBEA] bg-white hover:border-zinc-300 hover:bg-[#F5F6F5]/60"
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-xs font-semibold text-zinc-900">{dayNum}</span>
                {safetyDot && (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${safetyDot}`}
                    title={`Leave status: ${info?.leaveSafety}`}
                  />
                )}
              </div>

              <div className="flex items-center justify-between gap-1">
                {stCfg ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${stCfg.pill}`}
                  >
                    {status}
                  </span>
                ) : (
                  <span className="text-[10px] text-zinc-300">—</span>
                )}
                {(info?.tasksDue?.length ?? 0) > 0 && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[#B9A0F5]"
                    title={`${info?.tasksDue?.length} task(s) due`}
                  />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Date Interaction Detail Popover / Panel */}
      {selectedDate && (
        <div className="rounded-2xl border border-zinc-300 bg-[#F5F6F5] p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-zinc-900">{selectedDate}</p>
              {selectedDay?.holidayName && (
                <p className="text-sky-700 font-medium">{selectedDay.holidayName}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedDate(null)}
              aria-label="Close day details"
              className="rounded-lg p-1 text-zinc-500 hover:bg-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-white border border-[#E9EBEA] p-3">
              <p className="text-zinc-400 font-medium">Roster Status</p>
              <p className="mt-1 font-bold text-zinc-900">
                {selectedDay?.rosterStatus
                  ? `${selectedDay.rosterStatus} — ${
                      STATUS_SUBTLE_STYLE[selectedDay.rosterStatus]?.label
                    }`
                  : "Not generated"}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-[#E9EBEA] p-3">
              <p className="text-zinc-400 font-medium">Actual Attendance</p>
              <p className="mt-1 font-bold text-zinc-900">
                {selectedDay?.attendanceStatus ?? "Not marked"}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-[#E9EBEA] p-3">
              <p className="text-zinc-400 font-medium">Scheduled Workload</p>
              <p className="mt-1 font-bold text-zinc-900">
                {selectedDay?.workloadPoints ?? 0} /{" "}
                {selectedDay?.dailyWorkloadLimit ?? 5} pts
              </p>
            </div>
          </div>

          {selectedDay?.brands && selectedDay.brands.length > 0 && (
            <div className="rounded-xl bg-white border border-[#E9EBEA] p-3">
              <p className="font-semibold text-zinc-800 mb-1.5">
                Assigned Brands &amp; Processes ({selectedDay.brands.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {selectedDay.brands.map((b, i) => (
                  <span
                    key={i}
                    className="rounded-lg bg-[#F5F6F5] px-2 py-0.5 text-[11px] font-medium text-zinc-700"
                  >
                    {b.brandName} · {b.processCode}
                  </span>
                ))}
              </div>
            </div>
          )}

          {selectedDay?.tasksDue && selectedDay.tasksDue.length > 0 && (
            <div className="rounded-xl bg-white border border-[#E9EBEA] p-3">
              <p className="font-semibold text-zinc-800 mb-1.5">Tasks Due</p>
              <div className="space-y-1">
                {selectedDay.tasksDue.map((t) => (
                  <p key={t.id} className="text-zinc-700">
                    • {t.title} ({t.priority} · {t.status.replaceAll("_", " ")})
                  </p>
                ))}
              </div>
            </div>
          )}

          {selectedDay?.leaveReason && (
            <p className="text-zinc-600">
              <strong>Leave Readiness ({selectedDay.leaveSafety}):</strong>{" "}
              {selectedDay.leaveReason}
            </p>
          )}
          {selectedDay?.notes && (
            <p className="text-zinc-600">
              <strong>Notes:</strong> {selectedDay.notes}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
