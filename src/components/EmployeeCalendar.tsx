"use client";

import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  RosterStatusPill,
  ROSTER_STATUS_META,
  type RosterCode,
} from "./RosterStatusPill";

export interface EmployeeCalendarDayInfo {
  date: string; // YYYY-MM-DD
  rosterStatus: RosterCode | null;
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

const ATT_DOT: Record<string, { dot: string; label: string }> = {
  PRESENT: { dot: "bg-[var(--status-covered)]", label: "Present" },
  LATE: { dot: "bg-[var(--status-risk)]", label: "Late" },
  HALF_DAY: { dot: "bg-[var(--bg-slate-panel)]", label: "Half day" },
  ABSENT: { dot: "bg-[var(--status-gap)]", label: "Absent" },
};

export function EmployeeCalendar({
  monthKey,
  onMonthChange,
  days,
  showLeaveSafety = false,
  mode = "schedule",
  compact = false,
  title = "Monthly calendar",
}: {
  monthKey: string; // YYYY-MM
  onMonthChange: (nextMonthKey: string) => void;
  days: EmployeeCalendarDayInfo[];
  showLeaveSafety?: boolean;
  mode?: "schedule" | "attendance";
  compact?: boolean;
  title?: string;
}) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const todayIso = new Date().toISOString().slice(0, 10);

