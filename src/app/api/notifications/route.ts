import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const role = searchParams.get("role") ?? "Manager";
    const employeeId = searchParams.get("employeeId");
    const unreadOnly = searchParams.get("unreadOnly") === "true";

    if (role === "Employee" && !employeeId) {
      return NextResponse.json({ notifications: [], unreadCount: 0 });
    }

    const where =
      role === "Manager"
        ? {
            recipientRole: "MANAGER",
            ...(unreadOnly ? { isRead: false } : {}),
          }
        : {
            recipientRole: "EMPLOYEE",
            OR: [{ recipientEmployeeId: employeeId }, { recipientEmployeeId: null }],
            ...(unreadOnly ? { isRead: false } : {}),
          };

    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.notification.count({
        where:
          role === "Manager"
            ? { recipientRole: "MANAGER", isRead: false }
            : {
                recipientRole: "EMPLOYEE",
                OR: [{ recipientEmployeeId: employeeId }, { recipientEmployeeId: null }],
                isRead: false,
              },
      }),
    ]);

    return NextResponse.json({ notifications, unreadCount });
  } catch (err) {
    return handleApiError(err, "Failed to load notifications.");
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const id = body.id ? String(body.id) : null;
    const markAllRead = Boolean(body.markAllRead);
    const role = String(body.role ?? "Manager");
    const employeeId = body.employeeId ? String(body.employeeId) : null;

    if (markAllRead) {
      if (role === "Employee" && !employeeId) {
        return jsonError("employeeId is required in Employee view.", 403);
      }
      await prisma.notification.updateMany({
        where:
          role === "Manager"
            ? { recipientRole: "MANAGER", isRead: false }
            : {
                recipientRole: "EMPLOYEE",
                recipientEmployeeId: employeeId,
                isRead: false,
              },
        data: { isRead: true },
      });
      return NextResponse.json({ ok: true });
    }

    if (!id) {
      return jsonError("Notification id or markAllRead is required.");
    }

    const existing = await prisma.notification.findUnique({ where: { id } });
    if (!existing) return jsonError("Notification not found.", 404);

    if (
      role === "Employee" &&
      (existing.recipientRole !== "EMPLOYEE" ||
        (existing.recipientEmployeeId && existing.recipientEmployeeId !== employeeId))
    ) {
      return jsonError("You cannot update another recipient's notification.", 403);
    }

    const updated = await prisma.notification.update({
      where: { id },
      data: { isRead: body.isRead !== undefined ? Boolean(body.isRead) : true },
    });

    return NextResponse.json(updated);
  } catch (err) {
    return handleApiError(err, "Failed to update notification.");
  }
}
