"use client";

import React from "react";
import { ROSTER_STATUS_META, RosterStatusPill } from "@/components/RosterStatusPill";
import type {
  DayStatusCode,
  ModalBrandProcess,
  ModalConflict,
  ModalEmployee,
} from "@/components/RosterCellModal";
import { resolveBrandProcessDayRequirement } from "@/lib/scheduler/calendar";
import type { SchedulerBrandProcess, SchedulerHoliday } from "@/lib/scheduler/types";
import {
  DateMeta,
  summarizeEmployeeDayAssignments,
} from "@/lib/rosterLookups";

export interface BpInspectPayload {
  brandName: string;
  processCode: string;
  bpId: string;
  dateStr: string;
  requiredStaff: number;
  reason: string;
}

interface RosterEmployeeRowProps {
  emp: ModalEmployee;
  visibleDates: string[];
  dateMetaMap: Map<string, DateMeta>;
  dayStatusMap: Map<
    string,
    { statusCode: DayStatusCode; isManualOverride: boolean; notes: string | null }
  >;
  assignmentsByEmpDate: Map<string, string[]>;
  conflictsByEmpDate: Map<string, ModalConflict[]>;
  brandProcessById: Map<string, ModalBrandProcess>;
  flashingDate: string | null;
  onEditCell: (employee: ModalEmployee, dateStr: string) => void;
}

export const RosterEmployeeRow = React.memo(function RosterEmployeeRow({
  emp,
  visibleDates,
  dateMetaMap,
  dayStatusMap,
  assignmentsByEmpDate,
  conflictsByEmpDate,
  brandProcessById,
  flashingDate,
  onEditCell,
}: RosterEmployeeRowProps) {
  return (
    <tr className="hover:bg-[var(--accent-soft)]/35">
      <th
        scope="row"
        className="sticky left-0 z-10 border-r border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2 text-left font-medium text-[var(--text-main)]"
      >
        <div className="font-semibold leading-snug">{emp.name}</div>
        <div className="text-xs font-normal text-[var(--text-muted)]">
          {emp.pod?.name ?? "No Pod"} · {emp.dailyWorkloadLimit} units max
        </div>
      </th>
      {visibleDates.map((d) => {
        const meta = dateMetaMap.get(d);
        const isWeekend = meta?.isWeekend ?? false;
        const isToday = meta?.isToday ?? false;
        const cellKey = `${emp.id}::${d}`;
        const st = dayStatusMap.get(cellKey);
        const code = st?.statusCode ?? "W";
        const bpIds = assignmentsByEmpDate.get(cellKey) ?? [];
        const cellConflicts = conflictsByEmpDate.get(cellKey) ?? [];

        let hasGap = false;
        let hasRuleIssue = false;
        for (let i = 0; i < cellConflicts.length; i++) {
          const ct = cellConflicts[i].conflictType;
          if (ct === "NO_ONE_AVAILABLE" || ct === "UNDERSTAFFED") {
            hasGap = true;
            break;
          }
          if (
            ct === "WEEKLY_OFF_VIOLATION" ||
            ct === "EXCESS_WORKLOAD" ||
            ct === "LEAVE_CLASH"
          ) {
            hasRuleIssue = true;
          }
        }

        const { totalUnits, labelText } = summarizeEmployeeDayAssignments(
          bpIds,
          brandProcessById
        );
        const workloadText =
          code === "W"
            ? ` · Workload: ${totalUnits} of ${emp.dailyWorkloadLimit} units`
            : "";
        const plainTooltip = hasGap
          ? `Gap: ${cellConflicts[0]?.explanation ?? "Nobody covers a process on this day"}${workloadText}`
          : hasRuleIssue
            ? `Rule issue: ${cellConflicts[0]?.explanation ?? "Rule warning on this day"}${workloadText}`
            : code === "W"
              ? `${ROSTER_STATUS_META.W.label}${
                  labelText ? ` — ${labelText}` : " (standby)"
                }${workloadText}`
              : `${ROSTER_STATUS_META[code].label} — ${ROSTER_STATUS_META[code].description}`;

        return (
          <td
            key={d}
            className={`border-b border-r border-[var(--border-subtle)] p-1.5 text-center align-middle ${
              flashingDate === d
                ? "cell-flash"
                : isToday
                  ? "bg-[var(--accent-primary)]/25 border-x-2 border-x-[var(--accent-primary)]"
                  : isWeekend
                    ? "bg-[#e4ecf6]"
                    : "bg-[var(--bg-card-solid)]"
            }`}
          >
            <button
              type="button"
              onClick={() => onEditCell(emp, d)}
              title={`${emp.name} on ${d}: ${plainTooltip}`}
              className="inline-flex items-center justify-center rounded-xl"
            >
              <RosterStatusPill
                code={code}
                variant="grid"
                hasGap={hasGap}
                hasRuleIssue={hasRuleIssue}
                hasManualEdit={Boolean(st?.isManualOverride)}
                tooltip={plainTooltip}
              />
            </button>
          </td>
        );
      })}
    </tr>
  );
});

