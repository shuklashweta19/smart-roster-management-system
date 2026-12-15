"use client";

import React from "react";
import { computeTaskDurationMetrics, formatMinutesAsHours } from "@/lib/workforce";
import type { TaskStatus } from "@prisma/client";

export interface TaskDurationChartProps {
  status: TaskStatus;
  estimatedMinutes: number;
  actualMinutes: number;
  remainingMinutes?: number | null;
  deadline?: string | null;
  compact?: boolean;
}

export function TaskDurationChart({
  status,
  estimatedMinutes,
  actualMinutes,
  remainingMinutes,
  deadline,
  compact = false,
}: TaskDurationChartProps) {
  const m = computeTaskDurationMetrics({
    status,
    estimatedMinutes,
    actualMinutes,
    remainingMinutes,
    deadline,
  });

  return (
    <div className="space-y-1.5">
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-zinc-600">
            <span>
              Expected:{" "}
              <strong className="text-zinc-900">
                {formatMinutesAsHours(m.estimatedMinutes)}
              </strong>
            </span>
            <span>
              Actual:{" "}
              <strong className="text-zinc-900">
                {formatMinutesAsHours(m.actualMinutes)}
              </strong>
            </span>
            {m.additionalMinutes > 0 && (
              <span className="font-semibold text-orange-700">
                Additional overrun: +{formatMinutesAsHours(m.additionalMinutes)}
              </span>
            )}
            {m.remainingMinutes > 0 && !m.isNotStarted && status !== "COMPLETED" && (
              <span className="text-zinc-500">
                Remaining: {formatMinutesAsHours(m.remainingMinutes)}
              </span>
            )}
          </div>
          {deadline && (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                m.isOverdue
                  ? "bg-red-50 text-red-700 border border-red-200"
                  : "bg-[#F5F6F5] text-zinc-600 border border-[#E9EBEA]"
              }`}
            >
              {m.isOverdue ? `Overdue (${deadline.slice(0, 10)})` : `Due ${deadline.slice(0, 10)}`}
            </span>
          )}
        </div>
      )}

      {/* Horizontal Duration Bar: Red = Not started, Green = Planned/Expected, Orange = Overrun */}
      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-100 flex"
        role="img"
        aria-label={
          m.isNotStarted
            ? "Task not started"
            : `Expected ${formatMinutesAsHours(m.estimatedMinutes)}, Actual ${formatMinutesAsHours(m.actualMinutes)}`
        }
        title={
          m.isNotStarted
            ? `Not Started · Expected ${formatMinutesAsHours(m.estimatedMinutes)}`
            : `Planned: ${formatMinutesAsHours(m.plannedMinutesCovered)} · Overrun: ${formatMinutesAsHours(m.additionalMinutes)}`
        }
      >
        {m.isNotStarted ? (
          <div className="h-full w-full rounded-full bg-red-500" />
        ) : (
          <>
            <div
              className="h-full bg-[#22C55E] transition-all"
              style={{ width: `${Math.max(4, m.plannedBarPercent)}%` }}
            />
            {m.overrunBarPercent > 0 && (
              <div
                className="h-full bg-orange-500 transition-all"
                style={{ width: `${Math.max(4, m.overrunBarPercent)}%` }}
              />
            )}
          </>
        )}
      </div>

      {!compact && (
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-500">
          {m.isNotStarted ? (
            <span className="inline-flex items-center gap-1.5 text-red-700 font-medium">
              <span className="h-2 w-2 rounded-full bg-red-500" />
              Not Initiated (Expected {formatMinutesAsHours(m.estimatedMinutes)})
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
                Planned Duration
              </span>
              {m.additionalMinutes > 0 && (
                <span className="inline-flex items-center gap-1.5 text-orange-700 font-medium">
                  <span className="h-2 w-2 rounded-full bg-orange-500" />
                  Additional Overrun (+{formatMinutesAsHours(m.additionalMinutes)})
                </span>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
