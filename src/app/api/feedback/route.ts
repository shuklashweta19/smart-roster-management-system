import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { FeedbackCategory, NotificationType } from "@prisma/client";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const employeeId = searchParams.get("employeeId");
    const viewerRole = searchParams.get("viewerRole") ?? "Manager";
    const viewerEmployeeId = searchParams.get("viewerEmployeeId");

    // Privacy check: employees can only view their own feedback
    if (viewerRole === "Employee") {
      if (!viewerEmployeeId) {
        return jsonError("viewerEmployeeId is required in Employee view.", 403);
      }
      if (employeeId && employeeId !== viewerEmployeeId) {
        return jsonError("You cannot view another employee's private feedback.", 403);
      }
    }

    const effectiveEmployeeId =
      viewerRole === "Employee" ? viewerEmployeeId : employeeId;

    const feedbacks = await prisma.employeeFeedback.findMany({
      where: {
        ...(effectiveEmployeeId ? { employeeId: effectiveEmployeeId } : {}),
      },
      orderBy: [{ feedbackDate: "desc" }, { createdAt: "desc" }],
      include: {
        employee: {
          select: { id: true, name: true, employeeCode: true, roleTitle: true },
        },
        brand: { select: { id: true, name: true } },
        task: { select: { id: true, title: true } },
      },
    });

    return NextResponse.json(feedbacks);
  } catch (err) {
    return handleApiError(err, "Failed to load feedback.");
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const actorRole = String(body.actorRole ?? "Manager");
    const actorName = String(body.actorName ?? "Operations Manager");
    if (actorRole !== "Manager") {
      return jsonError("Only authorized Managers can create employee feedback.", 403);
    }

    const employeeId = String(body.employeeId ?? "");
    const title = String(body.title ?? "").trim();
    const description = String(body.description ?? "").trim();
    const category = (body.category ?? "WORK_QUALITY") as FeedbackCategory;
    const feedbackDateStr = String(
      body.feedbackDate ?? new Date().toISOString().slice(0, 10)
    );
    const rating =
      body.rating !== undefined && body.rating !== null && body.rating !== ""
        ? Number(body.rating)
        : null;
    const brandId = body.brandId ? String(body.brandId) : null;
    const taskId = body.taskId ? String(body.taskId) : null;

    if (!employeeId) return jsonError("Employee is required.");
    if (!title) return jsonError("Feedback title is required.");
    if (!description) return jsonError("Feedback description is required.");
    if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
      return jsonError("Rating must be between 1 and 5.");
    }

    const employee = await prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, name: true },
    });
    if (!employee) return jsonError("Employee not found.", 404);

    const feedbackDate = new Date(`${feedbackDateStr}T00:00:00.000Z`);
    if (Number.isNaN(feedbackDate.getTime())) {
      return jsonError("Valid feedback date (YYYY-MM-DD) is required.");
    }

    const created = await prisma.$transaction(async (tx) => {
      const fb = await tx.employeeFeedback.create({
        data: {
          employeeId,
          authorRole: actorRole,
          authorName: actorName,
          title,
          description,
          category,
          feedbackDate,
          rating,
          brandId,
          taskId,
          isPrivate: true,
        },
        include: {
          employee: {
            select: { id: true, name: true, employeeCode: true, roleTitle: true },
          },
          brand: { select: { id: true, name: true } },
          task: { select: { id: true, title: true } },
        },
      });

      await tx.notification.create({
        data: {
          recipientEmployeeId: employeeId,
          recipientRole: "EMPLOYEE",
          type: NotificationType.MANAGER_FEEDBACK,
          title: `New Feedback: ${title}`,
          message: `${actorName} shared ${category.replaceAll("_", " ").toLowerCase()} feedback with you.`,
          linkUrl: "/",
        },
      });

      await tx.changeHistory.create({
        data: {
          actorRole,
          actorName,
          actionType: "MANAGER_FEEDBACK",
          entityType: "EmployeeFeedback",
          summary: `Added feedback "${title}" for ${employee.name}`,
          reason: category,
        },
      });

      return fb;
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to save feedback.");
  }
}
