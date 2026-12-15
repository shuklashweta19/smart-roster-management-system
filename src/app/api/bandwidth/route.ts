import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { computeEmployeeBandwidth } from "@/lib/workforce";
import { formatDateISO } from "@/lib/validators";
import { AssignmentType, NotificationType } from "@prisma/client";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const dateParam = searchParams.get("date") ?? new Date().toISOString().slice(0, 10);
    const dateObj = new Date(`${dateParam}T00:00:00.000Z`);

    const [employees, approvedLeaves] = await Promise.all([
      prisma.employee.findMany({
        orderBy: [{ isActive: "desc" }, { employeeCode: "asc" }, { name: "asc" }],
        include: {
          pod: { select: { id: true, name: true } },
          skills: { include: { process: true } },
          assignments: {
            include: {
              brandProcess: {
                include: {
                  brand: { select: { id: true, name: true, isActive: true } },
                  process: { select: { id: true, code: true, name: true } },
                },
              },
            },
          },
          taskAssignments: {
            where: { task: { status: { not: "COMPLETED" } } },
            include: {
              task: {
                select: { id: true, title: true, priority: true, status: true, deadline: true },
              },
            },
          },
        },
      }),
      prisma.leaveRequest.findMany({
        where: {
          status: "APPROVED",
          startDate: { lte: dateObj },
          endDate: { gte: dateObj },
        },
        select: { employeeId: true },
      }),
    ]);

    const onLeaveSet = new Set(approvedLeaves.map((l) => l.employeeId));

    const results = employees.map((emp) => {
      const primaryAssignments = emp.assignments.filter(
        (a) =>
          a.assignmentType === "PRIMARY" &&
          a.brandProcess.isActive &&
          a.brandProcess.brand.isActive
      );
      const activeWorkload = primaryAssignments.reduce(
        (sum, a) => sum + a.brandProcess.workloadWeight,
        0
      );

      const bw = computeEmployeeBandwidth({
        isActive: emp.isActive,
        onApprovedLeave: onLeaveSet.has(emp.id),
        activeWorkload,
        dailyWorkloadLimit: emp.dailyWorkloadLimit,
      });

      const assignedBrandsMap = new Map<string, { id: string; name: string }>();
      const assignedProcessesMap = new Map<string, { id: string; code: string; name: string }>();
      for (const a of emp.assignments) {
        assignedBrandsMap.set(a.brandProcess.brand.id, {
          id: a.brandProcess.brand.id,
          name: a.brandProcess.brand.name,
        });
        assignedProcessesMap.set(a.brandProcess.process.id, a.brandProcess.process);
      }

      return {
        id: emp.id,
        employeeCode: emp.employeeCode,
        name: emp.name,
        roleTitle: emp.roleTitle,
        isActive: emp.isActive,
        pod: emp.pod,
        skills: emp.skills.map((s) => ({
          processId: s.processId,
          code: s.process.code,
          name: s.process.name,
          proficiency: s.proficiency,
        })),
        assignedBrands: Array.from(assignedBrandsMap.values()),
        assignedProcesses: Array.from(assignedProcessesMap.values()),
        activeTasks: emp.taskAssignments.map((ta) => ta.task),
        onApprovedLeave: onLeaveSet.has(emp.id),
        ...bw,
      };
    });

    results.sort((a, b) => {
      if (a.isFreeToAssign !== b.isFreeToAssign) return a.isFreeToAssign ? -1 : 1;
      if (a.occupiedPercent !== b.occupiedPercent) {
        return a.occupiedPercent - b.occupiedPercent;
      }
      return a.name.localeCompare(b.name);
    });

    return NextResponse.json({
      date: formatDateISO(dateObj),
      employees: results,
      summary: {
        freeToAssign: results.filter((r) => r.isFreeToAssign).length,
        available: results.filter((r) => r.availabilityStatus === "AVAILABLE").length,
        partiallyAvailable: results.filter(
          (r) => r.availabilityStatus === "PARTIALLY_AVAILABLE"
        ).length,
        fullyOccupied: results.filter((r) => r.availabilityStatus === "FULLY_OCCUPIED")
          .length,
        onLeave: results.filter((r) => r.availabilityStatus === "ON_LEAVE").length,
        inactive: results.filter((r) => r.availabilityStatus === "INACTIVE").length,
      },
    });
  } catch (err) {
    return handleApiError(err, "Failed to compute employee bandwidth.");
  }
}

