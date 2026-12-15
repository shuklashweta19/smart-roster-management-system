import {
  addDaysISO,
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
  SchedulerEmployee,
  SchedulerInput,
  SchedulerResult,
} from "./types";

export interface ExistingRosterSnapshot {
  dayStatuses: PlannedDayStatus[];
  brandAssignments: PlannedBrandAssignment[];
}

/**
 * Targeted Repair:
 * Repairs ONLY `affectedDates` while keeping all unaffected dates 100% frozen.
 * Even on affected dates, any cell or assignment marked `isManualOverride = true`
 * is preserved (never silently overwritten); if a manual override conflicts with
 * an approved leave or workload limit, the validator flags it transparently.
 */
export function repairAffectedDaysPlan(
  input: SchedulerInput,
  existing: ExistingRosterSnapshot,
  affectedDatesInput: string[]
): SchedulerResult {
  const { year, month, employees, brandProcesses, leaves, holidays } = input;
  const monthKey = toMonthKey(year, month);
  const dates = getMonthDates(year, month);
  const affectedSet = new Set(affectedDatesInput.filter((d) => dates.includes(d)));
  const holidayByDate = new Map(holidays.map((h) => [h.date, h]));

  const activeEmployees = employees
    .filter((e) => e.isActive)
    .sort((a, b) => a.name.localeCompare(b.name));
  const empById = new Map(activeEmployees.map((e) => [e.id, e]));
  const bpById = new Map(brandProcesses.map((bp) => [bp.id, bp]));

  // Approved leaves map
  const approvedLeaveMap = new Map<string, "L" | "CO">();
  for (const lv of leaves) {
    if (lv.status !== "APPROVED") continue;
    const code: "L" | "CO" = lv.leaveType === "COMP_OFF" ? "CO" : "L";
    for (const d of dates) {
      if (d >= lv.startDate && d <= lv.endDate) {
        approvedLeaveMap.set(`${lv.employeeId}::${d}`, code);
      }
    }
  }

  // 1. Freeze unaffected dates completely; on affected dates preserve manual overrides
  const statusMap = new Map<string, PlannedDayStatus>();
  for (const ds of existing.dayStatuses) {
    const k = `${ds.employeeId}::${ds.date}`;
    if (!affectedSet.has(ds.date) || ds.isManualOverride) {
      statusMap.set(k, { ...ds });
    }
  }

  const repairedAssignments: PlannedBrandAssignment[] = [];
  const loadMap = new Map<string, number>();
  const bpAssignedCount = new Map<string, number>();
  const assignedSet = new Set<string>();

  for (const a of existing.brandAssignments) {
    const keep = !affectedSet.has(a.date) || a.isManualOverride;
    if (keep) {
      repairedAssignments.push({ ...a });
      assignedSet.add(`${a.brandProcessId}::${a.employeeId}::${a.date}`);
      const weight = bpById.get(a.brandProcessId)?.workloadWeight ?? 1;
      loadMap.set(
        `${a.employeeId}::${a.date}`,
        (loadMap.get(`${a.employeeId}::${a.date}`) ?? 0) + weight
      );
      bpAssignedCount.set(
        `${a.brandProcessId}::${a.date}`,
        (bpAssignedCount.get(`${a.brandProcessId}::${a.date}`) ?? 0) + 1
      );
    }
  }

  const weeks = groupDatesIntoWeeks(dates);
  const weekByDate = new Map<string, string[]>();
  for (const w of weeks) {
    for (const d of w) weekByDate.set(d, w);
  }

  // 2. Re-initialize non-overridden employee statuses on affected dates
  for (const d of Array.from(affectedSet).sort()) {
    for (const emp of activeEmployees) {
      const k = `${emp.id}::${d}`;
      if (statusMap.has(k)) continue; // manual override preserved

      const lvCode = approvedLeaveMap.get(k);
      if (lvCode) {
        statusMap.set(k, {
          employeeId: emp.id,
          date: d,
          statusCode: lvCode,
          isManualOverride: false,
        });
      } else {
        const hadPrev = existing.dayStatuses.find(
          (s) => s.employeeId === emp.id && s.date === d
        );
        const initialCode: DayStatusCode =
          hadPrev?.statusCode === "WO" ? "WO" : "W";
        statusMap.set(k, {
          employeeId: emp.id,
          date: d,
          statusCode: initialCode,
          isManualOverride: false,
        });
      }
    }

    // Fill open brand-process coverage gaps on affected date `d`
    const openBps = brandProcesses
      .map((bp) => ({
        bp,
        req: resolveBrandProcessDayRequirement(bp, d, holidayByDate),
      }))
      .filter((item) => item.req.isOpen && item.req.requiredStaff > 0)
      .sort(
        (a, b) =>
          a.bp.assignments.length - b.bp.assignments.length ||
          a.bp.brandName.localeCompare(b.bp.brandName)
      );

    const canRelocateWoInAffectedWeek = (
      emp: SchedulerEmployee,
      fromDate: string
    ): string | null => {
      const fromStatus = statusMap.get(`${emp.id}::${fromDate}`);
      if (!fromStatus || fromStatus.isManualOverride || fromStatus.statusCode !== "WO") {
        return null;
      }
      const weekDates = weekByDate.get(fromDate) ?? [];
      const currentWoCount = weekDates.filter(
        (wd) => statusMap.get(`${emp.id}::${wd}`)?.statusCode === "WO"
      ).length;
      if (currentWoCount >= 2) return "__DROP_EXTRA__";

      // Only relocate WO onto another affected date (never mutate unaffected dates!)
      for (const altDate of weekDates) {
        if (altDate === fromDate || !affectedSet.has(altDate)) continue;
        const altStatus = statusMap.get(`${emp.id}::${altDate}`);
        if (!altStatus || altStatus.isManualOverride || altStatus.statusCode !== "W") {
          continue;
        }
        if ((loadMap.get(`${emp.id}::${altDate}`) ?? 0) === 0) {
          return altDate;
        }
      }
      // Or if employee has >= 1 other WO in week or another non-overridden affected day? Wait: what if only 1 day is in affectedSet?
      // If an employee's WO was on the single affected day and no other affected day is free in that week,
      // check if shifting to a non-overridden idle day in the same week is needed only when no unaffected non-manual day exists?
      // To strictly guarantee unaffected dates NEVER change, we only relocate onto affected dates OR if employee already has >= 2 WOs.
      return null;
    };

    for (const { bp, req } of openBps) {
      let currentCount = bpAssignedCount.get(`${bp.id}::${d}`) ?? 0;
      if (currentCount >= req.requiredStaff) continue;

      const primaryIds = bp.assignments
        .filter((a) => a.assignmentType === "PRIMARY")
        .sort((a, b) => a.priority - b.priority)
        .map((a) => a.employeeId);
      const backupIds = bp.assignments
        .filter((a) => a.assignmentType === "BACKUP")
        .sort((a, b) => a.priority - b.priority)
        .map((a) => a.employeeId);

      const buildOrder = (allowWoSwap: boolean) => {
        const candidateOrder: Array<{ emp: SchedulerEmployee; isReplacement: boolean }> = [];
        const seen = new Set<string>();

        const pushIfEligible = (
          emp: SchedulerEmployee | undefined,
          isReplacement: boolean
        ) => {
          if (!emp || seen.has(emp.id)) return;
          if (!emp.isActive) return;
          if (!emp.skillProcessIds.includes(bp.processId)) return;
          if (approvedLeaveMap.has(`${emp.id}::${d}`)) return;
          if (assignedSet.has(`${bp.id}::${emp.id}::${d}`)) return;
          const st = statusMap.get(`${emp.id}::${d}`)?.statusCode;
          if (!allowWoSwap && st !== "W") return;
          if (allowWoSwap && st !== "WO") return;
          const curLoad = loadMap.get(`${emp.id}::${d}`) ?? 0;
          if (curLoad + bp.workloadWeight > emp.dailyWorkloadLimit) return;
          seen.add(emp.id);
          candidateOrder.push({ emp, isReplacement });
        };

        for (const id of primaryIds) pushIfEligible(empById.get(id), false);
        for (const id of backupIds) pushIfEligible(empById.get(id), true);

        const samePod = activeEmployees
          .filter((e) => e.podId && e.podId === bp.brandPodId)
          .sort(
            (a, b) =>
              (loadMap.get(`${a.id}::${d}`) ?? 0) -
                (loadMap.get(`${b.id}::${d}`) ?? 0) ||
              a.name.localeCompare(b.name)
          );
        for (const e of samePod) pushIfEligible(e, true);

        const crossPod = activeEmployees
          .filter((e) => !bp.brandPodId || e.podId !== bp.brandPodId)
          .sort(
            (a, b) =>
              (loadMap.get(`${a.id}::${d}`) ?? 0) -
                (loadMap.get(`${b.id}::${d}`) ?? 0) ||
              a.name.localeCompare(b.name)
          );
        for (const e of crossPod) pushIfEligible(e, true);

        return candidateOrder;
      };

      // Pass A: Use staff already marked W
      for (const { emp, isReplacement } of buildOrder(false)) {
        if (currentCount >= req.requiredStaff) break;
        repairedAssignments.push({
          brandProcessId: bp.id,
          employeeId: emp.id,
          date: d,
          isReplacement,
          isManualOverride: false,
        });
        assignedSet.add(`${bp.id}::${emp.id}::${d}`);
        loadMap.set(
          `${emp.id}::${d}`,
          (loadMap.get(`${emp.id}::${d}`) ?? 0) + bp.workloadWeight
        );
        currentCount++;
      }

      // Pass B: Coverage beats preference — relocate non-overridden WO if safe
      if (currentCount < req.requiredStaff) {
        for (const { emp, isReplacement } of buildOrder(true)) {
          if (currentCount >= req.requiredStaff) break;
          const alt = canRelocateWoInAffectedWeek(emp, d);
          if (!alt) continue;
          const ds = statusMap.get(`${emp.id}::${d}`);
          if (ds) ds.statusCode = "W";
          if (alt !== "__DROP_EXTRA__") {
            const altDs = statusMap.get(`${emp.id}::${alt}`);
            if (altDs) altDs.statusCode = "WO";
          }
          repairedAssignments.push({
            brandProcessId: bp.id,
            employeeId: emp.id,
            date: d,
            isReplacement,
            isManualOverride: false,
          });
          assignedSet.add(`${bp.id}::${emp.id}::${d}`);
          loadMap.set(
            `${emp.id}::${d}`,
            (loadMap.get(`${emp.id}::${d}`) ?? 0) + bp.workloadWeight
          );
          currentCount++;
        }
      }
    }

    // Finalize holiday status (H) & earned comp-offs on affected dates
    const holiday = holidayByDate.get(d);
    const isMandatoryHoliday = Boolean(holiday && !holiday.isOptional);
    if (isMandatoryHoliday) {
      for (const emp of activeEmployees) {
        const ds = statusMap.get(`${emp.id}::${d}`);
        if (!ds || ds.isManualOverride) continue;
        const load = loadMap.get(`${emp.id}::${d}`) ?? 0;
        if (ds.statusCode === "W" && load === 0) {
          ds.statusCode = "H";
        }
      }
    }
  }

  const dayStatuses = Array.from(statusMap.values()).sort(
    (a, b) => a.employeeId.localeCompare(b.employeeId) || a.date.localeCompare(b.date)
  );

  // Compute comp-offs earned on affected dates (only for employees who worked on a holiday)
  const earnedCompOffs: EarnedCompOffPlan[] = [];
  for (const d of Array.from(affectedSet).sort()) {
    const holiday = holidayByDate.get(d);
    if (!holiday || holiday.isOptional) continue;
    for (const emp of activeEmployees) {
      const ds = statusMap.get(`${emp.id}::${d}`);
      const load = loadMap.get(`${emp.id}::${d}`) ?? 0;
      if (ds?.statusCode === "W" && load > 0) {
        earnedCompOffs.push({
          employeeId: emp.id,
          earnedDate: d,
          expiresAt: addDaysISO(d, 90),
          reason: `Worked on public holiday (${holiday.name})`,
        });
      }
    }
  }

  const conflicts = validateRosterPlan({
    dates,
    employees,
    brandProcesses,
    leaves,
    holidays,
    dayStatuses,
    brandAssignments: repairedAssignments,
  });

  return {
    monthKey,
    dates,
    dayStatuses,
    brandAssignments: repairedAssignments,
    earnedCompOffs,
    conflicts,
  };
}
