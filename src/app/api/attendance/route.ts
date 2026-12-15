import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { formatDateISO } from "@/lib/validators";
import { computeMonthlyAttendanceCounts } from "@/lib/workforce";
import { AttendanceStatus } from "@prisma/client";

function parseMonthBounds(monthKey: string) {
  const [yStr, mStr] = monthKey.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 0));
  return { start, end, monthKey };
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const dateParam = searchParams.get("date"); // YYYY-MM-DD
    const monthParam = searchParams.get("month"); // YYYY-MM
    const employeeIdParam = searchParams.get("employeeId");
    const podIdParam = searchParams.get("podId");
    const viewerRole = searchParams.get("viewerRole") ?? "Manager";
    const viewerEmployeeId = searchParams.get("viewerEmployeeId");

    if (viewerRole === "Employee") {
      if (!viewerEmployeeId) {
        return jsonError("viewerEmployeeId is required in Employee view.", 403);
      }
      if (employeeIdParam && employeeIdParam !== viewerEmployeeId) {
        return jsonError("You cannot access another employee's attendance records.", 403);
      }
    }

    const effectiveEmployeeId =
      viewerRole === "Employee" ? viewerEmployeeId : employeeIdParam;

    const targetDateStr = dateParam ?? new Date().toISOString().slice(0, 10);
    const effectiveMonth = monthParam ?? targetDateStr.slice(0, 7);
    const { start, end } = parseMonthBounds(effectiveMonth);

    const employees = await prisma.employee.findMany({
      where: {
        isActive: true,
        ...(effectiveEmployeeId ? { id: effectiveEmployeeId } : {}),
        ...(podIdParam ? { podId: podIdParam } : {}),
      },
      orderBy: [{ employeeCode: "asc" }, { name: "asc" }],
      select: {
        id: true,
        employeeCode: true,
        name: true,
        roleTitle: true,
        podId: true,
        pod: { select: { id: true, name: true } },
      },
    });

    const empIds = employees.map((e) => e.id);

    const [records, rosterMonth, approvedLeaves, holidays] = await Promise.all([
      prisma.attendanceRecord.findMany({
        where: {
          employeeId: { in: empIds },
          date: { gte: start, lte: end },
        },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        include: {
          employee: {
            select: {
              id: true,
              name: true,
              employeeCode: true,
              roleTitle: true,
              pod: { select: { id: true, name: true } },
            },
          },
        },
      }),
      prisma.rosterMonth.findUnique({
        where: { monthKey: effectiveMonth },
        include: {
          dayStatuses: {
            where: {
              employeeId: { in: empIds },
              ...(dateParam ? { date: new Date(`${dateParam}T00:00:00.000Z`) } : {}),
            },
          },
        },
      }),
      prisma.leaveRequest.findMany({
        where: {
          employeeId: { in: empIds },
          status: "APPROVED",
          startDate: { lte: end },
          endDate: { gte: start },
        },
      }),
      prisma.publicHoliday.findMany({
        where: {
          date: dateParam
            ? new Date(`${dateParam}T00:00:00.000Z`)
            : { gte: start, lte: end },
        },
      }),
    ]);

    const holidaySet = new Set(holidays.map((h) => formatDateISO(h.date)));
    const recordMap = new Map(
      records.map((r) => [`${r.employeeId}|${formatDateISO(r.date)}`, r])
    );
    const rosterMap = new Map(
      (rosterMonth?.dayStatuses ?? []).map((ds) => [
        `${ds.employeeId}|${formatDateISO(ds.date)}`,
        ds.statusCode,
      ])
    );

    const isOnLeaveOnDate = (empId: string, dIso: string) =>
      approvedLeaves.some((l) => {
        if (l.employeeId !== empId) return false;
        const s = formatDateISO(l.startDate);
        const e = formatDateISO(l.endDate);
        return dIso >= s && dIso <= e;
      });

    // Build day comparison for targetDateStr (when viewing a specific day or org overview)
    const dailyComparison = employees.map((emp) => {
      const rec = recordMap.get(`${emp.id}|${targetDateStr}`) ?? null;
      const rosterStatus = rosterMap.get(`${emp.id}|${targetDateStr}`) ?? null;
      const onApprovedLeave = isOnLeaveOnDate(emp.id, targetDateStr);
      const isHoliday = holidaySet.has(targetDateStr);

      return {
        employee: emp,
        date: targetDateStr,
        attendanceStatus: rec?.status ?? null, // Strictly null until an actual record exists
        checkInNote: rec?.checkInNote ?? null,
        markedByRole: rec?.markedByRole ?? null,
        markedByName: rec?.markedByName ?? null,
        markedAt: rec?.updatedAt ?? null,
        rosterStatus, // W, WO, L, H, CO, or null
        onApprovedLeave,
        isHoliday,
      };
    });

    const monthlyStats = computeMonthlyAttendanceCounts({
      monthKey: effectiveMonth,
      records,
      approvedLeaves,
    });

    const summary = {
      date: targetDateStr,
      month: effectiveMonth,
      totalEmployees: employees.length,
      present: monthlyStats.presentCount,
      presentExact: monthlyStats.presentExactCount,
      absent: monthlyStats.absentCount,
      halfDay: monthlyStats.halfDayCount,
      late: monthlyStats.lateCount,
      monthLeaveDays: monthlyStats.leaveCount,
      leaveDates: monthlyStats.leaveDates,
      unmarkedOnDay: dailyComparison.filter((d) => !d.attendanceStatus).length,
      scheduledWorkingOnDay: dailyComparison.filter(
        (d) => d.rosterStatus === "W" || d.rosterStatus === "CO"
      ).length,
      onApprovedLeaveOnDay: dailyComparison.filter((d) => d.onApprovedLeave).length,
      weeklyOffOnDay: dailyComparison.filter((d) => d.rosterStatus === "WO").length,
      holidayOnDay: dailyComparison.filter((d) => d.isHoliday || d.rosterStatus === "H")
        .length,
    };

    return NextResponse.json({
      summary,
      records,
      dailyComparison,
    });
  } catch (err) {
    return handleApiError(err, "Failed to load attendance data.");
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const actorRole = String(body.actorRole ?? "Manager");
    const actorEmployeeId = body.actorEmployeeId
      ? String(body.actorEmployeeId)
      : null;
    const actorName = String(body.actorName ?? (actorRole === "Manager" ? "Operations Manager" : "Employee"));

    const employeeId = String(body.employeeId ?? "");
    const dateStr = String(body.date ?? new Date().toISOString().slice(0, 10));
    const status = (body.status ?? "PRESENT") as AttendanceStatus;
    const checkInNote = body.checkInNote ? String(body.checkInNote).trim() : null;

    if (!employeeId) return jsonError("employeeId is required.");

    if (actorRole === "Employee") {
      if (!actorEmployeeId || actorEmployeeId !== employeeId) {
        return jsonError("You can only record your own attendance check-in.", 403);
      }
      if (status === "ABSENT") {
        return jsonError("Employees cannot mark themselves ABSENT.", 403);
      }
    } else if (actorRole !== "Manager") {
      return jsonError("Invalid role for updating attendance.", 403);
    }

    const dateObj = new Date(`${dateStr}T00:00:00.000Z`);
    if (Number.isNaN(dateObj.getTime())) {
      return jsonError("Valid date (YYYY-MM-DD) is required.");
    }

    const employee = await prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, name: true },
    });
    if (!employee) return jsonError("Employee not found.", 404);

    const saved = await prisma.$transaction(async (tx) => {
      const rec = await tx.attendanceRecord.upsert({
        where: { employeeId_date: { employeeId, date: dateObj } },
        update: {
          status,
          checkInNote,
          markedByRole: actorRole,
          markedByName: actorName,
        },
        create: {
          employeeId,
          date: dateObj,
          status,
          checkInNote,
          markedByRole: actorRole,
          markedByName: actorName,
        },
        include: {
          employee: {
            select: {
              id: true,
              name: true,
              employeeCode: true,
              pod: { select: { name: true } },
            },
          },
        },
      });

      await tx.changeHistory.create({
        data: {
          actorRole,
          actorName,
          actionType: "ATTENDANCE_MARKED",
          entityType: "AttendanceRecord",
          summary: `Marked ${employee.name} as ${status} on ${dateStr}`,
          reason: checkInNote ?? undefined,
          affectedDates: [dateStr],
        },
      });

      return rec;
    });

    return NextResponse.json(saved);
  } catch (err) {
    return handleApiError(err, "Failed to save attendance record.");
  }
}