/**
 * Validated allocation of an employee with available capacity to a brand-process.
 * Checks active status, process skill qualification, approved leave, duplicates,
 * and daily workload capacity before committing.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const actorRole = String(body.actorRole ?? "Manager");
    const actorName = String(body.actorName ?? "Operations Manager");
    if (actorRole !== "Manager") {
      return jsonError("Only a Manager can allocate employees to brand processes.", 403);
    }

    const employeeId = String(body.employeeId ?? "");
    const brandProcessId = String(body.brandProcessId ?? "");
    const assignmentType = (body.assignmentType ?? "PRIMARY") as AssignmentType;
    const checkDateStr = String(body.date ?? new Date().toISOString().slice(0, 10));
    const checkDate = new Date(`${checkDateStr}T00:00:00.000Z`);

    if (!employeeId || !brandProcessId) {
      return jsonError("employeeId and brandProcessId are required.");
    }

    const [employee, bp, leaveClash, existingDup, sameTypeCount] = await Promise.all([
      prisma.employee.findUnique({
        where: { id: employeeId },
        include: {
          skills: true,
          assignments: {
            where: { assignmentType: "PRIMARY" },
            include: {
              brandProcess: {
                include: { brand: { select: { isActive: true } } },
              },
            },
          },
        },
      }),
      prisma.brandProcess.findUnique({
        where: { id: brandProcessId },
        include: { brand: true, process: true },
      }),
      prisma.leaveRequest.findFirst({
        where: {
          employeeId,
          status: "APPROVED",
          startDate: { lte: checkDate },
          endDate: { gte: checkDate },
        },
      }),
      prisma.brandProcessAssignment.findUnique({
        where: { brandProcessId_employeeId: { brandProcessId, employeeId } },
      }),
      prisma.brandProcessAssignment.count({
        where: { brandProcessId, assignmentType },
      }),
    ]);

    if (!employee) return jsonError("Employee not found.", 404);
    if (!bp) return jsonError("Brand-process not found.", 404);
    if (!employee.isActive) {
      return jsonError(`${employee.name} is inactive and cannot be assigned.`);
    }
    if (leaveClash) {
      return jsonError(
        `${employee.name} is on approved leave on ${checkDateStr} (${leaveClash.leaveType}).`
      );
    }
    if (existingDup) {
      return jsonError(
        `${employee.name} is already assigned to ${bp.brand.name} (${bp.process.code}).`,
        409
      );
    }

    const hasSkill = employee.skills.some((s) => s.processId === bp.processId);
    if (!hasSkill) {
      return jsonError(
        `${employee.name} lacks qualification for ${bp.process.name} (${bp.process.code}).`
      );
    }

    const currentLoad = employee.assignments
      .filter((a) => a.brandProcess.isActive && a.brandProcess.brand.isActive)
      .reduce((sum, a) => sum + a.brandProcess.workloadWeight, 0);

    if (
      assignmentType === "PRIMARY" &&
      currentLoad + bp.workloadWeight > employee.dailyWorkloadLimit
    ) {
      return jsonError(
        `Workload limit exceeded: ${employee.name} currently holds ${currentLoad}/${employee.dailyWorkloadLimit} workload points, and adding ${bp.brand.name} (${bp.process.code}, weight ${bp.workloadWeight}) would reach ${currentLoad + bp.workloadWeight}.`
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      const assignment = await tx.brandProcessAssignment.create({
        data: {
          brandProcessId,
          employeeId,
          assignmentType,
          priority: sameTypeCount + 1,
        },
        include: {
          employee: { select: { id: true, name: true, employeeCode: true } },
          brandProcess: { include: { brand: true, process: true } },
        },
      });

      await tx.notification.create({
        data: {
          recipientEmployeeId: employeeId,
          recipientRole: "EMPLOYEE",
          type: NotificationType.ROSTER_CHANGE,
          title: `New Brand Assignment: ${bp.brand.name}`,
          message: `You were assigned as ${assignmentType.toLowerCase()} for ${bp.brand.name} (${bp.process.code}).`,
          linkUrl: "/brands",
        },
      });

      await tx.changeHistory.create({
        data: {
          actorRole,
          actorName,
          actionType: "BRAND_ALLOCATION",
          entityType: "BrandProcessAssignment",
          summary: `Allocated ${employee.name} (${assignmentType}) to ${bp.brand.name} - ${bp.process.code}`,
          reason: `Bandwidth validated (${currentLoad} -> ${
            assignmentType === "PRIMARY" ? currentLoad + bp.workloadWeight : currentLoad
          }/${employee.dailyWorkloadLimit})`,
        },
      });

      return assignment;
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to allocate employee.");
  }
}
