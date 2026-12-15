import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { NotificationType, TaskPriority, TaskStatus } from "@prisma/client";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const actorRole = String(body.actorRole ?? "Manager");
    const actorEmployeeId = body.actorEmployeeId ? String(body.actorEmployeeId) : null;
    const actorName = String(
      body.actorName ?? (actorRole === "Manager" ? "Operations Manager" : "Employee")
    );

    const existing = await prisma.task.findUnique({
      where: { id },
      include: {
        assignments: true,
        brand: { select: { name: true } },
      },
    });
    if (!existing) return jsonError("Task not found.", 404);

    // Role & authorization checks
    if (actorRole === "Employee") {
      if (
        !actorEmployeeId ||
        !existing.assignments.some((a) => a.employeeId === actorEmployeeId)
      ) {
        return jsonError(
          "You can only update tasks assigned to you.",
          403
        );
      }

      // Employees cannot edit manager-controlled fields
      const attemptingManagerFields =
        body.title !== undefined ||
        body.description !== undefined ||
        body.priority !== undefined ||
        body.deadline !== undefined ||
        body.estimatedMinutes !== undefined ||
        body.assigneeIds !== undefined ||
        body.brandId !== undefined ||
        body.processId !== undefined;

      if (attemptingManagerFields) {
        return jsonError(
          "Employees cannot modify task assignments, priority, deadline, or estimates.",
          403
        );
      }
    }

    const nextStatus = (body.status ?? existing.status) as TaskStatus;
    const note = body.note ? String(body.note).trim() : null;
    const blockerNote = body.blockerNote ? String(body.blockerNote).trim() : null;
    const remainingMinutes =
      body.remainingMinutes !== undefined && body.remainingMinutes !== null
        ? Number(body.remainingMinutes)
        : nextStatus === TaskStatus.COMPLETED
          ? 0
          : existing.remainingMinutes;
    const addMinutesSpent =
      body.addMinutesSpent !== undefined ? Number(body.addMinutesSpent) : 0;

    if (
      !Number.isFinite(addMinutesSpent) ||
      addMinutesSpent < 0 ||
      addMinutesSpent > 1440
    ) {
      return jsonError("Logged time must be between 0 and 1,440 minutes per entry.");
    }
    if (
      remainingMinutes !== null &&
      (!Number.isInteger(remainingMinutes) || remainingMinutes < 0)
    ) {
      return jsonError("Remaining minutes must be a non-negative integer.");
    }

    const updated = await prisma.$transaction(async (tx) => {
      const nextActualMinutes = existing.actualMinutes + Math.round(addMinutesSpent);
      const now = new Date();

      const startedAt =
        existing.startedAt ??
        (nextStatus !== TaskStatus.NOT_STARTED || addMinutesSpent > 0 ? now : null);
      const completedAt =
        nextStatus === TaskStatus.COMPLETED ? existing.completedAt ?? now : null;

      const managerFields =
        actorRole === "Manager"
          ? {
              title:
                body.title !== undefined ? String(body.title).trim() : existing.title,
              description:
                body.description !== undefined
                  ? body.description
                    ? String(body.description).trim()
                    : null
                  : existing.description,
              priority: (body.priority ?? existing.priority) as TaskPriority,
              brandId:
                body.brandId !== undefined
                  ? body.brandId
                    ? String(body.brandId)
                    : null
                  : existing.brandId,
              processId:
                body.processId !== undefined
                  ? body.processId
                    ? String(body.processId)
                    : null
                  : existing.processId,
              estimatedMinutes:
                body.estimatedMinutes !== undefined
                  ? Number(body.estimatedMinutes)
                  : existing.estimatedMinutes,
              deadline:
                body.deadline !== undefined
                  ? body.deadline
                    ? new Date(`${String(body.deadline)}T00:00:00.000Z`)
                    : null
                  : existing.deadline,
            }
          : {};

      if (actorRole === "Manager" && Array.isArray(body.assigneeIds)) {
        const nextIds = Array.from(
          new Set((body.assigneeIds as string[]).map(String).filter(Boolean))
        );
        await tx.taskAssignment.deleteMany({ where: { taskId: id } });
        if (nextIds.length > 0) {
          await tx.taskAssignment.createMany({
            data: nextIds.map((employeeId) => ({ taskId: id, employeeId })),
          });
        }
      }

      if (addMinutesSpent > 0) {
        const entryEmpId = actorEmployeeId ?? existing.assignments[0]?.employeeId;
        if (entryEmpId) {
          await tx.taskTimeEntry.create({
            data: {
              taskId: id,
              employeeId: entryEmpId,
              minutesSpent: Math.round(addMinutesSpent),
              note: note ?? "Logged time update",
            },
          });
        }
      }

      if (
        nextStatus !== existing.status ||
        note ||
        blockerNote ||
        addMinutesSpent > 0
      ) {
        await tx.taskProgressUpdate.create({
          data: {
            taskId: id,
            authorEmployeeId: actorEmployeeId,
            authorRole: actorRole,
            authorName: actorName,
            previousStatus: existing.status,
            newStatus: nextStatus,
            note,
            blockerNote,
            remainingMinutes,
          },
        });
      }

      const task = await tx.task.update({
        where: { id },
        data: {
          ...managerFields,
          status: nextStatus,
          actualMinutes: nextActualMinutes,
          remainingMinutes,
          startedAt,
          completedAt,
          lastUpdatedByName: actorName,
          lastUpdatedAt: now,
        },
        include: {
          brand: { select: { id: true, name: true } },
          process: { select: { id: true, code: true, name: true } },
          assignments: {
            include: { employee: { select: { id: true, name: true } } },
          },
          progressUpdates: { orderBy: { createdAt: "desc" }, take: 5 },
          timeEntries: {
            orderBy: { loggedAt: "desc" },
            take: 5,
            include: { employee: { select: { name: true } } },
          },
        },
      });

      if (actorRole === "Employee" && (nextStatus !== existing.status || blockerNote)) {
        await tx.notification.create({
          data: {
            recipientEmployeeId: null,
            recipientRole: "MANAGER",
            type: NotificationType.TASK_UPDATED,
            title: `Task Updated: ${task.title}`,
            message: `${actorName} marked "${task.title}" as ${nextStatus.replace("_", " ")}${
              blockerNote ? ` (Blocker: ${blockerNote})` : ""
            }.`,
            linkUrl: "/tasks",
          },
        });
      }

      return task;
    });

    return NextResponse.json(updated);
  } catch (err) {
    return handleApiError(err, "Failed to update task.");
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(req.url);
    const actorRole = searchParams.get("actorRole") ?? "Manager";
    if (actorRole !== "Manager") {
      return jsonError("Only a Manager can delete tasks.", 403);
    }
    await prisma.task.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err, "Failed to delete task.");
  }
}
