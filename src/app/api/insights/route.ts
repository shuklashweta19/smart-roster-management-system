import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { formatDateISO } from "@/lib/validators";
import { getMonthDates } from "@/lib/scheduler/calendar";
import { loadSchedulerInput } from "@/lib/scheduler/service";
import {
  computeBrandRiskReport,
  computeFairnessScores,
} from "@/lib/scheduler/insights";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const monthKey = searchParams.get("month") ?? "2026-12";
    const includeMode = searchParams.get("include") ?? "all";
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      return jsonError("month must be in YYYY-MM format.");
    }

    const [yStr, mStr] = monthKey.split("-");
    const year = Number(yStr);
    const month = Number(mStr);
    const dates = getMonthDates(year, month);

    if (includeMode === "fairnessOnly") {
      const monthStart = new Date(`${dates[0]}T00:00:00.000Z`);
      const monthEnd = new Date(`${dates[dates.length - 1]}T00:00:00.000Z`);
      const [employees, brandProcesses, holidays, roster] = await Promise.all([
        prisma.employee.findMany({
          where: { isActive: true },
          select: {
            id: true,
            name: true,
            podId: true,
            isActive: true,
            weeklyOffMode: true,
            weeklyOffCount: true,
            preferredOffDays: true,
            dailyWorkloadLimit: true,
          },
          orderBy: { name: "asc" },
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
            brand: { select: { name: true, podId: true } },
            process: { select: { code: true, name: true } },
          },
        }),
        prisma.publicHoliday.findMany({
          where: { date: { gte: monthStart, lte: monthEnd } },
          select: { date: true, name: true, isOptional: true },
        }),
        prisma.rosterMonth.findUnique({
          where: { monthKey },
          select: {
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
      ]);

      const fairnessScores = roster
        ? computeFairnessScores({
            dates,
            employees: employees.map((e) => ({
              ...e,
              skillProcessIds: [],
            })),
            dayStatuses: roster.dayStatuses.map((s) => ({
              employeeId: s.employeeId,
              date: formatDateISO(s.date),
              statusCode: s.statusCode,
              isManualOverride: false,
              notes: null,
            })),
            brandAssignments: roster.brandAssignments.map((a) => ({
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
            holidays: holidays.map((h) => ({
              date: formatDateISO(h.date),
              name: h.name,
              isOptional: h.isOptional,
            })),
          })
        : [];

      return NextResponse.json({
        monthKey,
        rosterExists: Boolean(roster),
        brandRisks: [],
        fairnessScores,
      });
    }

    const [input, roster] = await Promise.all([
      loadSchedulerInput(year, month),
      prisma.rosterMonth.findUnique({
        where: { monthKey },
        select: {
          dayStatuses: {
            select: {
              employeeId: true,
              date: true,
              statusCode: true,
              isManualOverride: true,
              notes: true,
            },
          },
          brandAssignments: {
            select: {
              brandProcessId: true,
              employeeId: true,
              date: true,
              isReplacement: true,
              isManualOverride: true,
            },
          },
        },
      }),
    ]);

    const brandRisks = computeBrandRiskReport(
      input.brandProcesses,
      input.employees,
      input.leaves
    );

    const fairnessScores = roster
      ? computeFairnessScores({
          dates,
          employees: input.employees,
          dayStatuses: roster.dayStatuses.map((s) => ({
            employeeId: s.employeeId,
            date: formatDateISO(s.date),
            statusCode: s.statusCode,
            isManualOverride: s.isManualOverride,
            notes: s.notes,
          })),
          brandAssignments: roster.brandAssignments.map((a) => ({
            brandProcessId: a.brandProcessId,
            employeeId: a.employeeId,
            date: formatDateISO(a.date),
            isReplacement: a.isReplacement,
            isManualOverride: a.isManualOverride,
          })),
          brandProcesses: input.brandProcesses,
          holidays: input.holidays,
        })
      : [];

    return NextResponse.json({
      monthKey,
      rosterExists: Boolean(roster),
      brandRisks,
      fairnessScores,
    });
  } catch (err) {
    return handleApiError(err, "Failed to compute roster insights.");
  }
}
