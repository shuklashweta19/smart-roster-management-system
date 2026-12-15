"use client";

import React from "react";
import { computeTaskDurationMetrics, formatMinutesAsHours } from "@/lib/workforce";
import type { TaskStatus } from "@prisma/client";

export interface TaskDurationChartProps {
  status: TaskStatus;
  estimatedMinutes: number;
  actualMinutes: number;
  remainingMinutes?: number | null;
  startDate?: string | null;
  deadline?: string | null;
  compact?: boolean;
  dark?: boolean;
}

export function TaskDurationChart({
  status,
  estimatedMinutes,
  actualMinutes,
  remainingMinutes,
  startDate,
  deadline,
  compact = false,
  dark = false,
}: TaskDurationChartProps) {
  const m = computeTaskDurationMetrics({
    status,
    estimatedMinutes,
    actualMinutes,
    remainingMinutes,
    startDate,
    deadline,
  });

  const tooltipText = m.missedStartDate
    ? `Not started yet (Start: ${m.startDateIso ?? "Today"}, Due: ${
        m.deadlineIso ?? "No deadline"
      }) · Planned: ${formatMinutesAsHours(m.estimatedMinutes)}`
    : m.isNotStarted
    ? `Scheduled to start ${m.startDateIso} (Due: ${
        m.deadlineIso ?? "No deadline"
      }) · Planned: ${formatMinutesAsHours(m.estimatedMinutes)}`
    : `Start: ${m.startDateIso ?? "Not set"} · Due: ${
        m.deadlineIso ?? "Not set"
      } · Planned: ${formatMinutesAsHours(
        m.estimatedMinutes
      )} · Actual: ${formatMinutesAsHours(m.actualMinutes)}${
        m.additionalMinutes > 0
          ? ` (+${formatMinutesAsHours(m.additionalMinutes)} beyond plan)`
          : ""
      }`;

  return (
    <div className="space-y-1.5" title={tooltipText}>
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div
            className={`flex flex-wrap items-center gap-3 ${
              dark ? "text-[var(--text-on-dark-muted)]" : "text-[var(--text-muted)]"
            }`}
          >
            <span>
              Planned:{" "}
              <strong className={dark ? "text-[var(--text-on-dark)]" : "text-[var(--text-main)]"}>
                {formatMinutesAsHours(m.estimatedMinutes)}
              </strong>
            </span>
            <span>
              Logged:{" "}
              <strong className={dark ? "text-[var(--text-on-dark)]" : "text-[var(--text-main)]"}>
                {formatMinutesAsHours(m.actualMinutes)}
              </strong>
            </span>
            {m.additionalMinutes > 0 && (
              <span className="font-semibold text-[var(--status-risk)]">
                Extra time: +{formatMinutesAsHours(m.additionalMinutes)}
              </span>
            )}
            {m.remainingMinutes > 0 && !m.isNotStarted && status !== "COMPLETED" && (
              <span>
                Left: {formatMinutesAsHours(m.remainingMinutes)}
              </span>
            )}
          </div>
          {m.deadlineIso && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                m.isOverdue
                  ? "bg-[var(--status-gap-bg)] text-[var(--status-gap-text)] border border-[var(--status-gap)]/30"
                  : dark
                    ? "bg-white/10 text-[var(--text-on-dark)] border border-white/15"
                    : "bg-[var(--accent-soft)] text-[var(--text-muted)] border border-[var(--border-subtle)]"
              }`}
            >
              {m.isOverdue ? `Past due (${m.deadlineIso})` : `Due ${m.deadlineIso}`}
            </span>
          )}
        </div>
      )}

      {/* Green = Planned duration, Orange = Time beyond plan, Red = Not started by start date */}
      <div
        className={`h-2.5 w-full overflow-hidden rounded-full flex ${
          dark ? "bg-white/15" : "bg-[var(--accent-soft)]"
        }`}
        role="img"
        aria-label={tooltipText}
        title={tooltipText}
      >
        {m.missedStartDate ? (
          <div className="h-full w-full rounded-full bg-[var(--status-gap)]" />
        ) : m.isNotStarted ? (
          <div className="h-full w-1/4 rounded-full bg-[var(--priority-low-text)]/45" />
        ) : (
          <>
            <div
              className="h-full bg-[var(--status-covered)] transition-all"
              style={{ width: `${Math.max(5, m.plannedBarPercent)}%` }}
            />
            {m.overrunBarPercent > 0 && (
              <div
                className="h-full bg-[var(--status-risk)] transition-all"
                style={{ width: `${Math.max(5, m.overrunBarPercent)}%` }}
              />
            )}
          </>
        )}
      </div>

      {!compact && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 text-[11px] ${
            dark ? "text-[var(--text-on-dark-muted)]" : "text-[var(--text-muted)]"
          }`}
        >
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[var(--status-covered)]" />
              Planned ({formatMinutesAsHours(m.estimatedMinutes)})
            </span>
            {m.additionalMinutes > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[var(--status-risk)] font-medium">
                <span className="h-2 w-2 rounded-full bg-[var(--status-risk)]" />
                Extra taken (+{formatMinutesAsHours(m.additionalMinutes)})
              </span>
            )}
            {m.missedStartDate && (
              <span className="inline-flex items-center gap-1.5 text-[var(--status-gap)] font-medium">
                <span className="h-2 w-2 rounded-full bg-[var(--status-gap)]" />
                Not started by {m.startDateIso ?? "today"}
              </span>
            )}
          </div>
          {m.startDateIso && (
            <span className="opacity-75">
              {m.startDateIso} → {m.deadlineIso ?? "Open"}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
