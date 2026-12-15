import {
  addDaysISO,
  getDayOfWeek,
  getMonthDates,
  groupDatesIntoWeeks,
  resolveBrandProcessDayRequirement,
  toMonthKey,
} from "./calendar";
import { validateRosterPlan } from "./validator";
import type {
  DayStatusCode,
  EarnedCompOffPlan,
  PlannedBrandAssignment,
  PlannedDayStatus,
  SchedulerBrandProcess,
  SchedulerEmployee,
  SchedulerInput,
  SchedulerResult,
} from "./types";

/**
 * Deterministic monthly roster generator.
 *
 * Scheduling Flow:
 * 1. Lock approved leaves (`L`, or `CO` for comp-off leaves) — hard constraint.
 * 2. Plan target weekly-off days (`WO`) per week respecting weeklyOffCount & patterns.
 * 3. For each date (scarcity-first across open brand-processes):
 *    - Tier 1: Assigned Primary (not on leave, not on WO, within daily workload limit)
 *    - Tier 2: Named Backup by priority (same constraints)
 *    - Tier 3: Qualified same-pod specialist (lowest workload first)
 *    - Tier 4: Qualified cross-pod specialist (lowest workload first)
 *    - Tier 5: Coverage-over-preference swap (relocate a candidate's WO to another
 *      day in the same week so coverage is met while keeping >= 1 WO/week).
 * 4. Finalize daily codes (`W`, `WO`, `L`, `H`, `CO`) and record earned comp-offs
 *    when working on a public holiday.
 * 5. Run `validateRosterPlan` so any unresolved gap or broken soft preference is
 *    reported transparently.
 */
