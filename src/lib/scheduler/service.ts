import { prisma } from "@/lib/prisma";
import { formatDateISO } from "@/lib/validators";
import { getMonthDates, groupDateRangeByMonth, toMonthKey } from "./calendar";
export { groupDateRangeByMonth };
import { generateRosterPlan } from "./solver";
import { repairAffectedDaysPlan } from "./repair";
import { validateRosterPlan } from "./validator";
import { classifyRosterConflicts } from "@/lib/workforce";
import type {
  PlannedBrandAssignment,
  PlannedDayStatus,
  SchedulerInput,
} from "./types";

const ROSTER_TX_OPTIONS = { maxWait: 10000, timeout: 30000 } as const;

/**
 * Loads all employees, brand-process rules, overrides, leaves, and public holidays
 * needed to schedule or validate a given (year, month).
 */
export async function loadSchedulerInput(
  year: number,
  month: number
): Promise<SchedulerInput> {
  const dates = getMonthDates(year, month);
  const monthStart = new Date(`${dates[0]}T00:00:00.000Z`);
  const monthEnd = new Date(`${dates[dates.length - 1]}T00:00:00.000Z`);

  const [employees, brandProcesses, leaves, holidays] = await Promise.all([
    prisma.employee.findMany({
      include: { skills: { select: { processId: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.brandProcess.findMany({
      include: {
        brand: { select: { id: true, name: true, podId: true, isActive: true } },
        process: { select: { id: true, code: true, name: true } },
        overrides: {
          where: { date: { gte: monthStart, lte: monthEnd } },
        },
        assignments: true,
      },
    }),
    prisma.leaveRequest.findMany({
      where: {
        startDate: { lte: monthEnd },
        endDate: { gte: monthStart },
      },
    }),
    prisma.publicHoliday.findMany({
      where: { date: { gte: monthStart, lte: monthEnd } },
    }),
  ]);

  return {
    year,
    month,
    employees: employees.map((e) => ({
      id: e.id,
      name: e.name,
      podId: e.podId,
      isActive: e.isActive,
      weeklyOffMode: e.weeklyOffMode,
      weeklyOffCount: e.weeklyOffCount,
      preferredOffDays: e.preferredOffDays,
      dailyWorkloadLimit: e.dailyWorkloadLimit,
      skillProcessIds: e.skills.map((s) => s.processId),
    })),
    brandProcesses: brandProcesses
      .filter((bp) => bp.brand.isActive && bp.isActive)
      .map((bp) => ({
        id: bp.id,
        brandId: bp.brandId,
        brandName: bp.brand.name,
        brandPodId: bp.brand.podId,
        processId: bp.processId,
        processCode: bp.process.code,
        processName: bp.process.name,
        calendarType: bp.calendarType,
        minStaff: bp.minStaff,
        workloadWeight: bp.workloadWeight,
        isActive: bp.isActive,
        overrides: bp.overrides.map((ov) => ({
          date: formatDateISO(ov.date),
          isOpen: ov.isOpen,
          minStaffOverride: ov.minStaffOverride,
          reason: ov.reason,
        })),
        assignments: bp.assignments.map((a) => ({
          employeeId: a.employeeId,
          assignmentType: a.assignmentType,
          priority: a.priority,
        })),
      })),
    leaves: leaves.map((lv) => ({
      id: lv.id,
      employeeId: lv.employeeId,
      startDate: formatDateISO(lv.startDate),
      endDate: formatDateISO(lv.endDate),
      leaveType: lv.leaveType,
      status: lv.status,
      reason: lv.reason,
    })),
    holidays: holidays.map((h) => ({
      date: formatDateISO(h.date),
      name: h.name,
      isOptional: h.isOptional,
    })),
  };
}

/**
 * Generates a complete monthly draft roster, persists statuses, brand assignments,
 * conflicts, and deduplicated comp-offs transactionally.
 */
export async function generateAndPersistRoster(year: number, month: number) {
  const monthKey = toMonthKey(year, month);
  const existingRoster = await prisma.rosterMonth.findUnique({
    where: { monthKey },
    select: { status: true },
  });
  if (existingRoster?.status === "PUBLISHED") {
    throw new Error("ROSTER_PUBLISHED");
  }

  const input = await loadSchedulerInput(year, month);
  const plan = generateRosterPlan(input);

  const saved = await prisma.$transaction(async (tx) => {
    const rosterMonth = await tx.rosterMonth.upsert({
      where: { monthKey },
      update: {
        status: "DRAFT",
        generatedAt: new Date(),
      },
      create: {
        monthKey,
        year,
        month,
        status: "DRAFT",
        generatedAt: new Date(),
      },
    });

    await tx.rosterConflict.deleteMany({ where: { rosterMonthId: rosterMonth.id } });
    await tx.rosterBrandAssignment.deleteMany({
      where: { rosterMonthId: rosterMonth.id },
    });
    await tx.rosterDayStatus.deleteMany({
      where: { rosterMonthId: rosterMonth.id },
    });

    if (plan.dayStatuses.length > 0) {
      await tx.rosterDayStatus.createMany({
        data: plan.dayStatuses.map((ds) => ({
          rosterMonthId: rosterMonth.id,
          employeeId: ds.employeeId,
          date: new Date(`${ds.date}T00:00:00.000Z`),
          statusCode: ds.statusCode,
          isManualOverride: ds.isManualOverride,
          notes: ds.notes ?? null,
        })),
      });
    }

    if (plan.brandAssignments.length > 0) {
      await tx.rosterBrandAssignment.createMany({
        data: plan.brandAssignments.map((a) => ({
          rosterMonthId: rosterMonth.id,
          brandProcessId: a.brandProcessId,
          employeeId: a.employeeId,
          date: new Date(`${a.date}T00:00:00.000Z`),
          isReplacement: a.isReplacement,
          isManualOverride: a.isManualOverride,
        })),
      });
    }

    if (plan.conflicts.length > 0) {
      await tx.rosterConflict.createMany({
        data: plan.conflicts.map((c) => ({
          rosterMonthId: rosterMonth.id,
          date: new Date(`${c.date}T00:00:00.000Z`),
          conflictType: c.conflictType,
          severity: c.severity,
          brandProcessId: c.brandProcessId,
          employeeId: c.employeeId,
          title: c.title,
          explanation: c.explanation,
          isResolved: false,
        })),
      });
    }

    // Prevent duplicate comp-off earning via skipDuplicates on @@unique([employeeId, earnedDate])
    if (plan.earnedCompOffs.length > 0) {
      await tx.compOff.createMany({
        skipDuplicates: true,
        data: plan.earnedCompOffs.map((co) => ({
          employeeId: co.employeeId,
          earnedDate: new Date(`${co.earnedDate}T00:00:00.000Z`),
          expiresAt: new Date(`${co.expiresAt}T00:00:00.000Z`),
          reason: co.reason,
          status: "AVAILABLE",
        })),
      });
    }

    const classifiedHistory = classifyRosterConflicts(plan.conflicts);
    const bpToBrandId = new Map(input.brandProcesses.map((bp) => [bp.id, bp.brandId]));
    const noBackupBrandsCount = new Set(
      classifiedHistory.backupWarnings.map((c) =>
        c.brandProcessId ? bpToBrandId.get(c.brandProcessId) ?? c.brandProcessId : c.title
      )
    ).size;
    const toFixCount =
      classifiedHistory.coverageGaps.length +
      classifiedHistory.ruleIssues.length +
      noBackupBrandsCount;
    const notesCount = classifiedHistory.preferenceNotes.length;

    await tx.changeHistory.create({
      data: {
        rosterMonthId: rosterMonth.id,
        actorRole: "Manager",
        actorName: "Operations Manager",
        actionType: "GENERATE_ROSTER",
        entityType: "RosterMonth",
        summary: `Built ${monthKey} roster (${plan.brandAssignments.length} shifts, ${toFixCount} to fix${
          notesCount > 0 ? `, ${notesCount} ${notesCount === 1 ? "note" : "notes"}` : ""
        }).`,
        reason: "Monthly deterministic schedule generation",
        affectedDates: plan.dates,
      },
    });

    return rosterMonth;
  }, ROSTER_TX_OPTIONS);

  return { rosterMonth: saved, plan };
}

/**
 * Re-validates an existing persisted RosterMonth and updates RosterConflict rows.
 */
export async function validateAndPersistRoster(monthKey: string) {
  const rosterMonth = await prisma.rosterMonth.findUnique({
    where: { monthKey },
    include: {
      dayStatuses: true,
      brandAssignments: true,
    },
  });
  if (!rosterMonth) return null;

  const input = await loadSchedulerInput(rosterMonth.year, rosterMonth.month);
  const dates = getMonthDates(rosterMonth.year, rosterMonth.month);

  const dayStatuses: PlannedDayStatus[] = rosterMonth.dayStatuses.map((ds) => ({
    employeeId: ds.employeeId,
    date: formatDateISO(ds.date),
    statusCode: ds.statusCode,
    isManualOverride: ds.isManualOverride,
    notes: ds.notes,
  }));

  const brandAssignments: PlannedBrandAssignment[] =
    rosterMonth.brandAssignments.map((a) => ({
      brandProcessId: a.brandProcessId,
      employeeId: a.employeeId,
      date: formatDateISO(a.date),
      isReplacement: a.isReplacement,
      isManualOverride: a.isManualOverride,
    }));

  const conflicts = validateRosterPlan({
    dates,
    employees: input.employees,
    brandProcesses: input.brandProcesses,
    leaves: input.leaves,
    holidays: input.holidays,
    dayStatuses,
    brandAssignments,
  });

  await prisma.$transaction(async (tx) => {
    await tx.rosterConflict.deleteMany({
      where: { rosterMonthId: rosterMonth.id },
    });
    if (conflicts.length > 0) {
      await tx.rosterConflict.createMany({
        data: conflicts.map((c) => ({
          rosterMonthId: rosterMonth.id,
          date: new Date(`${c.date}T00:00:00.000Z`),
          conflictType: c.conflictType,
          severity: c.severity,
          brandProcessId: c.brandProcessId,
          employeeId: c.employeeId,
          title: c.title,
          explanation: c.explanation,
          isResolved: false,
        })),
      });
    }
  }, ROSTER_TX_OPTIONS);

  return { rosterMonth, conflicts };
}

/**
 * Repairs ONLY `affectedDates` in an existing RosterMonth while leaving all
 * unaffected dates untouched and preserving manual overrides.
 */
export async function repairAndPersistDays(
  monthKey: string,
  affectedDates: string[],
  reason: string
) {
  const rosterMonth = await prisma.rosterMonth.findUnique({
    where: { monthKey },
    include: {
      dayStatuses: true,
      brandAssignments: true,
    },
  });
  if (!rosterMonth) return null;
  if (rosterMonth.status === "PUBLISHED") {
    throw new Error("ROSTER_PUBLISHED");
  }

  const input = await loadSchedulerInput(rosterMonth.year, rosterMonth.month);
  const existingSnapshot = {
    dayStatuses: rosterMonth.dayStatuses.map((ds) => ({
      employeeId: ds.employeeId,
      date: formatDateISO(ds.date),
      statusCode: ds.statusCode,
      isManualOverride: ds.isManualOverride,
      notes: ds.notes,
    })),
    brandAssignments: rosterMonth.brandAssignments.map((a) => ({
      brandProcessId: a.brandProcessId,
      employeeId: a.employeeId,
      date: formatDateISO(a.date),
      isReplacement: a.isReplacement,
      isManualOverride: a.isManualOverride,
    })),
  };

  const repaired = repairAffectedDaysPlan(input, existingSnapshot, affectedDates);
  const affectedDateObjs = affectedDates.map(
    (d) => new Date(`${d}T00:00:00.000Z`)
  );
  const affectedSet = new Set(affectedDates);

  await prisma.$transaction(async (tx) => {
    // Only delete & replace rows on affectedDates
    await tx.rosterBrandAssignment.deleteMany({
      where: {
        rosterMonthId: rosterMonth.id,
        date: { in: affectedDateObjs },
      },
    });
    await tx.rosterDayStatus.deleteMany({
      where: {
        rosterMonthId: rosterMonth.id,
        date: { in: affectedDateObjs },
      },
    });

    const affectedDayStatuses = repaired.dayStatuses.filter((ds) =>
      affectedSet.has(ds.date)
    );
    const affectedAssignments = repaired.brandAssignments.filter((a) =>
      affectedSet.has(a.date)
    );

    if (affectedDayStatuses.length > 0) {
      await tx.rosterDayStatus.createMany({
        data: affectedDayStatuses.map((ds) => ({
          rosterMonthId: rosterMonth.id,
          employeeId: ds.employeeId,
          date: new Date(`${ds.date}T00:00:00.000Z`),
          statusCode: ds.statusCode,
          isManualOverride: ds.isManualOverride,
          notes: ds.notes ?? null,
        })),
      });
    }

    if (affectedAssignments.length > 0) {
      await tx.rosterBrandAssignment.createMany({
        data: affectedAssignments.map((a) => ({
          rosterMonthId: rosterMonth.id,
          brandProcessId: a.brandProcessId,
          employeeId: a.employeeId,
          date: new Date(`${a.date}T00:00:00.000Z`),
          isReplacement: a.isReplacement,
          isManualOverride: a.isManualOverride,
        })),
      });
    }

    await tx.rosterConflict.deleteMany({
      where: { rosterMonthId: rosterMonth.id },
    });
    if (repaired.conflicts.length > 0) {
      await tx.rosterConflict.createMany({
        data: repaired.conflicts.map((c) => ({
          rosterMonthId: rosterMonth.id,
          date: new Date(`${c.date}T00:00:00.000Z`),
          conflictType: c.conflictType,
          severity: c.severity,
          brandProcessId: c.brandProcessId,
          employeeId: c.employeeId,
          title: c.title,
          explanation: c.explanation,
          isResolved: false,
        })),
      });
    }

    if (repaired.earnedCompOffs.length > 0) {
      await tx.compOff.createMany({
        skipDuplicates: true,
        data: repaired.earnedCompOffs.map((co) => ({
          employeeId: co.employeeId,
          earnedDate: new Date(`${co.earnedDate}T00:00:00.000Z`),
          expiresAt: new Date(`${co.expiresAt}T00:00:00.000Z`),
          reason: co.reason,
          status: "AVAILABLE",
        })),
      });
    }

    await tx.changeHistory.create({
      data: {
        rosterMonthId: rosterMonth.id,
        actorRole: "Manager",
        actorName: "Operations Manager",
        actionType: "REPAIR_DAYS",
        entityType: "RosterMonth",
        summary: `Targeted repair for ${affectedDates.length} day(s) in ${monthKey}.`,
        reason,
        affectedDates,
      },
    });
  }, ROSTER_TX_OPTIONS);

  return { rosterMonth, repaired };
}

/**
 * Automatically repairs affected dates on any DRAFT rosters when leaves, availability,
 * holidays, or brand-process rules change. Published rosters are left untouched.
 */
export async function autoRepairDraftRostersForDates(
  datesByMonth: Map<string, string[]>,
  reason: string
): Promise<{ repairedMonths: string[]; skippedPublishedMonths: string[] }> {
  const repairedMonths: string[] = [];
  const skippedPublishedMonths: string[] = [];

  for (const [monthKey, dates] of datesByMonth.entries()) {
    const roster = await prisma.rosterMonth.findUnique({
      where: { monthKey },
      select: { status: true },
    });
    if (!roster) continue;
    if (roster.status === "PUBLISHED") {
      skippedPublishedMonths.push(monthKey);
      continue;
    }
    await repairAndPersistDays(monthKey, dates, reason);
    repairedMonths.push(monthKey);
  }

  return { repairedMonths, skippedPublishedMonths };
}

/**
 * Repairs all DRAFT rosters (e.g., when an employee's skills/workload limit or
 * a brand-process's recurring calendar/minStaff changes across the whole month).
 */
export async function autoRepairAllDraftRosters(
  reason: string
): Promise<{ repairedMonths: string[]; skippedPublishedMonths: string[] }> {
  const rosters = await prisma.rosterMonth.findMany({
    select: { monthKey: true, year: true, month: true, status: true },
  });
  const repairedMonths: string[] = [];
  const skippedPublishedMonths: string[] = [];

  for (const r of rosters) {
    if (r.status === "PUBLISHED") {
      skippedPublishedMonths.push(r.monthKey);
      continue;
    }
    const dates = getMonthDates(r.year, r.month);
    await repairAndPersistDays(r.monthKey, dates, reason);
    repairedMonths.push(r.monthKey);
  }

  return { repairedMonths, skippedPublishedMonths };
}
