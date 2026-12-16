import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { invalidateServerCache } from "@/lib/serverCache";
import { AssignmentType } from "@prisma/client";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const brandProcessId = String(body.brandProcessId ?? "");
    const employeeId = String(body.employeeId ?? "");
    const assignmentType = (body.assignmentType ?? "PRIMARY") as AssignmentType;

    if (!brandProcessId || !employeeId) {
      return jsonError("Brand-process and employee are required.");
    }

    const [bp, employee, existingDuplicate, existingSameTypeCount] = await Promise.all([
      prisma.brandProcess.findUnique({
        where: { id: brandProcessId },
        include: { process: true, brand: true },
      }),
      prisma.employee.findUnique({
        where: { id: employeeId },
        include: { skills: true },
      }),
      prisma.brandProcessAssignment.findUnique({
        where: { brandProcessId_employeeId: { brandProcessId, employeeId } },
      }),
      prisma.brandProcessAssignment.count({
        where: { brandProcessId, assignmentType },
      }),
    ]);

    if (!bp) return jsonError("Brand-process configuration not found.", 404);
    if (!employee) return jsonError("Employee not found.", 404);
    if (!employee.isActive) {
      return jsonError(`${employee.name} is inactive and cannot be assigned.`);
    }
    if (existingDuplicate) {
      return jsonError(
        `${employee.name} is already assigned to ${bp.brand.name} (${bp.process.code}). Edit or remove the existing assignment instead.`,
        409
      );
    }

    const hasSkill = employee.skills.some((s) => s.processId === bp.processId);
    if (!hasSkill) {
      return jsonError(
        `${employee.name} is not qualified for ${bp.process.name} (${bp.process.code}). Add this skill on the Team page first.`
      );
    }

    const priority =
      body.priority !== undefined ? Number(body.priority) : existingSameTypeCount + 1;
    if (!Number.isInteger(priority) || priority < 1 || priority > 10) {
      return jsonError("Priority must be between 1 and 10.");
    }

    const created = await prisma.brandProcessAssignment.create({
      data: { brandProcessId, employeeId, assignmentType, priority },
      include: {
        employee: { select: { id: true, name: true, email: true, podId: true } },
      },
    });

    invalidateServerCache(["brands", "employees", "bandwidth"]);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to create assignment.");
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const id = String(body.id ?? "");
    const assignmentType = body.assignmentType as AssignmentType | undefined;
    const priority = body.priority !== undefined ? Number(body.priority) : undefined;

    if (!id) return jsonError("Assignment id is required.");
    if (priority !== undefined && (!Number.isInteger(priority) || priority < 1 || priority > 10)) {
      return jsonError("Priority must be between 1 and 10.");
    }

    const updated = await prisma.brandProcessAssignment.update({
      where: { id },
      data: { assignmentType, priority },
      include: {
        employee: { select: { id: true, name: true, email: true, podId: true } },
      },
    });
    invalidateServerCache(["brands", "employees", "bandwidth"]);
    return NextResponse.json(updated);
  } catch (err) {
    return handleApiError(err, "Failed to update assignment.");
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) return jsonError("Assignment id is required.");

    await prisma.brandProcessAssignment.delete({ where: { id } });
    invalidateServerCache(["brands", "employees", "bandwidth"]);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err, "Failed to remove assignment.");
  }
}
