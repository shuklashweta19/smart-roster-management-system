import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { formatDateISO, validateDateRange } from "@/lib/validators";
import { loadSchedulerInput } from "@/lib/scheduler/service";
import { simulateLeaveImpact } from "@/lib/scheduler/insights";
import { LeaveType } from "@prisma/client";

/**
 * Strictly READ-ONLY What-If Leave Simulator.
 * Never modifies LeaveRequest, RosterDayStatus, RosterBrandAssignment, or RosterConflict.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const employeeId = String(body.employeeId ?? "");
    const startDateStr = String(body.startDate ?? "");
    const endDateStr = String(body.endDate ?? "");
    const leaveType = (body.leaveType ?? "PLANNED") as LeaveType;

    if (!employeeId) return jsonError("employeeId is required.");
    const dateCheck = validateDateRange(startDateStr, endDateStr);
    if (!dateCheck.valid) return jsonError(dateCheck.error!);

    const monthKey = startDateStr.slice(0, 7);
    const [yStr, mStr] = monthKey.split("-");
    const year = Number(yStr);
    const month = Number(mStr);

    const [input, roster] = await Promise.all([
      loadSchedulerInput(year, month),
      prisma.rosterMonth.findUnique({
        where: { monthKey },
        include: { dayStatuses: true, brandAssignments: true },
      }),
    ]);

    if (!roster) {
      return NextResponse.json({
        rosterExists: false,
        monthKey,
        impactLevel: "RISKY",
        summary: `No roster generated yet for ${monthKey}. Generate the roster first to simulate exact shift impact.`,
        affectedDates: [],
        newGapsCount: 0,
        newGaps: [],
        coveredChanges: [],
      });
    }

    const simulation = simulateLeaveImpact(
      input,
      {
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
      },
      {
        employeeId,
        startDate: startDateStr,
        endDate: endDateStr,
        leaveType,
      }
    );

    return NextResponse.json({
      rosterExists: true,
      monthKey,
      ...simulation,
    });
  } catch (err) {
    return handleApiError(err, "Failed to simulate leave impact.");
  }
}