  const [yearNum, monthNum] = monthKey.split("-").map(Number);
  const firstWeekday = new Date(Date.UTC(yearNum, monthNum - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();

  const dayMap = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);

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
    <div
      className={`surface-card ${compact ? "p-4 space-y-3" : "p-5 space-y-4"}`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-main)]">{title}</h2>
          {!compact && (
            <p className="text-xs text-[var(--text-muted)]">
              Tap any date to see shift, brands, tasks, and attendance details.
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
            className="rounded-full border border-[var(--border-subtle)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--accent-soft)]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[118px] text-center text-xs font-semibold text-[var(--text-main)]">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
            className="rounded-full border border-[var(--border-subtle)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--accent-soft)]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Month Grid with One Soft Dot per Day + Today Highlight */}
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {WEEKDAYS.map((w) => (
          <div
            key={w}
            className="pb-1 text-center text-[11px] font-semibold text-[var(--text-muted)]"
          >
            {compact ? w.slice(0, 1) : w}
          </div>
        ))}

        {cells.map((dayNum, idx) => {
          if (dayNum === null) {
            return (
              <div
                key={`empty-${idx}`}
                className={compact ? "h-9 rounded-xl" : "h-14 sm:h-16 rounded-2xl"}
              />
            );
          }
          const iso = `${monthKey}-${String(dayNum).padStart(2, "0")}`;
          const info = dayMap.get(iso);
          const isToday = iso === todayIso;
          const isSelected = selectedDate === iso;

          let dotClass = "bg-zinc-200";
          let ariaDesc = `${iso}: No data`;

          if (mode === "attendance") {
            const att = info?.attendanceStatus;
            if (att && ATT_DOT[att]) {
              dotClass = ATT_DOT[att].dot;
              ariaDesc = `${iso}: ${ATT_DOT[att].label}`;
            } else if (info?.rosterStatus === "L") {
              dotClass = "bg-amber-400";
              ariaDesc = `${iso}: Approved leave`;
            }
          } else {
            const rs = info?.rosterStatus;
            if (showLeaveSafety && info?.leaveSafety) {
              dotClass =
                info.leaveSafety === "BLOCKED"
                  ? "bg-red-500"
                  : info.leaveSafety === "RISKY"
                    ? "bg-amber-500"
                    : "bg-emerald-500";
              ariaDesc = `${iso}: ${rs ? ROSTER_STATUS_META[rs].label : "No shift"
                } (${info.leaveSafety.toLowerCase()})`;
            } else if (rs) {
              dotClass = ROSTER_STATUS_META[rs].dotClass;
              ariaDesc = `${iso}: ${ROSTER_STATUS_META[rs].label}`;
            }
          }

          return (
            <button
              key={iso}
              type="button"
              onClick={() =>
                setSelectedDate((prev) => (prev === iso ? null : iso))
              }
              title={ariaDesc}
              aria-label={ariaDesc}
              className={`${compact ? "h-9 rounded-xl p-1" : "h-14 sm:h-16 rounded-2xl p-2"
                } border flex flex-col items-center justify-between transition-all ${isSelected
                  ? "border-[var(--bg-dark)] bg-[var(--accent-soft)] ring-1 ring-[var(--bg-dark)]"
                  : isToday
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-card-solid)] hover:bg-[var(--accent-soft)]/50"
                }`}
            >
              <span
                className={`text-xs font-semibold ${
                  isToday ? "text-[var(--accent-primary-text)] font-bold" : "text-[var(--text-main)]"
                }`}
              >
                {dayNum}
              </span>
              <span className={`h-2 w-2 rounded-full ${dotClass}`} />
            </button>
          );
        })}
      </div>

      {/* Compact Dot Legend */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)] pt-1">
        {mode === "attendance" ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> Present
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-red-500" /> Absent
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-500" /> Leave / Late
            </span>
          </>
        ) : showLeaveSafety ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> Safe for leave
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-500" /> Needs backup
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-red-500" /> Blocked
            </span>
          </>
        ) : (
          (Object.keys(ROSTER_STATUS_META) as RosterCode[]).map((code) => (
            <span key={code} className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${ROSTER_STATUS_META[code].dotClass}`} />
              {ROSTER_STATUS_META[code].label}
            </span>
          ))
        )}
      </div>

      {/* Click-Day Detail Panel */}
      {selectedDate && (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-zinc-900">
                {selectedDate} {selectedDate === todayIso ? "· Today" : ""}
              </p>
              {selectedDay?.holidayName && (
                <p className="text-zinc-600 font-medium">
                  Holiday: {selectedDay.holidayName}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedDate(null)}
              aria-label="Close day details"
              className="rounded-full p-1 text-zinc-500 hover:bg-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl bg-white border border-[var(--border-subtle)] p-3">
              <p className="text-[11px] text-[var(--text-muted)]">Shift plan</p>
              <div className="mt-1.5">
                {selectedDay?.rosterStatus ? (
                  <RosterStatusPill code={selectedDay.rosterStatus} />
                ) : (
                  <span className="font-semibold text-zinc-500">Not scheduled</span>
                )}
              </div>
            </div>
            <div className="rounded-xl bg-white border border-[var(--border-subtle)] p-3">
              <p className="text-[11px] text-[var(--text-muted)]">Attendance</p>
              <p className="mt-1.5 font-semibold text-zinc-900">
                {selectedDay?.attendanceStatus
                  ? ATT_DOT[selectedDay.attendanceStatus]?.label ??
                  selectedDay.attendanceStatus
                  : "Not checked in"}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-[var(--border-subtle)] p-3">
              <p className="text-[11px] text-[var(--text-muted)]">Daily load</p>
              <p className="mt-1.5 font-semibold text-zinc-900">
                {selectedDay?.workloadPoints ?? 0} of{" "}
                {selectedDay?.dailyWorkloadLimit ?? 5} units
              </p>
            </div>
          </div>

          {selectedDay?.brands && selectedDay.brands.length > 0 && (
            <div className="rounded-xl bg-white border border-[var(--border-subtle)] p-3">
              <p className="font-semibold text-zinc-800 mb-1.5">
                Brands &amp; processes ({selectedDay.brands.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {selectedDay.brands.map((b, i) => (
                  <span
                    key={i}
                    className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-main)]"
                  >
                    {b.brandName} · {b.processCode}
                  </span>
                ))}
              </div>
            </div>
          )}

          {selectedDay?.tasksDue && selectedDay.tasksDue.length > 0 && (
            <div className="rounded-xl bg-white border border-[var(--border-subtle)] p-3">
              <p className="font-semibold text-zinc-800 mb-1.5">Tasks due</p>
              <div className="space-y-1">
                {selectedDay.tasksDue.map((t) => (
                  <p key={t.id} className="text-zinc-700">
                    • {t.title} ({t.status.replaceAll("_", " ")})
                  </p>
                ))}
              </div>
            </div>
          )}

          {selectedDay?.leaveReason && (
            <p className="text-zinc-600">
              <strong>Leave check:</strong> {selectedDay.leaveReason}
            </p>
          )}
          {selectedDay?.notes && (
            <p className="text-zinc-600">
              <strong>Note:</strong> {selectedDay.notes}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
