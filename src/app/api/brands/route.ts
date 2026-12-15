import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { computeBrandWorkStatus, filterBrandsForViewer } from "@/lib/workforce";
import { AssignmentType, BrandWorkStatus, CalendarType, TaskPriority } from "@prisma/client";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const viewerRole = searchParams.get("viewerRole") ?? "Manager";
    const viewerEmployeeId =
      searchParams.get("viewerEmployeeId") ?? searchParams.get("employeeId");

    if (viewerRole === "Employee" && !viewerEmployeeId) {
      return jsonError("viewerEmployeeId is required in Employee view.", 403);
    }

    const [brands, rosterCoverRows] = await Promise.all([
      prisma.brand.findMany({
        orderBy: [{ pod: { name: "asc" } }, { name: "asc" }],
        include: {
          pod: { select: { id: true, name: true } },
          tasks: {
            orderBy: [{ priority: "asc" }, { deadline: "asc" }],
            select: {
              id: true,
              title: true,
              priority: true,
              status: true,
              deadline: true,
              estimatedMinutes: true,
              actualMinutes: true,
              assignments: {
                select: {
                  employeeId: true,
                  employee: { select: { id: true, name: true, employeeCode: true } },
                },
              },
            },
          },
          brandProcesses: {
            orderBy: { process: { code: "asc" } },
            include: {
              process: true,
              overrides: { orderBy: { date: "asc" } },
              assignments: {
                orderBy: [{ assignmentType: "asc" }, { priority: "asc" }],
                include: {
                  employee: {
                    select: {
                      id: true,
                      employeeCode: true,
                      name: true,
                      email: true,
                      podId: true,
                      isActive: true,
                      dailyWorkloadLimit: true,
                      skills: { select: { processId: true, proficiency: true } },
                    },
                  },
                },
              },
            },
          },
        },
      }),
      viewerRole === "Employee" && viewerEmployeeId
        ? prisma.rosterBrandAssignment.findMany({
            where: { employeeId: viewerEmployeeId },
            select: {
              employeeId: true,
              brandProcess: { select: { brandId: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const rosterBrandEmployees = new Map<string, string[]>();
    for (const row of rosterCoverRows) {
      const bId = row.brandProcess.brandId;
      const list = rosterBrandEmployees.get(bId) ?? [];
      if (!list.includes(row.employeeId)) list.push(row.employeeId);
      rosterBrandEmployees.set(bId, list);
    }

    const withRoster = brands.map((b) => ({
      ...b,
      rosterEmployeeIds: rosterBrandEmployees.get(b.id) ?? [],
    }));

    const scopedBrands = filterBrandsForViewer({
      brands: withRoster,
      viewerRole,
      viewerEmployeeId,
    });

    const enriched = scopedBrands.map(({ rosterEmployeeIds: _ignored, ...brand }) => {
      void _ignored;
      const computedStatus = computeBrandWorkStatus({
        isActive: brand.isActive,
        manualStatus: brand.manualStatus,
        tasks: brand.tasks,
      });

      const ongoingTasksCount = brand.tasks.filter(
        (t) =>
          t.status === "IN_PROGRESS" ||
          t.status === "BLOCKED" ||
          t.status === "UNDER_REVIEW"
      ).length;
      const pendingTasksCount = brand.tasks.filter(
        (t) => t.status === "NOT_STARTED"
      ).length;
      const completedTasksCount = brand.tasks.filter(
        (t) => t.status === "COMPLETED"
      ).length;
      const urgentTasksCount = brand.tasks.filter(
        (t) => t.priority === "URGENT" && t.status !== "COMPLETED"
      ).length;

      const totalWorkloadWeight = brand.brandProcesses
        .filter((bp) => bp.isActive)
        .reduce((sum, bp) => sum + bp.workloadWeight, 0);

      return {
        ...brand,
        computedStatus,
        ongoingTasksCount,
        pendingTasksCount,
        completedTasksCount,
        urgentTasksCount,
        totalWorkloadWeight,
      };
    });

    return NextResponse.json(enriched);
  } catch (err) {
    return handleApiError(err, "Failed to load brands.");
  }
}

interface ProcessAllocationInput {
  processId: string;
  calendarType?: CalendarType;
  minStaff?: number;
  primaryEmployeeIds?: string[];
  backupEmployeeIds?: string[];
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = String(body.name ?? "").trim();
    const websiteUrl = body.websiteUrl ? String(body.websiteUrl).trim() : null;
    const description = body.description ? String(body.description).trim() : null;
    const podId = body.podId ? String(body.podId) : null;
    const manualStatus = body.manualStatus
      ? (String(body.manualStatus) as BrandWorkStatus)
      : null;
    const priority = (body.priority ?? "MEDIUM") as TaskPriority;
    const contactName = body.contactName ? String(body.contactName).trim() : null;
    const contactChannel = body.contactChannel ? String(body.contactChannel).trim() : null;
    const handoverTasks = body.handoverTasks ? String(body.handoverTasks).trim() : null;
    const pendingItems = body.pendingItems ? String(body.pendingItems).trim() : null;
    const notes = body.notes ? String(body.notes).trim() : null;
    const defaultCalendar = (body.defaultCalendar ?? "DAYS_365") as CalendarType;

    if (!name) {
      return jsonError("Brand name is required.");
    }

    const processes = await prisma.process.findMany();
    const processAllocations: ProcessAllocationInput[] | null = Array.isArray(
      body.processAllocations
    )
      ? body.processAllocations
      : null;

    const selectedProcessIds: string[] = processAllocations
      ? processAllocations.map((pa) => String(pa.processId))
      : Array.isArray(body.processIds) && body.processIds.length > 0
      ? body.processIds.map(String)
      : processes.map((p) => p.id);

    if (selectedProcessIds.length === 0) {
      return jsonError("Select at least one operational process for this brand.");
    }

    // Validate employee qualifications and workload if initial allocations provided
    if (processAllocations) {
      const requestedEmpIds = Array.from(
        new Set(
          processAllocations.flatMap((pa) => [
            ...(pa.primaryEmployeeIds ?? []),
            ...(pa.backupEmployeeIds ?? []),
          ])
        )
      );

      if (requestedEmpIds.length > 0) {
        const emps = await prisma.employee.findMany({
          where: { id: { in: requestedEmpIds } },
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
        });
        const empMap = new Map(emps.map((e) => [e.id, e]));
        const addedWorkload = new Map<string, number>();

        for (const pa of processAllocations) {
          const proc = processes.find((p) => p.id === pa.processId);
          if (!proc) return jsonError(`Unknown process ${pa.processId}.`);

          for (const empId of pa.primaryEmployeeIds ?? []) {
            const emp = empMap.get(empId);
            if (!emp || !emp.isActive) {
              return jsonError("Selected primary employee is missing or inactive.");
            }
            if (!emp.skills.some((s) => s.processId === pa.processId)) {
              return jsonError(
                `${emp.name} is not qualified for ${proc.name} (${proc.code}).`
              );
            }
            const existingLoad = emp.assignments
              .filter((a) => a.brandProcess.isActive && a.brandProcess.brand.isActive)
              .reduce((sum, a) => sum + a.brandProcess.workloadWeight, 0);
            const nextExtra = (addedWorkload.get(empId) ?? 0) + proc.defaultWorkloadWeight;
            if (existingLoad + nextExtra > emp.dailyWorkloadLimit) {
              return jsonError(
                `Adding ${proc.code} exceeds ${emp.name}'s daily workload limit (${existingLoad + nextExtra}/${emp.dailyWorkloadLimit}).`
              );
            }
            addedWorkload.set(empId, nextExtra);
          }

          for (const empId of pa.backupEmployeeIds ?? []) {
            if ((pa.primaryEmployeeIds ?? []).includes(empId)) {
              return jsonError("Same employee cannot be both Primary and Backup for the same process.");
            }
            const emp = empMap.get(empId);
            if (!emp || !emp.isActive) {
              return jsonError("Selected backup employee is missing or inactive.");
            }
            if (!emp.skills.some((s) => s.processId === pa.processId)) {
              return jsonError(
                `${emp.name} is not qualified for backup on ${proc.name} (${proc.code}).`
              );
            }
          }
        }
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      const brand = await tx.brand.create({
        data: {
          name,
          websiteUrl,
          description,
          podId,
          manualStatus,
          priority,
          contactName,
          contactChannel,
          handoverTasks,
          pendingItems,
          notes,
        },
      });

      for (const processId of selectedProcessIds) {
        const proc = processes.find((p) => p.id === processId);
        const alloc = processAllocations?.find((pa) => pa.processId === processId);
        const bp = await tx.brandProcess.create({
          data: {
            brandId: brand.id,
            processId,
            calendarType: alloc?.calendarType ?? defaultCalendar,
            minStaff: alloc?.minStaff ?? 1,
            workloadWeight: proc?.defaultWorkloadWeight ?? 1,
            isActive: true,
          },
        });

        if (alloc) {
          let pIdx = 1;
          for (const empId of alloc.primaryEmployeeIds ?? []) {
            await tx.brandProcessAssignment.create({
              data: {
                brandProcessId: bp.id,
                employeeId: empId,
                assignmentType: AssignmentType.PRIMARY,
                priority: pIdx++,
              },
            });
          }
          let bIdx = 1;
          for (const empId of alloc.backupEmployeeIds ?? []) {
            await tx.brandProcessAssignment.create({
              data: {
                brandProcessId: bp.id,
                employeeId: empId,
                assignmentType: AssignmentType.BACKUP,
                priority: bIdx++,
              },
            });
          }
        }
      }

      await tx.changeHistory.create({
        data: {
          actorRole: "Manager",
          actorName: "Operations Manager",
          actionType: "BRAND_CREATED",
          entityType: "Brand",
          summary: `Created brand ${name} with ${selectedProcessIds.length} process(es)`,
        },
      });

      return tx.brand.findUnique({
        where: { id: brand.id },
        include: {
          pod: { select: { id: true, name: true } },
          brandProcesses: {
            include: { process: true, assignments: true, overrides: true },
          },
        },
      });
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to create brand.");
  }
}
