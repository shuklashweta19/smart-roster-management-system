import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { formatDateISO } from "@/lib/validators";
import { getMonthDates } from "@/lib/scheduler/calendar";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const monthKey = searchParams.get("month") ?? "2026-12";
    const includeGrid = searchParams.get("full") === "1";
    const scopeEmployeeId = searchParams.get("employeeId");

    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      return jsonError("Month parameter must be in YYYY-MM format.");
    }

    const roster = await prisma.rosterMonth.findUnique({
      where: { monthKey },
      include: {
        conflicts: {
          where: scopeEmployeeId
            ? {
                OR: [
                  { employeeId: scopeEmployeeId },
                  { brandProcess: { assignments: { some: { employeeId: scopeEmployeeId } } } },
                ],
              }
            : undefined,
          orderBy: [{ severity: "asc" }, { date: "asc" }],
          include: {
            brandProcess: {
              include: {
                brand: { select: { id: true, name: true, podId: true } },
                process: { select: { id: true, code: true, name: true } },
              },
            },
            employee: { select: { id: true, name: true } },
          },
        },
        _count: {
          select: {
            dayStatuses: true,
            brandAssignments: true,
            conflicts: true,
          },
        },
      },
    });

    if (!roster) {
      return NextResponse.json({ exists: false, monthKey });
    }

    if (!includeGrid) {
      return NextResponse.json({ exists: true, roster });
    }

    const dates = getMonthDates(roster.year, roster.month);
    const monthStart = new Date(`${dates[0]}T00:00:00.000Z`);
    const monthEnd = new Date(`${dates[dates.length - 1]}T00:00:00.000Z`);

    const [
      dayStatuses,
      brandAssignments,
      employees,
      pods,
      processes,
      brands,
      holidays,
      leaves,
    ] = await Promise.all([
      prisma.rosterDayStatus.findMany({
        where: scopeEmployeeId
          ? { rosterMonthId: roster.id, employeeId: scopeEmployeeId }
          : { rosterMonthId: roster.id },
        select: {
          employeeId: true,
          date: true,
          statusCode: true,
          isManualOverride: true,
          notes: true,
        },
      }),
      prisma.rosterBrandAssignment.findMany({
        where: scopeEmployeeId
          ? { rosterMonthId: roster.id, employeeId: scopeEmployeeId }
          : { rosterMonthId: roster.id },
        select: {
          brandProcessId: true,
          employeeId: true,
          date: true,
          isReplacement: true,
          isManualOverride: true,
        },
      }),
      prisma.employee.findMany({
        where: scopeEmployeeId
          ? { id: scopeEmployeeId, isActive: true }
          : { isActive: true },
        orderBy: [{ pod: { name: "asc" } }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          podId: true,
          dailyWorkloadLimit: true,
          pod: { select: { id: true, name: true } },
          skills: { select: { processId: true } },
        },
      }),
      prisma.pod.findMany({
        orderBy: { name: "asc" },
        select: { id: true, name: true, leadId: true },
      }),
      prisma.process.findMany({
        orderBy: { code: "asc" },
        select: { id: true, code: true, name: true },
      }),
      prisma.brand.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          podId: true,
          pod: { select: { id: true, name: true } },
          brandProcesses: {
            where: { isActive: true },
            select: {
              id: true,
              brandId: true,
              processId: true,
              calendarType: true,
              minStaff: true,
              workloadWeight: true,
              isActive: true,
              process: { select: { id: true, code: true, name: true } },
              overrides: {
                where: { date: { gte: monthStart, lte: monthEnd } },
                select: {
                  date: true,
                  isOpen: true,
                  minStaffOverride: true,
                  reason: true,
                },
              },
              assignments: {
                select: { employeeId: true, assignmentType: true, priority: true },
              },
            },
          },
        },
      }),
      prisma.publicHoliday.findMany({
        where: { date: { gte: monthStart, lte: monthEnd } },
        orderBy: { date: "asc" },
        select: { id: true, date: true, name: true, isOptional: true },
      }),
      prisma.leaveRequest.findMany({
        where: scopeEmployeeId
          ? {
              status: "APPROVED",
              employeeId: scopeEmployeeId,
              startDate: { lte: monthEnd },
              endDate: { gte: monthStart },
            }
          : {
              status: "APPROVED",
              startDate: { lte: monthEnd },
              endDate: { gte: monthStart },
            },
        select: {
          id: true,
          employeeId: true,
          startDate: true,
          endDate: true,
          leaveType: true,
        },
      }),
    ]);

    return NextResponse.json({
      exists: true,
      roster,
      dates,
      dayStatuses: dayStatuses.map((ds) => ({
        employeeId: ds.employeeId,
        date: formatDateISO(ds.date),
        statusCode: ds.statusCode,
        isManualOverride: ds.isManualOverride,
        notes: ds.notes,
      })),
      brandAssignments: brandAssignments.map((a) => ({
        brandProcessId: a.brandProcessId,
        employeeId: a.employeeId,
        date: formatDateISO(a.date),
        isReplacement: a.isReplacement,
        isManualOverride: a.isManualOverride,
      })),
      employees,
      pods,
      processes,
      brands: brands.map((b) => ({
        ...b,
        brandProcesses: b.brandProcesses.map((bp) => ({
          ...bp,
          overrides: bp.overrides.map((ov) => ({
            ...ov,
            date: formatDateISO(ov.date),
          })),
        })),
      })),
      holidays: holidays.map((h) => ({
        ...h,
        date: formatDateISO(h.date),
      })),
      leaves: leaves.map((lv) => ({
        ...lv,
        startDate: formatDateISO(lv.startDate),
        endDate: formatDateISO(lv.endDate),
      })),
    });
  } catch (err) {
    return handleApiError(err, "Failed to load roster.");
  }
}