interface RosterBpRowProps {
  bp: SchedulerBrandProcess;
  visibleDates: string[];
  dateMetaMap: Map<string, DateMeta>;
  holidayMap: Map<string, SchedulerHoliday>;
  assignmentsByBpDate: Map<
    string,
    Array<{ employeeId: string; isReplacement: boolean }>
  >;
  conflictsByBpDate: Map<string, ModalConflict[]>;
  onInspectBpCell: (payload: BpInspectPayload) => void;
}

export const RosterBpRow = React.memo(function RosterBpRow({
  bp,
  visibleDates,
  dateMetaMap,
  holidayMap,
  assignmentsByBpDate,
  conflictsByBpDate,
  onInspectBpCell,
}: RosterBpRowProps) {
  const hasBackup = bp.assignments.some((a) => a.assignmentType === "BACKUP");

  return (
    <tr className="hover:bg-[var(--accent-soft)]/35">
      <th
        scope="row"
        className="sticky left-0 z-10 border-r border-[var(--border-subtle)] bg-[var(--bg-card-solid)] px-3 py-2 text-left font-medium text-[var(--text-main)]"
      >
        <div className="font-semibold">{bp.brandName}</div>
        <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
          <span className="font-mono font-bold text-[var(--status-covered)]">
            {bp.processCode}
          </span>
          <span>· Min {bp.minStaff}</span>
          {!hasBackup && (
            <span className="text-[var(--status-risk-text)] font-medium">
              · No backup
            </span>
          )}
        </div>
      </th>
      {visibleDates.map((d) => {
        const meta = dateMetaMap.get(d);
        const isWeekend = meta?.isWeekend ?? false;
        const isToday = meta?.isToday ?? false;
        const req = resolveBrandProcessDayRequirement(bp, d, holidayMap);
        const key = `${bp.id}::${d}`;
        const assigned = assignmentsByBpDate.get(key) ?? [];
        const bpConflicts = conflictsByBpDate.get(key) ?? [];

        if (!req.isOpen) {
          return (
            <td
              key={d}
              className={`border-b border-r border-[var(--border-subtle)] p-1.5 text-center align-middle ${
                isToday
                  ? "bg-[var(--accent-primary)]/25 border-x-2 border-x-[var(--accent-primary)]"
                  : "bg-[#e4ecf6]"
              }`}
              title={req.reason}
            >
              <span className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--priority-low-border)] bg-[var(--priority-low-bg)] px-2 py-1 text-xs font-medium text-[var(--priority-low-text)]">
                Off
              </span>
            </td>
          );
        }

        const isGap = assigned.length < req.requiredStaff;
        const cellStyle = isGap
          ? "bg-[var(--status-gap-bg)] text-[var(--status-gap-text)] border-[var(--status-gap-border)]"
          : !hasBackup
            ? "bg-[var(--status-risk-bg)] text-[var(--status-risk-text)] border-[var(--status-risk-border)]"
            : "bg-[var(--status-covered-bg)] text-[var(--status-covered-text)] border-[var(--status-covered-border)]";

        return (
          <td
            key={d}
            className={`border-b border-r border-[var(--border-subtle)] p-1.5 text-center align-middle ${
              isToday
                ? "bg-[var(--accent-primary)]/25 border-x-2 border-x-[var(--accent-primary)]"
                : isWeekend
                  ? "bg-[#e4ecf6]"
                  : "bg-[var(--bg-card-solid)]"
            }`}
          >
            <button
              type="button"
              onClick={() =>
                onInspectBpCell({
                  brandName: bp.brandName,
                  processCode: bp.processCode,
                  bpId: bp.id,
                  dateStr: d,
                  requiredStaff: req.requiredStaff,
                  reason: req.reason,
                })
              }
              title={
                bpConflicts[0]?.explanation ??
                `${assigned.length}/${req.requiredStaff} covered`
              }
              className={`w-full rounded-xl border px-2 py-1 text-xs font-semibold ${cellStyle}`}
            >
              {assigned.length}/{req.requiredStaff}
            </button>
          </td>
        );
      })}
    </tr>
  );
});
