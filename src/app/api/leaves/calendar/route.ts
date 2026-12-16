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

    const [input, roster, employee] = await Promise.all([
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
      prisma.employee.findUnique({
        where: { id: employeeId },
        select: { dailyWorkloadLimit: true },
      }),
    ]);

    const holidayMap = new Map(input.holidays.map((h) => [h.date, h.name]));

    if (!roster) {
      return NextResponse.json({
        rosterExists: false,
        monthKey,
        employeeId,
        days: [],
        richDays: [],
      });
    }

    const mappedDayStatuses = roster.dayStatuses.map((s) => ({
      employeeId: s.employeeId,
      date: formatDateISO(s.date),
      statusCode: s.statusCode,
      isManualOverride: s.isManualOverride,
      notes: s.notes,
    }));

    const mappedAssignments = roster.brandAssignments.map((a) => ({
      brandProcessId: a.brandProcessId,
      employeeId: a.employeeId,
      date: formatDateISO(a.date),
      isReplacement: a.isReplacement,
      isManualOverride: a.isManualOverride,
    }));

    const days = computeLeaveFriendlyCalendar(
      input,
      {
        dayStatuses: mappedDayStatuses,
        brandAssignments: mappedAssignments,
      },
      employeeId
    );

    const statusByDate = new Map(
      mappedDayStatuses
        .filter((s) => s.employeeId === employeeId)
        .map((s) => [s.date, s])
    );

    const bpById = new Map(input.brandProcesses.map((bp) => [bp.id, bp]));
    const empAssignmentsByDate = new Map<
      string,
      Array<{ brandName: string; processCode: string; workloadWeight: number }>
    >();
    for (const a of mappedAssignments) {
      if (a.employeeId !== employeeId) continue;
      const bp = bpById.get(a.brandProcessId);
      if (!bp) continue;
      const list = empAssignmentsByDate.get(a.date) ?? [];
      list.push({
        brandName: bp.brandName,
        processCode: bp.processCode,
        workloadWeight: bp.workloadWeight,
      });
      empAssignmentsByDate.set(a.date, list);
    }

    const richDays = days.map((d) => {
      const ds = statusByDate.get(d.date);
      const dayBrands = empAssignmentsByDate.get(d.date) ?? [];
      const workloadPoints = dayBrands.reduce((s, b) => s + b.workloadWeight, 0);

      return {
        date: d.date,
        rosterStatus: ds?.statusCode ?? null,
        brands: dayBrands.map(({ brandName, processCode }) => ({
          brandName,
          processCode,
        })),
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
