import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { NotificationType, TaskPriority, TaskStatus } from "@prisma/client";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const employeeId = searchParams.get("employeeId");
    const brandId = searchParams.get("brandId");
    const status = searchParams.get("status") as TaskStatus | null;
    const priority = searchParams.get("priority") as TaskPriority | null;

    const tasks = await prisma.task.findMany({
      where: {
        ...(brandId ? { brandId } : {}),
        ...(status ? { status } : {}),
        ...(priority ? { priority } : {}),
        ...(employeeId
          ? { assignments: { some: { employeeId } } }
          : {}),
      },
      orderBy: [{ priority: "asc" }, { deadline: "asc" }, { createdAt: "desc" }],
      include: {
        brand: { select: { id: true, name: true } },
        process: { select: { id: true, code: true, name: true } },
        assignments: {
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
        },
        progressUpdates: {
          orderBy: { createdAt: "desc" },
          take: 5,
        },
        timeEntries: {
          orderBy: { loggedAt: "desc" },
          take: 5,
          include: { employee: { select: { name: true } } },
        },
      },
    });

    return NextResponse.json(tasks);
  } catch (err) {
    return handleApiError(err, "Failed to load tasks.");
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const actorRole = String(body.actorRole ?? "Manager");
    const actorName = String(body.actorName ?? "Operations Manager");
    if (actorRole !== "Manager") {
      return jsonError("Only a Manager can create and assign tasks.", 403);
    }

    const title = String(body.title ?? "").trim();
    const description = body.description ? String(body.description).trim() : null;
    const brandId = body.brandId ? String(body.brandId) : null;
    const processId = body.processId ? String(body.processId) : null;
    const priority = (body.priority ?? "MEDIUM") as TaskPriority;
    const startDate = body.startDate
      ? new Date(`${String(body.startDate)}T00:00:00.000Z`)
      : null;
    const deadline = body.deadline
      ? new Date(`${String(body.deadline)}T00:00:00.000Z`)
      : null;
    const estimatedMinutes = Number(body.estimatedMinutes ?? 60);
    const assigneeIds: string[] = Array.isArray(body.assigneeIds)
      ? Array.from(new Set(body.assigneeIds.map(String).filter(Boolean)))
      : body.assigneeId
        ? [String(body.assigneeId)]
        : [];

    if (!title) return jsonError("Task title is required.");
    if (!Number.isInteger(estimatedMinutes) || estimatedMinutes < 5 || estimatedMinutes > 10000) {
      return jsonError("Estimated duration must be between 5 and 10,000 minutes.");
    }
    if (startDate && deadline && startDate > deadline) {
      return jsonError("Task start date cannot be after deadline.");
    }

    // Validate active assignees
    if (assigneeIds.length > 0) {
      const emps = await prisma.employee.findMany({
        where: { id: { in: assigneeIds } },
      });
      if (emps.length !== assigneeIds.length) {
        return jsonError("One or more selected assignees were not found.", 404);
      }
      const inactive = emps.find((e) => !e.isActive);
      if (inactive) {
        return jsonError(`${inactive.name} is inactive and cannot be assigned tasks.`);
      }
    }

    const brandMeta = brandId
      ? await prisma.brand.findUnique({ where: { id: brandId }, select: { name: true } })
      : null;

    const created = await prisma.$transaction(async (tx) => {
      const task = await tx.task.create({
        data: {
          title,
          description,
          brandId,
          processId,
          priority,
          status: TaskStatus.NOT_STARTED,
          startDate,
          deadline,
          estimatedMinutes,
          actualMinutes: 0,
          remainingMinutes: estimatedMinutes,
          createdByRole: actorRole,
          createdByName: actorName,
          lastUpdatedByName: actorName,
          lastUpdatedAt: new Date(),
          assignments: {
            create: assigneeIds.map((employeeId) => ({ employeeId })),
          },
          progressUpdates: {
            create: {
              authorRole: actorRole,
              authorName: actorName,
              newStatus: TaskStatus.NOT_STARTED,
              note: "Task created and assigned.",
              remainingMinutes: estimatedMinutes,
            },
          },
        },
        include: {
          brand: { select: { id: true, name: true } },
          process: { select: { id: true, code: true, name: true } },
          assignments: {
            include: { employee: { select: { id: true, name: true } } },
          },
        },
      });

      if (assigneeIds.length > 0) {
        const isUrgent = priority === TaskPriority.URGENT;
        const deadlineStr = deadline ? deadline.toISOString().slice(0, 10) : "no fixed deadline";
        await tx.notification.createMany({
          data: assigneeIds.map((employeeId) => ({
            recipientEmployeeId: employeeId,
            recipientRole: "EMPLOYEE",
            type: isUrgent
              ? NotificationType.URGENT_TASK
              : NotificationType.TASK_ASSIGNED,
            title: isUrgent ? `Urgent Task: ${title}` : `New Task: ${title}`,
            message: `${actorName} assigned this${
              brandMeta ? ` for ${brandMeta.name}` : ""
            } (deadline ${deadlineStr}).`,
            linkUrl: "/tasks",
          })),
        });
      }

      await tx.changeHistory.create({
        data: {
          actorRole,
          actorName,
          actionType: "CREATE_TASK",
          entityType: "Task",
          summary: `Created ${priority} task "${title}"${
            brandMeta ? ` for ${brandMeta.name}` : ""
          }.`,
          reason: "Manager task assignment",
        },
      });

      return task;
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to create task.");
  }
}
