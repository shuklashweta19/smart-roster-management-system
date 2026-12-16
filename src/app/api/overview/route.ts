import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { formatDateISO } from "@/lib/validators";
import { getMonthDates } from "@/lib/scheduler/calendar";
import { computeFairnessScores } from "@/lib/scheduler/insights";
import {
  classifyRosterConflicts,
  computeEmployeeBandwidth,
  computeTeamFairnessAverage,
} from "@/lib/workforce";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const todayIso = new Date().toISOString().slice(0, 10);
    const requestedMonth = searchParams.get("month");
    const todayDate = new Date(`${todayIso}T00:00:00.000Z`);

    const [
      employeeCount,
      totalEmployeeCount,
      podCount,
      brandCount,
      pendingLeaves,
      holidays,
      brandProcesses,
      rosterSummary,
      employeesFull,
      approvedLeavesToday,
      recentHistory,
    ] = await Promise.all([
      prisma.employee.count({ where: { isActive: true } }),
      prisma.employee.count(),
      prisma.pod.count(),
      prisma.brand.count({ where: { isActive: true } }),
      prisma.leaveRequest.count({ where: { status: "PENDING" } }),
      prisma.publicHoliday.findMany({
        select: { date: true, name: true, isOptional: true },
      }),
      prisma.brandProcess.findMany({
        where: { isActive: true, brand: { isActive: true } },
        select: {
          id: true,
          brandId: true,
          processId: true,
          calendarType: true,
          minStaff: true,
          workloadWeight: true,
          isActive: true,
          brand: { select: { id: true, name: true, podId: true } },
          process: { select: { code: true, name: true } },
          assignments: { select: { assignmentType: true } },
        },
      }),
      requestedMonth
        ? prisma.rosterMonth.findUnique({
            where: { monthKey: requestedMonth },
            select: {
              year: true,
              month: true,
              status: true,
              conflicts: true,
              dayStatuses: {
                select: { employeeId: true, date: true, statusCode: true },
              },
              brandAssignments: {
                select: {
                  brandProcessId: true,
                  employeeId: true,
                  date: true,
                  isReplacement: true,
                },
              },
            },
          })
        : prisma.rosterMonth.findFirst({
            orderBy: { monthKey: "desc" },
            select: {
              year: true,
              month: true,
              status: true,
              conflicts: true,
              dayStatuses: {
                select: { employeeId: true, date: true, statusCode: true },
              },
              brandAssignments: {
                select: {
                  brandProcessId: true,
                  employeeId: true,
                  date: true,
                  isReplacement: true,
                },
              },
            },
          }),
      prisma.employee.findMany({
        orderBy: [{ employeeCode: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          podId: true,
          isActive: true,
          weeklyOffMode: true,
          weeklyOffCount: true,
          preferredOffDays: true,
          dailyWorkloadLimit: true,
          pod: { select: { id: true, name: true } },
          assignments: {
            where: { assignmentType: "PRIMARY" },
            select: {
              brandProcess: {
                select: {
                  isActive: true,
                  workloadWeight: true,
                  brand: { select: { isActive: true } },
                },
              },
            },
          },
        },
      }),
      prisma.leaveRequest.findMany({
        where: {
          status: "APPROVED",
          startDate: { lte: todayDate },
          endDate: { gte: todayDate },
        },
        select: { employeeId: true },
      }),
      prisma.changeHistory.findMany({
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
    ]);

    const bpBrandMap = new Map(brandProcesses.map((bp) => [bp.id, bp.brand.name]));
    const brandsMissingBackupMap = new Map<string, number>();
    for (const bp of brandProcesses) {
      const hasBackup = bp.assignments.some((a) => a.assignmentType === "BACKUP");
      if (!hasBackup) {
        brandsMissingBackupMap.set(
          bp.brand.name,
          (brandsMissingBackupMap.get(bp.brand.name) ?? 0) + 1
        );
      }
    }

    const classified = classifyRosterConflicts(rosterSummary?.conflicts ?? []);
    const datedCoverageGaps = [...classified.coverageGaps].sort((a, b) =>
      formatDateISO(a.date).localeCompare(formatDateISO(b.date))
    );
    const ruleWarnings = [...classified.ruleIssues].sort((a, b) =>
      formatDateISO(a.date).localeCompare(formatDateISO(b.date))
    );
    const backupWarningsCount = new Set(
      classified.backupWarnings.map((c) =>
        c.brandProcessId ? bpBrandMap.get(c.brandProcessId) ?? c.brandProcessId : c.id
      )
    ).size;
    const preferenceNotesCount = classified.preferenceNotes.length;

    const todayGapsCount = datedCoverageGaps.filter(
      (c) => formatDateISO(c.date) === todayIso
    ).length;
    const monthGapsCount = datedCoverageGaps.length;
    const ruleIssuesCount = ruleWarnings.length;
    const totalActiveProcesses = Math.max(1, brandProcesses.length);
    const assignedProcessesCount = brandProcesses.filter((bp) =>
      bp.assignments.some((a) => a.assignmentType === "PRIMARY")
    ).length;

    const rosterDaysInMonth = rosterSummary
      ? new Date(Date.UTC(rosterSummary.year, rosterSummary.month, 0)).getUTCDate()
      : 30;
    const totalMonthlySlots = Math.max(1, rosterDaysInMonth * totalActiveProcesses);
    const rawCoveragePct = Math.round(
      ((totalMonthlySlots - monthGapsCount) / totalMonthlySlots) * 100
    );
    const coveragePercent = rosterSummary
      ? Math.max(
          0,
          Math.min(monthGapsCount > 0 ? 99 : 100, rawCoveragePct)
        )
      : Math.round((assignedProcessesCount / totalActiveProcesses) * 100);

    const onLeaveTodaySet = new Set(approvedLeavesToday.map((l) => l.employeeId));
    const empBandwidthList = employeesFull.map((emp) => {
      const activeWorkload = emp.assignments
        .filter((a) => a.brandProcess.isActive && a.brandProcess.brand.isActive)
        .reduce((sum, a) => sum + a.brandProcess.workloadWeight, 0);
      const bw = computeEmployeeBandwidth({
        isActive: emp.isActive,
        onApprovedLeave: onLeaveTodaySet.has(emp.id),
        activeWorkload,
        dailyWorkloadLimit: emp.dailyWorkloadLimit,
      });
      return { emp, bw };
    });

    const availableBandwidthCount = empBandwidthList.filter(
      (x) =>
        x.bw.availabilityStatus === "AVAILABLE" ||
        x.bw.availabilityStatus === "PARTIALLY_AVAILABLE"
    ).length;
    const freeToAssignCount = empBandwidthList.filter((x) => x.bw.isFreeToAssign).length;

    const managerAnalytics = {
      totalEmployees: totalEmployeeCount,
      activeEmployees: employeeCount,
      employeesOnLeaveToday: onLeaveTodaySet.size,
      availableBandwidthCount,
      freeToAssignCount,
      coveragePercent,
      totalActiveProcesses,
      activeBrands: brandCount,
      statusColumns: {
        needsAttention: [
          ...datedCoverageGaps.slice(0, 4).map((c, idx) => ({
            id: `gap-${idx}`,
            kind: "gap" as const,
            title: c.title,
            subtitle: `${formatDateISO(c.date)} · ${c.explanation}`,
            href: "/conflicts",
            tag: "Gap",
          })),
          ...Array.from(brandsMissingBackupMap.entries())
            .sort((a, b) => a[0].localeCompare(b[0]))
            .slice(0, 4)
            .map(([brandName, missingCount]) => ({
              id: `nobackup-${brandName}`,
              kind: "risk" as const,
              title: `${brandName}: no backup person`,
              subtitle:
                missingCount === 1
                  ? "Add one more trained person to 1 process."
                  : `Add one more trained person to each of the ${missingCount} processes.`,
              href: "/conflicts",
              tag: "No backup person",
            })),
          ...ruleWarnings.slice(0, 3).map((c, idx) => ({
            id: `rule-${idx}`,
            kind: "rule" as const,
            title: c.title,
            subtitle: `${formatDateISO(c.date)} · ${c.explanation}`,
            href: "/conflicts",
            tag: "Rule issue",
          })),
        ],
      },
      recentActivity: recentHistory.map((h) => ({
        id: h.id,
        actorName: h.actorName,
        actorRole: h.actorRole,
        actionType: h.actionType,
        summary: h.summary,
        createdAt: h.createdAt,
      })),
    };

    const holidaysCount = holidays.length;

    let avgFairness: number | null = null;
    if (rosterSummary) {
      const dates = getMonthDates(rosterSummary.year, rosterSummary.month);
      const monthStartStr = dates[0];
      const monthEndStr = dates[dates.length - 1];
      const fairnessScores = computeFairnessScores({
        dates,
        employees: employeesFull.map((e) => ({
          id: e.id,
          name: e.name,
          podId: e.podId,
          isActive: e.isActive,
          weeklyOffMode: e.weeklyOffMode,
          weeklyOffCount: e.weeklyOffCount,
          preferredOffDays: e.preferredOffDays,
          dailyWorkloadLimit: e.dailyWorkloadLimit,
          skillProcessIds: [],
        })),
        dayStatuses: rosterSummary.dayStatuses.map((s) => ({
          employeeId: s.employeeId,
          date: formatDateISO(s.date),
          statusCode: s.statusCode,
          isManualOverride: false,
          notes: null,
        })),
        brandAssignments: rosterSummary.brandAssignments.map((a) => ({
          brandProcessId: a.brandProcessId,
          employeeId: a.employeeId,
          date: formatDateISO(a.date),
          isReplacement: a.isReplacement,
          isManualOverride: false,
        })),
        brandProcesses: brandProcesses.map((bp) => ({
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
          overrides: [],
          assignments: [],
        })),
        holidays: holidays
          .map((h) => ({
            date: formatDateISO(h.date),
            name: h.name,
            isOptional: h.isOptional,
          }))
          .filter((h) => h.date >= monthStartStr && h.date <= monthEndStr),
      });
      avgFairness = computeTeamFairnessAverage(fairnessScores);
    }

    return NextResponse.json({
      connected: true,
      employeeCount,
      podCount,
      brandCount,
      pendingLeaves,
      holidaysCount,
      avgFairness,
      atRiskBrandCount: brandsMissingBackupMap.size,
      atRiskBrands: Array.from(brandsMissingBackupMap.keys()).sort(),
      rosterStatus: rosterSummary?.status ?? null,
      todayGapsCount,
      monthGapsCount,
      ruleIssuesCount,
      backupWarningsCount,
      preferenceNotesCount,
      managerAnalytics,
    });
  } catch (err) {
    return NextResponse.json(
      {
        connected: false,
        error:
          err instanceof Error
            ? err.message
            : "Database not connected or migrations not applied yet.",
      },
      { status: 200 }
    );
  }
}
