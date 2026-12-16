import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { formatDateISO } from "@/lib/validators";
import { getMonthDates } from "@/lib/scheduler/calendar";
import { loadSchedulerInput, validateAndPersistRoster } from "@/lib/scheduler/service";
import { rankReplacementCandidates } from "@/lib/scheduler/insights";
import { invalidateServerCache } from "@/lib/serverCache";
import { LeaveStatus, LeaveType } from "@prisma/client";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const mode = String(body.mode ?? "preview"); // "preview" | "confirm"
    const employeeId = String(body.employeeId ?? "");
    const dateStr = String(body.date ?? "");
    const reason = String(body.reason ?? "Reported sick day").trim();
    const coverChoices: Record<string, string> =
      typeof body.coverChoices === "object" && body.coverChoices !== null
        ? body.coverChoices
        : {};

    if (!employeeId || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return jsonError("employeeId and date (YYYY-MM-DD) are required.");
    }

    const monthKey = dateStr.slice(0, 7);
    const [yStr, mStr] = monthKey.split("-");
    const year = Number(yStr);
    const month = Number(mStr);

    const [employee, roster, input] = await Promise.all([
      prisma.employee.findUnique({ where: { id: employeeId } }),
      prisma.rosterMonth.findUnique({
        where: { monthKey },
        include: { dayStatuses: true, brandAssignments: true },
      }),
      loadSchedulerInput(year, month),
    ]);

    if (!employee) return jsonError("Employee not found.", 404);
    if (!roster) {
      return jsonError(
        `No roster exists yet for ${monthKey}. Generate it before reporting a sick day.`,
        404
      );
    }

    const dates = getMonthDates(year, month);
    const dayStatuses = roster.dayStatuses.map((s) => ({
      employeeId: s.employeeId,
      date: formatDateISO(s.date),
      statusCode: s.statusCode,
      isManualOverride: s.isManualOverride,
      notes: s.notes,
    }));
    const brandAssignments = roster.brandAssignments.map((a) => ({
      brandProcessId: a.brandProcessId,
      employeeId: a.employeeId,
      date: formatDateISO(a.date),
      isReplacement: a.isReplacement,
      isManualOverride: a.isManualOverride,
    }));

    const affectedAssigns = brandAssignments.filter(
      (a) => a.employeeId === employeeId && a.date === dateStr
    );

    const brandMetaList = await prisma.brand.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        contactName: true,
        contactChannel: true,
        handoverTasks: true,
        pendingItems: true,
        notes: true,
      },
    });
    const brandMetaById = new Map(brandMetaList.map((b) => [b.id, b]));

    const affectedItems = affectedAssigns.map((a) => {
      const bp = input.brandProcesses.find((b) => b.id === a.brandProcessId)!;
      const candidates = rankReplacementCandidates({
        brandProcess: bp,
        dateStr,
        dates,
        employees: input.employees,
        brandProcesses: input.brandProcesses,
        dayStatuses,
        brandAssignments: brandAssignments.filter(
          (x) => !(x.employeeId === employeeId && x.date === dateStr)
        ),
        leaves: input.leaves,
        holidays: input.holidays,
      });
      const brandMeta = brandMetaById.get(bp.brandId);
      return {
        brandProcessId: bp.id,
        brandId: bp.brandId,
        brandName: bp.brandName,
        processCode: bp.processCode,
        processName: bp.processName,
        handover: brandMeta ?? null,
        suggestions: candidates.slice(0, 5),
      };
    });

    if (mode === "preview") {
      return NextResponse.json({
        employeeName: employee.name,
        date: dateStr,
        monthKey,
        rosterStatus: roster.status,
        affectedItems,
      });
    }

    // Confirm mode
    const actorRole = String(body.actorRole ?? "Manager");
    const actorName = String(body.actorName ?? "Operations Manager");
    if (actorRole !== "Manager") {
      return jsonError("Only a Manager can confirm a sick-day cover update.", 403);
    }
    if (roster.status === "PUBLISHED") {
      return jsonError(
        "This roster is PUBLISHED. Move it back to Draft before confirming a sick day.",
        409
      );
    }

    const dateObj = new Date(`${dateStr}T00:00:00.000Z`);

    await prisma.$transaction(async (tx) => {
      const prevDayStatuses = await tx.rosterDayStatus.findMany({
        where: { rosterMonthId: roster.id, date: dateObj },
      });
      const prevAssignments = await tx.rosterBrandAssignment.findMany({
        where: { rosterMonthId: roster.id, date: dateObj },
      });

      // Avoid duplicate overlapping leave if an approved sick leave already exists
      const existingLeave = await tx.leaveRequest.findFirst({
        where: {
          employeeId,
          status: { in: [LeaveStatus.PENDING, LeaveStatus.APPROVED] },
          startDate: { lte: dateObj },
          endDate: { gte: dateObj },
        },
      });

      let createdLeaveId: string | null = null;
      let prevLeaveStatus: LeaveStatus | null = null;
      if (existingLeave) {
        prevLeaveStatus = existingLeave.status;
        if (existingLeave.status !== LeaveStatus.APPROVED) {
          await tx.leaveRequest.update({
            where: { id: existingLeave.id },
            data: { status: LeaveStatus.APPROVED, leaveType: LeaveType.SICK, reason },
          });
        }
      } else {
        const createdLv = await tx.leaveRequest.create({
          data: {
            employeeId,
            startDate: dateObj,
            endDate: dateObj,
            leaveType: LeaveType.SICK,
            status: LeaveStatus.APPROVED,
            reason,
          },
        });
        createdLeaveId = createdLv.id;
      }

      // Mark sick employee as L and remove their assignments on dateStr
      await tx.rosterDayStatus.upsert({
        where: {
          rosterMonthId_employeeId_date: {
            rosterMonthId: roster.id,
            employeeId,
            date: dateObj,
          },
        },
        update: { statusCode: "L", isManualOverride: true, notes: reason },
        create: {
          rosterMonthId: roster.id,
          employeeId,
          date: dateObj,
          statusCode: "L",
          isManualOverride: true,
          notes: reason,
        },
      });

      await tx.rosterBrandAssignment.deleteMany({
        where: { rosterMonthId: roster.id, employeeId, date: dateObj },
      });

      // Apply chosen replacements (skipping any without eligible cover)
      const appliedCoverNames: string[] = [];
      for (const item of affectedItems) {
        const chosenEmpId =
          coverChoices[item.brandProcessId] ?? item.suggestions[0]?.employeeId;
        if (!chosenEmpId) continue;

        const validChoice = item.suggestions.find(
          (s) => s.employeeId === chosenEmpId
        );
        if (!validChoice) continue;

        await tx.rosterDayStatus.upsert({
          where: {
            rosterMonthId_employeeId_date: {
              rosterMonthId: roster.id,
              employeeId: chosenEmpId,
              date: dateObj,
            },
          },
          update: { statusCode: "W", isManualOverride: true },
          create: {
            rosterMonthId: roster.id,
            employeeId: chosenEmpId,
            date: dateObj,
            statusCode: "W",
            isManualOverride: true,
          },
        });

        await tx.rosterBrandAssignment.createMany({
          skipDuplicates: true,
          data: [
            {
              rosterMonthId: roster.id,
              brandProcessId: item.brandProcessId,
              employeeId: chosenEmpId,
              date: dateObj,
              isReplacement: true,
              isManualOverride: true,
            },
          ],
        });
        appliedCoverNames.push(
          `${item.brandName} (${item.processCode}) → ${validChoice.employeeName}`
        );
      }

      await tx.changeHistory.create({
        data: {
          rosterMonthId: roster.id,
          actorRole,
          actorName,
          actionType: "SICK_DAY",
          entityType: "RosterDates",
          summary: `One-tap sick day for ${employee.name} on ${dateStr}. ${
            appliedCoverNames.length > 0
              ? `Covered: ${appliedCoverNames.join(", ")}.`
              : "No cover assignments applied."
          }`,
          reason,
          affectedDates: [dateStr],
          beforeSnapshot: {
            affectedDates: [dateStr],
            createdLeaveId,
            updatedLeaveId: existingLeave?.id ?? null,
            prevLeaveStatus,
            dayStatuses: prevDayStatuses.map((s) => ({
              employeeId: s.employeeId,
              date: formatDateISO(s.date),
              statusCode: s.statusCode,
              isManualOverride: s.isManualOverride,
              notes: s.notes,
            })),
            assignments: prevAssignments.map((a) => ({
              brandProcessId: a.brandProcessId,
              employeeId: a.employeeId,
              date: formatDateISO(a.date),
              isReplacement: a.isReplacement,
              isManualOverride: a.isManualOverride,
            })),
          },
        },
      });
    });

    const validation = await validateAndPersistRoster(monthKey);
    invalidateServerCache(["all"]);

    return NextResponse.json({
      confirmed: true,
      monthKey,
      date: dateStr,
      totalConflicts: validation?.conflicts.length ?? 0,
    });
  } catch (err) {
    return handleApiError(err, "Failed to process sick-day workflow.");
  }
}
