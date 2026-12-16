import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { validateAndPersistRoster } from "@/lib/scheduler/service";
import { classifyRosterConflicts } from "@/lib/workforce";
import { invalidateServerCache } from "@/lib/serverCache";
import { DayStatusCode, LeaveStatus, RosterStatus } from "@prisma/client";

interface SnapshotCell {
  employeeId: string;
  date: string;
  statusCode: DayStatusCode;
  isManualOverride: boolean;
  notes?: string | null;
}

interface SnapshotAssignment {
  brandProcessId: string;
  employeeId: string;
  date: string;
  isReplacement: boolean;
  isManualOverride: boolean;
}

interface ChangeSnapshot {
  status?: RosterStatus;
  employeeId?: string;
  date?: string;
  dayStatus?: {
    statusCode: DayStatusCode;
    isManualOverride: boolean;
    notes: string | null;
  } | null;
  affectedDates?: string[];
  dayStatuses?: SnapshotCell[];
  assignments?: Array<
    | SnapshotAssignment
    | {
        brandProcessId: string;
        isReplacement?: boolean;
        isManualOverride?: boolean;
      }
  >;
  createdLeaveId?: string | null;
  updatedLeaveId?: string | null;
  prevLeaveStatus?: LeaveStatus | null;
}

/**
 * Transactional Undo for ChangeHistory entries.
 * Restores the exact `beforeSnapshot`, marks `isUndone = true`, logs an UNDO
 * record, and re-validates the affected roster month immediately.
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const actorRole = String(body.actorRole ?? "Manager");
    const actorName = String(body.actorName ?? "Operations Manager");

    if (actorRole !== "Manager") {
      return jsonError("Only a Manager can undo roster changes.", 403);
    }

    const entry = await prisma.changeHistory.findUnique({
      where: { id },
      include: { rosterMonth: true },
    });

    if (!entry) return jsonError("History entry not found.", 404);
    if (entry.isUndone) return jsonError("This change has already been undone.", 409);
    if (!entry.beforeSnapshot || !entry.rosterMonth) {
      return jsonError(
        "This entry does not have a reversible snapshot.",
        400
      );
    }

    const snapshot = entry.beforeSnapshot as unknown as ChangeSnapshot;
    const roster = entry.rosterMonth;

    // Prevent undoing cell/date changes on a PUBLISHED roster unless the action itself was PUBLISH_ROSTER
    if (
      roster.status === "PUBLISHED" &&
      entry.actionType !== "PUBLISH_ROSTER"
    ) {
      return jsonError(
        "This roster is PUBLISHED. Reopen it as Draft (or undo the Publish action) first.",
        409
      );
    }

    await prisma.$transaction(async (tx) => {
      // Case 1: Publish / Reopen status change
      if (
        (entry.actionType === "PUBLISH_ROSTER" ||
          entry.actionType === "REOPEN_DRAFT") &&
        snapshot.status
      ) {
        await tx.rosterMonth.update({
          where: { id: roster.id },
          data: {
            status: snapshot.status,
            publishedAt: snapshot.status === "PUBLISHED" ? new Date() : null,
          },
        });
      }

      // Case 2: Single cell manual edit
      if (entry.actionType === "MANUAL_EDIT" && snapshot.employeeId && snapshot.date) {
        const dateObj = new Date(`${snapshot.date}T00:00:00.000Z`);
        await tx.rosterBrandAssignment.deleteMany({
          where: {
            rosterMonthId: roster.id,
            employeeId: snapshot.employeeId,
            date: dateObj,
          },
        });

        if (snapshot.dayStatus) {
          await tx.rosterDayStatus.upsert({
            where: {
              rosterMonthId_employeeId_date: {
                rosterMonthId: roster.id,
                employeeId: snapshot.employeeId,
                date: dateObj,
              },
            },
            update: {
              statusCode: snapshot.dayStatus.statusCode,
              isManualOverride: snapshot.dayStatus.isManualOverride,
              notes: snapshot.dayStatus.notes,
            },
            create: {
              rosterMonthId: roster.id,
              employeeId: snapshot.employeeId,
              date: dateObj,
              statusCode: snapshot.dayStatus.statusCode,
              isManualOverride: snapshot.dayStatus.isManualOverride,
              notes: snapshot.dayStatus.notes,
            },
          });
        } else {
          await tx.rosterDayStatus.deleteMany({
            where: {
              rosterMonthId: roster.id,
              employeeId: snapshot.employeeId,
              date: dateObj,
            },
          });
        }

        if (Array.isArray(snapshot.assignments) && snapshot.assignments.length > 0) {
          await tx.rosterBrandAssignment.createMany({
            data: snapshot.assignments.map((a) => ({
              rosterMonthId: roster.id,
              brandProcessId: a.brandProcessId,
              employeeId: snapshot.employeeId!,
              date: dateObj,
              isReplacement: Boolean(a.isReplacement),
              isManualOverride: Boolean(a.isManualOverride),
            })),
          });
        }
      }

      // Case 3: Date-range snapshot (APPLY_REPLACEMENT / SICK_DAY)
      if (
        (entry.actionType === "APPLY_REPLACEMENT" ||
          entry.actionType === "SICK_DAY") &&
        Array.isArray(snapshot.affectedDates)
      ) {
        const dateObjs = snapshot.affectedDates.map(
          (d) => new Date(`${d}T00:00:00.000Z`)
        );

        await tx.rosterBrandAssignment.deleteMany({
          where: { rosterMonthId: roster.id, date: { in: dateObjs } },
        });
        await tx.rosterDayStatus.deleteMany({
          where: { rosterMonthId: roster.id, date: { in: dateObjs } },
        });

        if (Array.isArray(snapshot.dayStatuses) && snapshot.dayStatuses.length > 0) {
          await tx.rosterDayStatus.createMany({
            data: snapshot.dayStatuses.map((s) => ({
              rosterMonthId: roster.id,
              employeeId: s.employeeId,
              date: new Date(`${s.date}T00:00:00.000Z`),
              statusCode: s.statusCode,
              isManualOverride: s.isManualOverride,
              notes: s.notes ?? null,
            })),
          });
        }

        if (Array.isArray(snapshot.assignments) && snapshot.assignments.length > 0) {
          const fullAssigns = snapshot.assignments as SnapshotAssignment[];
          await tx.rosterBrandAssignment.createMany({
            data: fullAssigns.map((a) => ({
              rosterMonthId: roster.id,
              brandProcessId: a.brandProcessId,
              employeeId: a.employeeId,
              date: new Date(`${a.date}T00:00:00.000Z`),
              isReplacement: a.isReplacement,
              isManualOverride: a.isManualOverride,
            })),
          });
        }

        // Revert leave created/approved by SICK_DAY
        if (snapshot.createdLeaveId) {
          await tx.leaveRequest.deleteMany({
            where: { id: snapshot.createdLeaveId },
          });
        } else if (snapshot.updatedLeaveId && snapshot.prevLeaveStatus) {
          await tx.leaveRequest.updateMany({
            where: { id: snapshot.updatedLeaveId },
            data: { status: snapshot.prevLeaveStatus },
          });
        }
      }

      await tx.changeHistory.update({
        where: { id: entry.id },
        data: { isUndone: true, undoneAt: new Date() },
      });

      await tx.changeHistory.create({
        data: {
          rosterMonthId: roster.id,
          actorRole,
          actorName,
          actionType: "UNDO",
          entityType: entry.entityType,
          summary: `Undid "${entry.summary}"`,
          reason: `Reverted action ${entry.actionType}`,
          affectedDates: entry.affectedDates,
        },
      });
    });

    const validation = await validateAndPersistRoster(roster.monthKey);
    invalidateServerCache(["all"]);
    const allConflicts = validation?.conflicts ?? [];
    const classified = classifyRosterConflicts(allConflicts);
    const bpIds = Array.from(
      new Set(
        classified.backupWarnings
          .map((c) => c.brandProcessId)
          .filter((id): id is string => Boolean(id))
      )
    );
    const bpRows =
      bpIds.length > 0
        ? await prisma.brandProcess.findMany({
            where: { id: { in: bpIds } },
            select: { id: true, brandId: true },
          })
        : [];
    const bpToBrand = new Map(bpRows.map((bp) => [bp.id, bp.brandId]));
    const noBackupBrandCount = new Set(
      classified.backupWarnings.map((c) =>
        c.brandProcessId ? bpToBrand.get(c.brandProcessId) ?? c.brandProcessId : c.title
      )
    ).size;
    const toFixCount =
      classified.coverageGaps.length +
      classified.ruleIssues.length +
      noBackupBrandCount;

    return NextResponse.json({
      undone: true,
      monthKey: roster.monthKey,
      totalConflicts: allConflicts.length,
      toFixCount,
      notesCount: classified.preferenceNotes.length,
    });
  } catch (err) {
    return handleApiError(err, "Failed to undo change.");
  }
}
