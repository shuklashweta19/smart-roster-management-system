import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { validateAndPersistRoster } from "@/lib/scheduler/service";
import { invalidateServerCache } from "@/lib/serverCache";
import { DayStatusCode } from "@prisma/client";

/**
 * Manually edits an employee's day cell (`statusCode`, `notes`, and/or
 * `brandProcessIds` covered on that date), records a transactional ChangeHistory
 * snapshot, and immediately re-validates the month's roster.
 */
export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const actorRole = String(body.actorRole ?? "Manager");
    const actorName = String(body.actorName ?? "Operations Manager");
    const monthKey = String(body.monthKey ?? "");
    const employeeId = String(body.employeeId ?? "");
    const dateStr = String(body.date ?? "");
    const statusCode = body.statusCode as DayStatusCode | undefined;
    const notes =
      body.notes !== undefined ? (body.notes ? String(body.notes).trim() : null) : undefined;
    const brandProcessIds: string[] | undefined = Array.isArray(body.brandProcessIds)
      ? Array.from(new Set(body.brandProcessIds.map(String)))
      : undefined;
    const reason = String(body.reason ?? "Manual roster adjustment").trim();

    if (actorRole !== "Manager") {
      return jsonError(
        "Only a Manager can edit roster cells. Switch to Manager view.",
        403
      );
    }
    if (!/^\d{4}-\d{2}$/.test(monthKey) || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return jsonError("Valid monthKey (YYYY-MM) and date (YYYY-MM-DD) are required.");
    }
    if (!employeeId) {
      return jsonError("employeeId is required.");
    }

    const rosterMonth = await prisma.rosterMonth.findUnique({ where: { monthKey } });
    if (!rosterMonth) {
      return jsonError(`No roster exists for ${monthKey}. Generate it first.`, 404);
    }
    if (rosterMonth.status === "PUBLISHED") {
      return jsonError(
        "This roster is PUBLISHED and locked. Move it back to DRAFT before editing.",
        409
      );
    }

    const employee = await prisma.employee.findUnique({
      where: { id: employeeId },
      include: { skills: true },
    });
    if (!employee) {
      return jsonError("Employee not found.", 404);
    }
    if (!employee.isActive) {
      return jsonError(`${employee.name} is inactive and cannot be scheduled.`);
    }

    const dateObj = new Date(`${dateStr}T00:00:00.000Z`);

    // Hard validation: never silently accept unqualified brand-process assignments
    if (brandProcessIds && brandProcessIds.length > 0) {
      if (statusCode && statusCode !== "W") {
        return jsonError(
          `Cannot assign brand coverage while status is ${statusCode}. Set status to Working (W) or clear brand assignments.`
        );
      }

      const bps = await prisma.brandProcess.findMany({
        where: { id: { in: brandProcessIds } },
        include: {
          brand: { select: { name: true } },
          process: { select: { id: true, code: true, name: true } },
        },
      });
      const skillSet = new Set(employee.skills.map((s) => s.processId));
      for (const bp of bps) {
        if (!skillSet.has(bp.processId)) {
          return jsonError(
            `${employee.name} is not qualified for ${bp.brand.name} (${bp.process.code}). Add the ${bp.process.code} skill on the Team page first.`
          );
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      const prevDay = await tx.rosterDayStatus.findUnique({
        where: {
          rosterMonthId_employeeId_date: {
            rosterMonthId: rosterMonth.id,
            employeeId,
            date: dateObj,
          },
        },
      });
      const prevAssignments = await tx.rosterBrandAssignment.findMany({
        where: {
          rosterMonthId: rosterMonth.id,
          employeeId,
          date: dateObj,
        },
      });

      const nextStatus: DayStatusCode =
        statusCode ?? prevDay?.statusCode ?? "W";

      // If switching to off/leave/holiday and brandProcessIds wasn't explicitly cleared, clear work assignments
      const effectiveAssignments =
        nextStatus !== "W" ? [] : brandProcessIds;

      await tx.rosterDayStatus.upsert({
        where: {
          rosterMonthId_employeeId_date: {
            rosterMonthId: rosterMonth.id,
            employeeId,
            date: dateObj,
          },
        },
        update: {
          statusCode: nextStatus,
          isManualOverride: true,
          ...(notes !== undefined ? { notes } : {}),
        },
        create: {
          rosterMonthId: rosterMonth.id,
          employeeId,
          date: dateObj,
          statusCode: nextStatus,
          isManualOverride: true,
          notes: notes ?? null,
        },
      });

      if (effectiveAssignments !== undefined) {
        await tx.rosterBrandAssignment.deleteMany({
          where: {
            rosterMonthId: rosterMonth.id,
            employeeId,
            date: dateObj,
          },
        });

        if (effectiveAssignments.length > 0) {
          // Determine which ones are replacements vs primary owner
          const primaryLinks = await tx.brandProcessAssignment.findMany({
            where: {
              employeeId,
              brandProcessId: { in: effectiveAssignments },
              assignmentType: "PRIMARY",
            },
          });
          const primarySet = new Set(primaryLinks.map((p) => p.brandProcessId));

          await tx.rosterBrandAssignment.createMany({
            data: effectiveAssignments.map((bpId) => ({
              rosterMonthId: rosterMonth.id,
              brandProcessId: bpId,
              employeeId,
              date: dateObj,
              isReplacement: !primarySet.has(bpId),
              isManualOverride: true,
            })),
          });
        }
      }

      const afterAssignments =
        effectiveAssignments !== undefined
          ? effectiveAssignments
          : prevAssignments.map((a) => a.brandProcessId);

      await tx.changeHistory.create({
        data: {
          rosterMonthId: rosterMonth.id,
          actorRole,
          actorName,
          actionType: "MANUAL_EDIT",
          entityType: "RosterCell",
          summary: `Edited ${employee.name} on ${dateStr}: status ${nextStatus} (${afterAssignments.length} process assignment(s)).`,
          reason,
          affectedDates: [dateStr],
          beforeSnapshot: {
            employeeId,
            date: dateStr,
            dayStatus: prevDay
              ? {
                  statusCode: prevDay.statusCode,
                  isManualOverride: prevDay.isManualOverride,
                  notes: prevDay.notes,
                }
              : null,
            assignments: prevAssignments.map((a) => ({
              brandProcessId: a.brandProcessId,
              isReplacement: a.isReplacement,
              isManualOverride: a.isManualOverride,
            })),
          },
          afterSnapshot: {
            employeeId,
            date: dateStr,
            dayStatus: {
              statusCode: nextStatus,
              isManualOverride: true,
              notes: notes !== undefined ? notes : prevDay?.notes ?? null,
            },
            assignments: afterAssignments.map((bpId) => ({
              brandProcessId: bpId,
              isManualOverride: true,
            })),
          },
        },
      });
    });

    // Instant re-validation after manual edit
    const validation = await validateAndPersistRoster(monthKey);
    invalidateServerCache(["roster", "overview", "insights", "history"]);
    const cellConflicts = (validation?.conflicts ?? []).filter(
      (c) =>
        c.date === dateStr &&
        (c.employeeId === employeeId ||
          (brandProcessIds && c.brandProcessId && brandProcessIds.includes(c.brandProcessId)))
    );

    return NextResponse.json({
      saved: true,
      monthKey,
      date: dateStr,
      employeeId,
      totalConflicts: validation?.conflicts.length ?? 0,
      cellConflicts,
    });
  } catch (err) {
    return handleApiError(err, "Failed to update roster cell.");
  }
}
