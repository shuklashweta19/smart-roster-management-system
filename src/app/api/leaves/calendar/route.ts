import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { formatDateISO } from "@/lib/validators";
import { loadSchedulerInput } from "@/lib/scheduler/service";
import { computeLeaveFriendlyCalendar } from "@/lib/scheduler/insights";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const employeeId = searchParams.get("employeeId") ?? "";
    const monthKey = searchParams.get("month") ?? "2026-12";

    if (!employeeId || !/^\d{4}-\d{2}$/.test(monthKey)) {
      return jsonError("employeeId and month (YYYY-MM) are required.");
    }

    const [yStr, mStr] = monthKey.split("-");
    const year = Number(yStr);
    const month = Number(mStr);
    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 0));

    const [input, roster, employee, attendanceRecords, tasksDueInMonth] =
      await Promise.all([
        loadSchedulerInput(year, month),
        prisma.rosterMonth.findUnique({
          where: { monthKey },
          include: {
            dayStatuses: { where: { employeeId } },
            brandAssignments: {
              where: { employeeId },
              include: {
                brandProcess: {
                  include: {
                    brand: { select: { name: true } },
                    process: { select: { code: true } },
                  },
                },
              },
            },
          },
        }),
        prisma.employee.findUnique({
          where: { id: employeeId },
          select: { dailyWorkloadLimit: true },
        }),
        prisma.attendanceRecord.findMany({
          where: {
            employeeId,
            date: { gte: start, lte: end },
          },
        }),
        prisma.task.findMany({
          where: {
            assignments: { some: { employeeId } },
            deadline: { gte: start, lte: end },
          },
          select: {
            id: true,
            title: true,
            priority: true,
            status: true,
            deadline: true,
          },
        }),
      ]);

    const holidayMap = new Map(input.holidays.map((h) => [h.date, h.name]));
    const attendanceMap = new Map(
      attendanceRecords.map((a) => [formatDateISO(a.date), a.status])
    );

    if (!roster) {
      return NextResponse.json({
        rosterExists: false,
        monthKey,
        employeeId,
        days: [],
        richDays: [],
      });
    }

    // Load full roster slices needed by leave-friendly analyzer
    const fullRoster = await prisma.rosterMonth.findUnique({
      where: { monthKey },
      include: { dayStatuses: true, brandAssignments: true },
    });

    const days = computeLeaveFriendlyCalendar(
      input,
      {
        dayStatuses: (fullRoster?.dayStatuses ?? []).map((s) => ({
          employeeId: s.employeeId,
          date: formatDateISO(s.date),
          statusCode: s.statusCode,
          isManualOverride: s.isManualOverride,
          notes: s.notes,
        })),
        brandAssignments: (fullRoster?.brandAssignments ?? []).map((a) => ({
          brandProcessId: a.brandProcessId,
          employeeId: a.employeeId,
          date: formatDateISO(a.date),
          isReplacement: a.isReplacement,
          isManualOverride: a.isManualOverride,
        })),
      },
      employeeId
    );

    const statusByDate = new Map(
      roster.dayStatuses.map((s) => [formatDateISO(s.date), s])
    );

    const richDays = days.map((d) => {
      const ds = statusByDate.get(d.date);
      const dayBrands = roster.brandAssignments
        .filter((a) => formatDateISO(a.date) === d.date)
        .map((a) => ({
          brandName: a.brandProcess.brand.name,
          processCode: a.brandProcess.process.code,
          workloadWeight: a.brandProcess.workloadWeight,
        }));
      const workloadPoints = dayBrands.reduce((s, b) => s + b.workloadWeight, 0);
      const dayTasks = tasksDueInMonth
        .filter((t) => t.deadline && formatDateISO(t.deadline) === d.date)
        .map((t) => ({
          id: t.id,
          title: t.title,
          priority: t.priority,
          status: t.status,
        }));

      return {
        date: d.date,
        rosterStatus: ds?.statusCode ?? null,
        attendanceStatus: attendanceMap.get(d.date) ?? null,
        brands: dayBrands.map(({ brandName, processCode }) => ({
          brandName,
          processCode,
        })),
        tasksDue: dayTasks,
        workloadPoints,
        dailyWorkloadLimit: employee?.dailyWorkloadLimit ?? 5,
        holidayName: holidayMap.get(d.date) ?? null,
        leaveSafety: d.status,
        leaveReason: d.reason,
        notes: ds?.notes ?? null,
      };
    });

    return NextResponse.json({
      rosterExists: true,
      monthKey,
      employeeId,
      days,
      richDays,
    });
  } catch (err) {
    return handleApiError(err, "Failed to compute leave-friendly calendar.");
  }
}