export function generateRosterPlan(input: SchedulerInput): SchedulerResult {
  const { year, month, employees, brandProcesses, leaves, holidays } = input;
  const monthKey = toMonthKey(year, month);
  const dates = getMonthDates(year, month);
  const weeks = groupDatesIntoWeeks(dates);
  const holidayByDate = new Map(holidays.map((h) => [h.date, h]));

  const activeEmployees = employees
    .filter((e) => e.isActive)
    .sort((a, b) => a.name.localeCompare(b.name));

  // Track employee state per date
  const statusGrid = new Map<string, DayStatusCode>(); // key: empId::date
  const loadGrid = new Map<string, number>(); // key: empId::date
  const assignments: PlannedBrandAssignment[] = [];
  const assignedSet = new Set<string>(); // key: bpId::empId::date
  const extraShiftCounts = new Map<string, number>(); // fairness tie-breaker

  const key = (empId: string, d: string) => `${empId}::${d}`;

  // Build quick lookup: is date an approved leave?
  const approvedLeaveMap = new Map<string, "L" | "CO">();
  for (const lv of leaves) {
    if (lv.status !== "APPROVED") continue;
    const code: "L" | "CO" = lv.leaveType === "COMP_OFF" ? "CO" : "L";
    for (const d of dates) {
      if (d >= lv.startDate && d <= lv.endDate) {
        approvedLeaveMap.set(key(lv.employeeId, d), code);
      }
    }
  }

  // Step 1 & 2: Initialize leave days and plan weekly offs per week
  for (const emp of activeEmployees) {
    for (const d of dates) {
      const lvCode = approvedLeaveMap.get(key(emp.id, d));
      if (lvCode) {
        statusGrid.set(key(emp.id, d), lvCode);
      } else {
        statusGrid.set(key(emp.id, d), "W");
      }
      loadGrid.set(key(emp.id, d), 0);
    }
  }

  // Precompute which brand-processes each employee is PRIMARY on
  const primaryBpsByEmp = new Map<string, SchedulerBrandProcess[]>();
  for (const bp of brandProcesses) {
    if (!bp.isActive) continue;
    for (const a of bp.assignments) {
      if (a.assignmentType === "PRIMARY") {
        primaryBpsByEmp.set(a.employeeId, [
          ...(primaryBpsByEmp.get(a.employeeId) ?? []),
          bp,
        ]);
      }
    }
  }

  // Plan initial WO days per employee per week
  for (let empIdx = 0; empIdx < activeEmployees.length; empIdx++) {
    const emp = activeEmployees[empIdx];
    const empPrimaries = primaryBpsByEmp.get(emp.id) ?? [];

    for (let weekIdx = 0; weekIdx < weeks.length; weekIdx++) {
      const weekDates = weeks[weekIdx];
      const availableDates = weekDates.filter(
        (d) => !approvedLeaveMap.has(key(emp.id, d))
      );
      if (availableDates.length === 0) continue;

      // Determine target WO count for this week (for short boundary weeks <= 3 days, only take WO if preferred day falls inside)
      const targetWoCount =
        weekDates.length >= 5
          ? Math.min(emp.weeklyOffCount, Math.max(1, availableDates.length - 1))
          : 0;

      const scoreOffCandidate = (d: string): number => {
        const dow = getDayOfWeek(d);
        let score = 0;

        // Pattern preference
        if (emp.weeklyOffMode === "ROTATIONAL") {
          const rotatedDow = (empIdx + weekIdx) % 7;
          if (dow === rotatedDow) score += 50;
        } else if (emp.preferredOffDays.includes(dow)) {
          score += emp.weeklyOffMode === "FIXED" ? 100 : 60;
        }

        // Prefer days when the employee's primary brands are closed anyway
        const openPrimaries = empPrimaries.filter(
          (bp) => resolveBrandProcessDayRequirement(bp, d, holidayByDate).isOpen
        ).length;
        score += (empPrimaries.length - openPrimaries) * 15;

        // Avoid placing WO on a public holiday if another normal day is available (unless Sunday)
        if (holidayByDate.has(d) && dow !== 0) score -= 5;

        return score;
      };

      const ranked = [...availableDates].sort(
        (a, b) => scoreOffCandidate(b) - scoreOffCandidate(a) || a.localeCompare(b)
      );

      let placed = 0;
      if (targetWoCount > 0) {
        for (const d of ranked) {
          if (placed >= targetWoCount) break;
          statusGrid.set(key(emp.id, d), "WO");
          placed++;
        }
      } else {
        // Short boundary week: still honor explicit preferred/fixed off day if present and employee has >= 2 available days
        for (const d of availableDates) {
          if (
            availableDates.length >= 2 &&
            emp.preferredOffDays.includes(getDayOfWeek(d)) &&
            placed < emp.weeklyOffCount
          ) {
            statusGrid.set(key(emp.id, d), "WO");
            placed++;
          }
        }
      }
    }
  }

  // Build week lookup per date for safe WO relocation
  const weekByDate = new Map<string, string[]>();
  for (const w of weeks) {
    for (const d of w) weekByDate.set(d, w);
  }

  // Helper: can employee cover `bp` on `dateStr` right now?
  const isQualifiedAndUnderLoad = (
    emp: SchedulerEmployee,
    bp: SchedulerBrandProcess,
    dateStr: string
  ) => {
    if (!emp.isActive) return false;
    if (!emp.skillProcessIds.includes(bp.processId)) return false;
    if (approvedLeaveMap.has(key(emp.id, dateStr))) return false;
    if (assignedSet.has(`${bp.id}::${emp.id}::${dateStr}`)) return false;
    const curLoad = loadGrid.get(key(emp.id, dateStr)) ?? 0;
    return curLoad + bp.workloadWeight <= emp.dailyWorkloadLimit;
  };

  // Helper: try relocating an employee's WO from `dateStr` to another working day in the same week
  const canRelocateWoInWeek = (
    emp: SchedulerEmployee,
    fromDate: string
  ): string | null => {
    const weekDates = weekByDate.get(fromDate) ?? [];
    const currentWoInWeek = weekDates.filter(
      (d) => statusGrid.get(key(emp.id, d)) === "WO"
    ).length;

    // If they already have another WO in the same week (e.g. weeklyOffCount=2), dropping this one still keeps >= 1 WO
    if (currentWoInWeek >= 2) {
      return "__DROP_EXTRA__";
    }

    // Otherwise find a day in the same week where they are W with 0 assignments so far
    for (const altDate of weekDates) {
      if (altDate === fromDate) continue;
      if (statusGrid.get(key(emp.id, altDate)) !== "W") continue;
      if ((loadGrid.get(key(emp.id, altDate)) ?? 0) === 0) {
        return altDate;
      }
    }
    return null;
  };

  const assignEmployeeToBp = (
    emp: SchedulerEmployee,
    bp: SchedulerBrandProcess,
    dateStr: string,
    isReplacement: boolean
  ) => {
    assignments.push({
      brandProcessId: bp.id,
      employeeId: emp.id,
      date: dateStr,
      isReplacement,
      isManualOverride: false,
    });
    assignedSet.add(`${bp.id}::${emp.id}::${dateStr}`);
    loadGrid.set(
      key(emp.id, dateStr),
      (loadGrid.get(key(emp.id, dateStr)) ?? 0) + bp.workloadWeight
    );
    if (isReplacement) {
      extraShiftCounts.set(emp.id, (extraShiftCounts.get(emp.id) ?? 0) + 1);
    }
  };

  // Step 3: Assign Brand-Processes day by day (scarcity-first)
  for (const dateStr of dates) {
    const openBps = brandProcesses
      .map((bp) => ({
        bp,
        req: resolveBrandProcessDayRequirement(bp, dateStr, holidayByDate),
      }))
      .filter((item) => item.req.isOpen && item.req.requiredStaff > 0)
      .sort((a, b) => {
        // Scarcity order: fewest qualified primaries/backups first, then brand name
        const aScore = a.bp.assignments.length;
        const bScore = b.bp.assignments.length;
        return (
          aScore - bScore ||
          a.bp.brandName.localeCompare(b.bp.brandName) ||
          a.bp.processCode.localeCompare(b.bp.processCode)
        );
      });

    for (const { bp, req } of openBps) {
      let covered = 0;

      const primaryIds = bp.assignments
        .filter((a) => a.assignmentType === "PRIMARY")
        .sort((a, b) => a.priority - b.priority)
        .map((a) => a.employeeId);

      const backupIds = bp.assignments
        .filter((a) => a.assignmentType === "BACKUP")
        .sort((a, b) => a.priority - b.priority)
        .map((a) => a.employeeId);

      const empById = new Map(activeEmployees.map((e) => [e.id, e]));

      // Build candidate list in strict tier order (for Pass A: only those currently "W")
      const tierCandidates = (allowWoSwap: boolean): Array<{ emp: SchedulerEmployee; isReplacement: boolean }> => {
        const list: Array<{ emp: SchedulerEmployee; isReplacement: boolean }> = [];
        const seen = new Set<string>();

        const pushIfOk = (emp: SchedulerEmployee | undefined, isReplacement: boolean) => {
          if (!emp || seen.has(emp.id)) return;
          if (!isQualifiedAndUnderLoad(emp, bp, dateStr)) return;
          const st = statusGrid.get(key(emp.id, dateStr));
          if (!allowWoSwap && st !== "W") return;
          if (allowWoSwap && st !== "WO") return;
          seen.add(emp.id);
          list.push({ emp, isReplacement });
        };

        // Tier 1: Primaries
        for (const id of primaryIds) pushIfOk(empById.get(id), false);
        // Tier 2: Named backups
        for (const id of backupIds) pushIfOk(empById.get(id), true);

        // Tier 3: Same-pod qualified specialists (sorted by lowest current load + fairness)
        const samePod = activeEmployees
          .filter((e) => e.podId && e.podId === bp.brandPodId)
          .sort(
            (a, b) =>
              (loadGrid.get(key(a.id, dateStr)) ?? 0) -
                (loadGrid.get(key(b.id, dateStr)) ?? 0) ||
              (extraShiftCounts.get(a.id) ?? 0) -
                (extraShiftCounts.get(b.id) ?? 0) ||
              a.name.localeCompare(b.name)
          );
        for (const e of samePod) pushIfOk(e, true);

        // Tier 4: Cross-pod qualified specialists
        const crossPod = activeEmployees
          .filter((e) => !bp.brandPodId || e.podId !== bp.brandPodId)
          .sort(
            (a, b) =>
              (loadGrid.get(key(a.id, dateStr)) ?? 0) -
                (loadGrid.get(key(b.id, dateStr)) ?? 0) ||
              (extraShiftCounts.get(a.id) ?? 0) -
                (extraShiftCounts.get(b.id) ?? 0) ||
              a.name.localeCompare(b.name)
          );
        for (const e of crossPod) pushIfOk(e, true);

        return list;
      };

      // Pass A: Use staff already scheduled as W
      for (const { emp, isReplacement } of tierCandidates(false)) {
        if (covered >= req.requiredStaff) break;
        assignEmployeeToBp(emp, bp, dateStr, isReplacement);
        covered++;
      }

      // Pass B: Coverage beats preference — relocate a candidate's WO to an idle day in the same week
      if (covered < req.requiredStaff) {
        for (const { emp, isReplacement } of tierCandidates(true)) {
          if (covered >= req.requiredStaff) break;
          const alt = canRelocateWoInWeek(emp, dateStr);
          if (!alt) continue;
          statusGrid.set(key(emp.id, dateStr), "W");
          if (alt !== "__DROP_EXTRA__") {
            statusGrid.set(key(emp.id, alt), "WO");
          }
          assignEmployeeToBp(emp, bp, dateStr, isReplacement);
          covered++;
        }
      }
    }
  }

  // Step 4: Finalize status codes (H for idle employees on public holidays) & earned comp-offs
  const dayStatuses: PlannedDayStatus[] = [];
  const earnedCompOffs: EarnedCompOffPlan[] = [];
  const earnedDedup = new Set<string>();

  for (const emp of activeEmployees) {
    for (const d of dates) {
      let code = statusGrid.get(key(emp.id, d)) ?? "W";
      const load = loadGrid.get(key(emp.id, d)) ?? 0;
      const holiday = holidayByDate.get(d);
      const isMandatoryHoliday = Boolean(holiday && !holiday.isOptional);

      // Public holidays do not force everyone off:
      // - If an employee is idle (0 assignments) on a holiday and not on leave/WO, mark H
      // - If an employee actually works on a public holiday, they earn a Comp-Off
      if (code === "W" && isMandatoryHoliday) {
        if (load === 0) {
          code = "H";
        } else {
          const dedupKey = key(emp.id, d);
          if (!earnedDedup.has(dedupKey)) {
            earnedDedup.add(dedupKey);
            earnedCompOffs.push({
              employeeId: emp.id,
              earnedDate: d,
              expiresAt: addDaysISO(d, 90),
              reason: `Worked on public holiday (${holiday?.name ?? d})`,
            });
          }
        }
      }

      dayStatuses.push({
        employeeId: emp.id,
        date: d,
        statusCode: code,
        isManualOverride: false,
      });
    }
  }

  // Step 5: Validate and collect plain-English conflicts
  const conflicts = validateRosterPlan({
    dates,
    employees,
    brandProcesses,
    leaves,
    holidays,
    dayStatuses,
    brandAssignments: assignments,
  });

  return {
    monthKey,
    dates,
    dayStatuses,
    brandAssignments: assignments,
    earnedCompOffs,
    conflicts,
  };
}
