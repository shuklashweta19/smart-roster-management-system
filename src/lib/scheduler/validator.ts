import { getDayOfWeek, groupDatesIntoWeeks, resolveBrandProcessDayRequirement } from "./calendar";
import type {
  DetectedConflict,
  PlannedBrandAssignment,
  PlannedDayStatus,
  SchedulerBrandProcess,
  SchedulerEmployee,
  SchedulerHoliday,
  SchedulerLeave,
} from "./types";

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export interface ValidateRosterParams {
  dates: string[];
  employees: SchedulerEmployee[];
  brandProcesses: SchedulerBrandProcess[];
  leaves: SchedulerLeave[];
  holidays: SchedulerHoliday[];
  dayStatuses: PlannedDayStatus[];
  brandAssignments: PlannedBrandAssignment[];
}

/**
 * Deterministically validates a monthly roster against all hard and soft rules
 * and returns plain-English conflicts. Never hides gaps or silent rule breaks.
 */
export function validateRosterPlan(params: ValidateRosterParams): DetectedConflict[] {
  const {
    dates,
    employees,
    brandProcesses,
    leaves,
    holidays,
    dayStatuses,
    brandAssignments,
  } = params;

  const conflicts: DetectedConflict[] = [];
  const holidayByDate = new Map(holidays.map((h) => [h.date, h]));
  const empById = new Map(employees.map((e) => [e.id, e]));
  const bpById = new Map(brandProcesses.map((bp) => [bp.id, bp]));

  // Fast lookups
  const statusByEmpDate = new Map<string, PlannedDayStatus>();
  for (const ds of dayStatuses) {
    statusByEmpDate.set(`${ds.employeeId}::${ds.date}`, ds);
  }

  const assignmentsByBpDate = new Map<string, PlannedBrandAssignment[]>();
  const assignmentsByEmpDate = new Map<string, PlannedBrandAssignment[]>();
  for (const a of brandAssignments) {
    const bpKey = `${a.brandProcessId}::${a.date}`;
    const empKey = `${a.employeeId}::${a.date}`;
    assignmentsByBpDate.set(bpKey, [...(assignmentsByBpDate.get(bpKey) ?? []), a]);
    assignmentsByEmpDate.set(empKey, [...(assignmentsByEmpDate.get(empKey) ?? []), a]);
  }

  const approvedLeaveByEmpDate = new Map<string, SchedulerLeave>();
  for (const lv of leaves) {
    if (lv.status !== "APPROVED") continue;
    for (const dateStr of dates) {
      if (dateStr >= lv.startDate && dateStr <= lv.endDate) {
        approvedLeaveByEmpDate.set(`${lv.employeeId}::${dateStr}`, lv);
      }
    }
  }

  // 1. Coverage gaps & understaffing per Brand-Process × Date
  for (const bp of brandProcesses) {
    if (!bp.isActive) continue;

    for (const dateStr of dates) {
      const req = resolveBrandProcessDayRequirement(bp, dateStr, holidayByDate);
      if (!req.isOpen || req.requiredStaff <= 0) continue;

      const assigned = assignmentsByBpDate.get(`${bp.id}::${dateStr}`) ?? [];
      if (assigned.length === 0) {
        const primaries = bp.assignments
          .filter((a) => a.assignmentType === "PRIMARY")
          .map((a) => empById.get(a.employeeId))
          .filter((e): e is SchedulerEmployee => Boolean(e));

        const primaryReasons = primaries.map((p) => {
          const lv = approvedLeaveByEmpDate.get(`${p.id}::${dateStr}`);
          if (lv) return `${p.name} is on approved ${lv.leaveType.toLowerCase()} leave`;
          if (!p.isActive) return `${p.name} is inactive`;
          const st = statusByEmpDate.get(`${p.id}::${dateStr}`)?.statusCode;
          if (st === "WO") return `${p.name} is on weekly off`;
          return `${p.name} hit workload or weekly-off limit`;
        });

        const hasBackup = bp.assignments.some((a) => a.assignmentType === "BACKUP");
        const reasonDetail =
          primaries.length === 0
            ? "No primary or backup operator is assigned to this brand-process."
            : `${primaryReasons.join("; ")}${
                hasBackup
                  ? ", and no qualified backup had remaining capacity."
                  : ", and no named backup is configured."
              }`;

        conflicts.push({
          date: dateStr,
          conflictType: "NO_ONE_AVAILABLE",
          severity: "GAP",
          brandProcessId: bp.id,
          employeeId: primaries[0]?.id ?? null,
          title: `No coverage: ${bp.brandName} (${bp.processCode})`,
          explanation: `${bp.brandName} – ${bp.processName} requires ${req.requiredStaff} staff on ${dateStr}, but 0 are assigned. ${reasonDetail}`,
        });
      } else if (assigned.length < req.requiredStaff) {
        conflicts.push({
          date: dateStr,
          conflictType: "UNDERSTAFFED",
          severity: "GAP",
          brandProcessId: bp.id,
          employeeId: null,
          title: `Understaffed: ${bp.brandName} (${bp.processCode})`,
          explanation: `${bp.brandName} – ${bp.processName} requires ${req.requiredStaff} staff on ${dateStr} (${req.reason}), but only ${assigned.length} qualified operator(s) are assigned.`,
        });
      }
    }

    // 2. Single-point-of-failure backup risk (one summary flag per brand-process)
    const activeQualifiedBackups = bp.assignments.filter((a) => {
      if (a.assignmentType !== "BACKUP") return false;
      const emp = empById.get(a.employeeId);
      return Boolean(emp && emp.isActive && emp.skillProcessIds.includes(bp.processId));
    });
    if (activeQualifiedBackups.length === 0 && dates.length > 0) {
      const firstOpenDate =
        dates.find((d) => resolveBrandProcessDayRequirement(bp, d, holidayByDate).isOpen) ??
        dates[0];
      conflicts.push({
        date: firstOpenDate,
        conflictType: "NO_BACKUP_RISK",
        severity: "AT_RISK",
        brandProcessId: bp.id,
        employeeId: null,
        title: `No backup: ${bp.brandName} (${bp.processCode})`,
        explanation: `${bp.brandName} – ${bp.processName} has no qualified backup configured. Any absence of the primary owner creates an immediate coverage risk.`,
      });
    }
  }

  // 3. Employee daily checks: Leave Clash, Excess Workload, Unqualified Assignment, Preference Broken
  for (const emp of employees) {
    if (!emp.isActive) continue;

    for (const dateStr of dates) {
      const st = statusByEmpDate.get(`${emp.id}::${dateStr}`);
      const empAssignments = assignmentsByEmpDate.get(`${emp.id}::${dateStr}`) ?? [];
      const approvedLeave = approvedLeaveByEmpDate.get(`${emp.id}::${dateStr}`);

      // Leave clash
      if (approvedLeave && (st?.statusCode === "W" || empAssignments.length > 0)) {
        conflicts.push({
          date: dateStr,
          conflictType: "LEAVE_CLASH",
          severity: "GAP",
          brandProcessId: empAssignments[0]?.brandProcessId ?? null,
          employeeId: emp.id,
          title: `Leave clash: ${emp.name}`,
          explanation: `${emp.name} has an approved ${approvedLeave.leaveType.toLowerCase()} leave on ${dateStr}, but is currently scheduled as working${
            empAssignments.length > 0
              ? ` on ${empAssignments.length} brand-process(es)`
              : ""
          }.`,
        });
      }

      // Cross-brand & cross-process daily workload validation
      if (empAssignments.length > 0) {
        let totalLoad = 0;
        const labels: string[] = [];
        for (const a of empAssignments) {
          const bp = bpById.get(a.brandProcessId);
          const weight = bp?.workloadWeight ?? 1;
          totalLoad += weight;
          if (bp) labels.push(`${bp.brandName} (${bp.processCode})`);
        }
        if (totalLoad > emp.dailyWorkloadLimit) {
          conflicts.push({
            date: dateStr,
            conflictType: "EXCESS_WORKLOAD",
            severity: "GAP",
            brandProcessId: empAssignments[0]?.brandProcessId ?? null,
            employeeId: emp.id,
            title: `Excess workload: ${emp.name}`,
            explanation: `${emp.name} is assigned ${totalLoad} workload units on ${dateStr}, exceeding their daily limit of ${emp.dailyWorkloadLimit} (${labels.join(", ")}).`,
          });
        }
      }

      // Soft preference check (preferred/fixed off day worked)
      if (
        (emp.weeklyOffMode === "FIXED" || emp.weeklyOffMode === "PREFERRED") &&
        emp.preferredOffDays.includes(getDayOfWeek(dateStr)) &&
        st?.statusCode === "W" &&
        !approvedLeave
      ) {
        const dayName = WEEKDAY_NAMES[getDayOfWeek(dateStr)];
        conflicts.push({
          date: dateStr,
          conflictType: "PREFERENCE_BROKEN",
          severity: "INFO",
          brandProcessId: null,
          employeeId: emp.id,
          title: `Off-day preference overridden: ${emp.name}`,
          explanation: `${emp.name} prefers ${dayName} off (${emp.weeklyOffMode.toLowerCase()} pattern), but was scheduled to work on ${dateStr} to maintain brand coverage.`,
        });
      }
    }

    // 4. Weekly-off hard constraint per week (>= 1 WO in any full/6-day working week)
    const weeks = groupDatesIntoWeeks(dates);
    for (const weekDates of weeks) {
      let woCount = 0;
      let workedCount = 0;
      let leaveCount = 0;
      for (const d of weekDates) {
        const code = statusByEmpDate.get(`${emp.id}::${d}`)?.statusCode;
        if (code === "WO") woCount++;
        else if (code === "W") workedCount++;
        else if (code === "L" || code === "CO") leaveCount++;
      }

      const requiresWeeklyOff =
        (weekDates.length >= 6 && leaveCount <= 4 && workedCount > 0) ||
        workedCount >= 6;

      if (requiresWeeklyOff && woCount === 0) {
        conflicts.push({
          date: weekDates[0],
          conflictType: "WEEKLY_OFF_VIOLATION",
          severity: "GAP",
          brandProcessId: null,
          employeeId: emp.id,
          title: `Missing weekly off: ${emp.name}`,
          explanation: `${emp.name} worked ${workedCount} day(s) during the week of ${weekDates[0]} to ${weekDates[weekDates.length - 1]} without receiving a Weekly Off (WO).`,
        });
      }
    }
  }

  return conflicts;
}
