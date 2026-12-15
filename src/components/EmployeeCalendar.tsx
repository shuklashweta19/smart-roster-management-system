"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  X,
  Briefcase,
  Moon,
  Plane,
  Star,
  ArrowLeftRight,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import { type RosterCode } from "./RosterStatusPill";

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
  coveringPeople?: string[];
  notes?: string | null;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type ScheduleFilterKey = "ALL" | RosterCode;

const SCHEDULE_TILE_META: Record<
  RosterCode,
  {
    shortLabel: string;
    icon: typeof Briefcase;
    tileClass: string;
    badgeClass: string;
  }
> = {
  W: {
    shortLabel: "Working",
    icon: Briefcase,
    tileClass: "bg-[var(--status-covered-bg)] border-[var(--status-covered-border)] text-[var(--status-covered-text)]",
    badgeClass: "bg-[var(--status-covered)] text-white",
  },
  WO: {
    shortLabel: "Day off",
    icon: Moon,
    tileClass: "bg-[var(--priority-low-bg)] border-[var(--priority-low-border)] text-[var(--priority-low-text)]",
    badgeClass: "bg-[var(--text-muted)] text-white",
  },
  L: {
    shortLabel: "Leave",
    icon: Plane,
    tileClass: "bg-[var(--status-risk-bg)] border-[var(--status-risk-border)] text-[var(--status-risk-text)]",
    badgeClass: "bg-[var(--status-risk)] text-[#1B1D20]",
  },
  H: {
    shortLabel: "Holiday",
    icon: Star,
    tileClass: "bg-[var(--priority-normal-bg)] border-[var(--priority-normal-border)] text-[var(--priority-normal-text)]",
    badgeClass: "bg-[var(--priority-normal-text)] text-white",
  },
  CO: {
    shortLabel: "Comp-off",
    icon: ArrowLeftRight,
    tileClass: "bg-[#E0F2FE] border-[#BAE6FD] text-[#075985]",
    badgeClass: "bg-[#0284C7] text-white",
  },
};

const ATT_TILE_META: Record<
  string,
  { label: string; icon: typeof CheckCircle2; tileClass: string }
