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
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      return jsonError("month must be in YYYY-MM format.");
    }

    const [yStr, mStr] = monthKey.split("-");
    const year = Number(yStr);
    const month = Number(mStr);

    const [input, roster] = await Promise.all([
      loadSchedulerInput(year, month),
      prisma.rosterMonth.findUnique({
        where: { monthKey },
        include: {
          dayStatuses: true,
          brandAssignments: true,
        },
      }),
    ]);

    const brandRisks = computeBrandRiskReport(
      input.brandProcesses,
      input.employees,
      input.leaves
    );

    const dates = getMonthDates(year, month);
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