> = {
  PRESENT: {
    label: "Present",
    icon: CheckCircle2,
    tileClass: "bg-[var(--status-covered-bg)] border-[var(--status-covered-border)] text-[var(--status-covered-text)]",
  },
  LATE: {
    label: "Late",
    icon: Clock,
    tileClass: "bg-[var(--status-risk-bg)] border-[var(--status-risk-border)] text-[var(--status-risk-text)]",
  },
  HALF_DAY: {
    label: "Half day",
    icon: Clock,
    tileClass: "bg-[var(--priority-normal-bg)] border-[var(--priority-normal-border)] text-[var(--priority-normal-text)]",
  },
  ABSENT: {
    label: "Absent",
    icon: XCircle,
    tileClass: "bg-[var(--status-gap-bg)] border-[var(--status-gap-border)] text-[var(--status-gap-text)]",
  },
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
  const [statusFilter, setStatusFilter] = useState<ScheduleFilterKey>("ALL");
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

  const counts = useMemo(() => {
    const res: Record<RosterCode, number> = { W: 0, WO: 0, L: 0, H: 0, CO: 0 };
    for (const d of days) {
      if (d.rosterStatus && d.rosterStatus in res) {
        res[d.rosterStatus]++;
      }
    }
    return res;
  }, [days]);

  const attCounts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let leave = 0;
    for (const d of days) {
      if (d.attendanceStatus === "PRESENT" || d.attendanceStatus === "LATE" || d.attendanceStatus === "HALF_DAY") {
        present++;
      } else if (d.attendanceStatus === "ABSENT") {
        absent++;
      } else if (d.rosterStatus === "L") {
        leave++;
      }
    }
    return { present, absent, leave };
  }, [days]);

  const cells: Array<number | null> = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const renderTileVisual = (iso: string, info?: EmployeeCalendarDayInfo) => {
    const dow = new Date(`${iso}T00:00:00.000Z`).getUTCDay();
    const isWeekend = dow === 0 || dow === 6;

    if (mode === "attendance") {
      if (info?.attendanceStatus && ATT_TILE_META[info.attendanceStatus]) {
        const meta = ATT_TILE_META[info.attendanceStatus];
        return {
          label: meta.label,
          Icon: meta.icon,
          tileClass: meta.tileClass,
          subLabel: info.brands?.[0]?.brandName ?? "",
        };
      }
      if (info?.rosterStatus === "L") {
        return {
          label: "Leave",
          Icon: Plane,
          tileClass: SCHEDULE_TILE_META.L.tileClass,
          subLabel: "Approved",
        };
      }
      if (info?.rosterStatus === "WO") {
        return {
          label: "Day off",
          Icon: Moon,
          tileClass: SCHEDULE_TILE_META.WO.tileClass,
          subLabel: "",
        };
      }
      return {
        label: "Not logged",
        Icon: Clock,
        tileClass: isWeekend
          ? "bg-[var(--accent-soft)] border-[var(--border-subtle)] text-[var(--text-muted)]"
          : "bg-[var(--bg-card-solid)] border-[var(--border-subtle)] text-[var(--text-muted)]",
        subLabel: "",
      };
    }

    if (showLeaveSafety && info?.leaveSafety) {
      const safetyClass =
        info.leaveSafety === "BLOCKED"
          ? "bg-[var(--status-gap-bg)] border-[var(--status-gap-border)] text-[var(--status-gap-text)]"
          : info.leaveSafety === "RISKY"
            ? "bg-[var(--status-risk-bg)] border-[var(--status-risk-border)] text-[var(--status-risk-text)]"
            : "bg-[var(--status-covered-bg)] border-[var(--status-covered-border)] text-[var(--status-covered-text)]";
      const Icon =
        info.leaveSafety === "BLOCKED"
          ? XCircle
          : info.leaveSafety === "RISKY"
            ? AlertTriangle
            : ShieldCheck;
      const safetyLabel =
        info.leaveSafety === "BLOCKED"
          ? "Blocked"
          : info.leaveSafety === "RISKY"
            ? "Needs cover"
            : "Safe";
      return {
        label: safetyLabel,
        Icon,
        tileClass: safetyClass,
        subLabel: info.brands?.[0]?.brandName ?? "",
      };
    }

    if (info?.rosterStatus && SCHEDULE_TILE_META[info.rosterStatus]) {
      const meta = SCHEDULE_TILE_META[info.rosterStatus];
      const brandLabel =
        info.brands && info.brands.length > 0
          ? info.brands.length > 1
            ? `${info.brands[0].brandName} +${info.brands.length - 1}`
            : info.brands[0].brandName
          : info.holidayName ?? "";
      return {
        label: meta.shortLabel,
        Icon: meta.icon,
        tileClass: meta.tileClass,
        subLabel: brandLabel,
      };
    }

    return {
      label: isWeekend ? "Weekend" : "Open",
      Icon: isWeekend ? Moon : Briefcase,
      tileClass: isWeekend
        ? "bg-[var(--accent-soft)] border-[var(--border-subtle)] text-[var(--text-muted)]"
        : "bg-[var(--bg-card-solid)] border-[var(--border-subtle)] text-[var(--text-muted)]",
      subLabel: info?.holidayName ?? "",
    };
  };

  const monthDates = useMemo(() => {
    const [y, m] = monthKey.split("-").map(Number);
    const total = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return Array.from(
      { length: total },
      (_, i) => `${monthKey}-${String(i + 1).padStart(2, "0")}`
    );
  }, [monthKey]);

  const visibleMobileDates = monthDates.filter((iso) => {
    if (statusFilter === "ALL") return true;
    return dayMap.get(iso)?.rosterStatus === statusFilter;
  });

  return (
    <div className="surface-card p-5 space-y-5">
      {/* Header + Month Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-semibold text-[var(--text-primary)]">
            {title}
          </h2>
          {!compact && (
            <p className="text-[13px] text-[var(--text-muted)] mt-0.5">
              Tap any day to open details, brands and cover notes.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[140px] text-center text-[15px] font-semibold text-[var(--text-primary)]">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card-solid)] text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Large Filter Chips with Counts (act as both Legend & Filter) */}
      {mode === "attendance" ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[var(--status-covered-border)] bg-[var(--status-covered-bg)] px-4 py-1.5 text-[13px] font-semibold text-[var(--status-covered-text)]">
            <CheckCircle2 className="h-4 w-4" /> Present {attCounts.present}
          </span>
          <span className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[var(--status-gap-border)] bg-[var(--status-gap-bg)] px-4 py-1.5 text-[13px] font-semibold text-[var(--status-gap-text)]">
            <XCircle className="h-4 w-4" /> Absent {attCounts.absent}
          </span>
          <span className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[var(--status-risk-border)] bg-[var(--status-risk-bg)] px-4 py-1.5 text-[13px] font-semibold text-[var(--status-risk-text)]">
            <Plane className="h-4 w-4" /> Leave {attCounts.leave}
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter calendar days by status">
          <button
            type="button"
            onClick={() => setStatusFilter("ALL")}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-full px-4 py-1.5 text-[13px] font-semibold transition-all ${
              statusFilter === "ALL"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-text)] border-2 border-[var(--bg-dark)]/20"
                : "bg-[var(--bg-card-solid)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--accent-soft)]"
            }`}
          >
            <span>All</span>
            <span className="rounded-full bg-[var(--bg-dark)]/10 px-2 py-0.5 text-[12px]">
              {days.length || daysInMonth}
            </span>
          </button>
          {(Object.keys(SCHEDULE_TILE_META) as RosterCode[]).map((code) => {
            const meta = SCHEDULE_TILE_META[code];
            const Icon = meta.icon;
            const active = statusFilter === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => setStatusFilter(active ? "ALL" : code)}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-full border px-4 py-1.5 text-[13px] font-semibold transition-all ${
                  active
                    ? "ring-2 ring-[var(--bg-dark)] " + meta.tileClass
                    : meta.tileClass + " opacity-90 hover:opacity-100"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{meta.shortLabel}</span>
                <span className="rounded-full bg-white/75 px-2 py-0.5 text-[12px] font-bold">
                  {counts[code]}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Split Grid + Click Side Panel */}
      <div className={selectedDate ? "grid gap-5 lg:grid-cols-12 items-start" : ""}>
        <div className={selectedDate ? "lg:col-span-8 min-w-0" : ""}>
          {/* Desktop Large-Tile Grid (md+) */}
          <div className="hidden md:grid grid-cols-7 gap-2">
            {WEEKDAYS.map((w) => (
              <div
                key={w}
                className="pb-1 text-center text-[13px] font-semibold text-[var(--text-muted)]"
              >
                {w}
              </div>
            ))}

            {cells.map((dayNum, idx) => {
              if (dayNum === null) {
                return <div key={`empty-${idx}`} className="min-h-[76px] rounded-2xl" />;
              }

              const iso = `${monthKey}-${String(dayNum).padStart(2, "0")}`;
              const info = dayMap.get(iso);
              const isToday = iso === todayIso;
              const isSelected = selectedDate === iso;
              const dimmed =
                statusFilter !== "ALL" && info?.rosterStatus !== statusFilter;

              const vis = renderTileVisual(iso, info);
              const Icon = vis.Icon;

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() =>
                    setSelectedDate((prev) => (prev === iso ? null : iso))
                  }
                  aria-label={`${iso}: ${vis.label}${vis.subLabel ? `, ${vis.subLabel}` : ""}`}
                  className={`min-h-[76px] rounded-2xl border p-2.5 text-left flex flex-col justify-between transition-all ${
                    vis.tileClass
                  } ${
                    isToday ? "ring-2 ring-[var(--bg-dark)] border-[var(--bg-dark)]" : ""
                  } ${
                    isSelected ? "outline-2 outline-offset-2 outline-[var(--accent-primary)] shadow-md" : ""
                  } ${dimmed ? "opacity-30" : "hover:shadow-sm"}`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span className="text-[15px] font-bold leading-none">
                      {dayNum}
                    </span>
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </div>

                  <div className="mt-1.5 space-y-0.5 min-w-0 w-full">
                    <p className="truncate text-[12px] font-semibold leading-tight">
                      {vis.label}
                    </p>
                    {vis.subLabel && (
                      <p className="truncate text-[12px] opacity-85 leading-tight">
                        {vis.subLabel}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Mobile Compact List of Days (< md) */}
          <div className="space-y-2 md:hidden">
            {visibleMobileDates.map((iso) => {
              const info = dayMap.get(iso);
              const vis = renderTileVisual(iso, info);
              const Icon = vis.Icon;
              const dow = WEEKDAYS[new Date(`${iso}T00:00:00.000Z`).getUTCDay()];
              const isToday = iso === todayIso;
              const isSelected = selectedDate === iso;

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() =>
                    setSelectedDate((prev) => (prev === iso ? null : iso))
                  }
                  className={`w-full rounded-2xl border p-3.5 text-left flex items-center justify-between gap-3 ${
                    vis.tileClass
                  } ${isToday ? "ring-2 ring-[var(--bg-dark)]" : ""} ${
                    isSelected ? "shadow-md" : ""
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[15px] font-bold">
                        {iso.slice(5)} ({dow}) {isToday ? "· Today" : ""}
                      </p>
                      <p className="truncate text-[13px] opacity-90">
                        {vis.subLabel || vis.label}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-white/80 px-3 py-1 text-[12px] font-semibold">
                    {vis.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Click-Day Side Panel */}
        {selectedDate && (
          <aside
            aria-label={`Details for ${selectedDate}`}
            className="lg:col-span-4 panel-dark p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-[18px] font-semibold text-[var(--text-on-dark)]">
                  {selectedDate} {selectedDate === todayIso ? "· Today" : ""}
                </h3>
                {selectedDay?.holidayName && (
                  <p className="text-[13px] text-[var(--accent-primary)] mt-0.5">
                    Holiday: {selectedDay.holidayName}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                aria-label="Close day details"
                className="rounded-full p-1.5 text-[var(--text-on-dark-muted)] hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="panel-slate p-4 space-y-3 text-[13px]">
              <div className="rounded-2xl bg-[var(--bg-card-solid)] p-3.5 space-y-1">
                <p className="text-[12px] font-semibold text-[var(--text-muted)]">
                  Shift status
                </p>
                <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                  {selectedDay?.rosterStatus
                    ? SCHEDULE_TILE_META[selectedDay.rosterStatus].shortLabel
                    : "Not scheduled"}
                </p>
                {selectedDay?.workloadPoints !== undefined && (
                  <p className="text-[12px] text-[var(--text-muted)]">
                    Daily load: {selectedDay.workloadPoints} of{" "}
                    {selectedDay.dailyWorkloadLimit ?? 5} units
                  </p>
                )}
              </div>

              <div className="rounded-2xl bg-[var(--bg-card-solid)] p-3.5 space-y-1.5">
                <p className="text-[12px] font-semibold text-[var(--text-muted)]">
                  Brand &amp; process
                </p>
                {selectedDay?.brands && selectedDay.brands.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedDay.brands.map((b, i) => (
                      <span
                        key={i}
                        className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-[12px] font-semibold text-[var(--text-primary)]"
                      >
                        {b.brandName} · {b.processCode}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[13px] text-[var(--text-muted)]">
                    No brand shifts scheduled.
                  </p>
                )}
              </div>

              <div className="rounded-2xl bg-[var(--bg-card-solid)] p-3.5 space-y-1">
                <p className="text-[12px] font-semibold text-[var(--text-muted)]">
                  Attendance &amp; cover
                </p>
                <p className="text-[13px] font-medium text-[var(--text-primary)]">
                  Attendance:{" "}
                  {selectedDay?.attendanceStatus
                    ? ATT_TILE_META[selectedDay.attendanceStatus]?.label ??
                      selectedDay.attendanceStatus
                    : "Not checked in"}
                </p>
                {selectedDay?.coveringPeople && selectedDay.coveringPeople.length > 0 && (
                  <p className="text-[13px] text-[var(--text-muted)]">
                    Also covering: {selectedDay.coveringPeople.join(", ")}
                  </p>
                )}
                {selectedDay?.leaveReason && (
                  <p className="text-[13px] text-[var(--status-risk-text)]">
                    {selectedDay.leaveReason}
                  </p>
                )}
              </div>

              {selectedDay?.tasksDue && selectedDay.tasksDue.length > 0 && (
                <div className="rounded-2xl bg-[var(--bg-card-solid)] p-3.5 space-y-1">
                  <p className="text-[12px] font-semibold text-[var(--text-muted)]">
                    Tasks due ({selectedDay.tasksDue.length})
                  </p>
                  {selectedDay.tasksDue.map((t) => (
                    <p key={t.id} className="text-[13px] text-[var(--text-primary)]">
                      • {t.title} ({t.status.replaceAll("_", " ")})
                    </p>
                  ))}
                </div>
              )}

              {selectedDay?.notes && (
                <div className="rounded-2xl bg-[var(--bg-card-solid)] p-3.5">
                  <p className="text-[12px] font-semibold text-[var(--text-muted)]">
                    Note
                  </p>
                  <p className="text-[13px] text-[var(--text-primary)] mt-0.5">
                    {selectedDay.notes}
                  </p>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
