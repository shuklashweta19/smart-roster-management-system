import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { computeBrandWorkStatus, filterBrandsForViewer } from "@/lib/workforce";
import { invalidateServerCache, withServerCache } from "@/lib/serverCache";
import { AssignmentType, BrandPriority, BrandWorkStatus, CalendarType, Prisma } from "@prisma/client";

interface BrandSqlRow {
  id: string;
  name: string;
  websiteUrl: string | null;
  description: string | null;
  podId: string | null;
  isActive: boolean;
  manualStatus: BrandWorkStatus | null;
  priority: BrandPriority;
  contactName: string | null;
  contactChannel: string | null;
  handoverTasks: string | null;
  pendingItems: string | null;
  notes: string | null;
  pod: { id: string; name: string } | null;
  brandProcesses: Array<{
    id: string;
    brandId: string;
    processId: string;
    calendarType: CalendarType;
    minStaff: number;
    workloadWeight: number;
    isActive: boolean;
    process: {
      id: string;
      code: string;
      name: string;
      description: string | null;
      defaultWorkloadWeight: number;
    };
    overrides: Array<{
      id: string;
      brandProcessId: string;
      date: string;
      isOpen: boolean;
      minStaffOverride: number | null;
      reason: string | null;
    }>;
    assignments: Array<{
      id: string;
      brandProcessId: string;
      employeeId: string;
      assignmentType: AssignmentType;
      priority: number;
      employee: {
        id: string;
        employeeCode: string | null;
        name: string;
        email: string;
        podId: string | null;
        isActive: boolean;
        dailyWorkloadLimit: number;
        skills: Array<{ processId: string; proficiency: string }>;
      };
    }>;
  }>;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const viewerRole = searchParams.get("viewerRole") ?? "Manager";
    const viewerEmployeeId =
      searchParams.get("viewerEmployeeId") ?? searchParams.get("employeeId");

    if (viewerRole === "Employee" && !viewerEmployeeId) {
      return jsonError("viewerEmployeeId is required in Employee view.", 403);
    }

    const cacheKey = `brands:${viewerRole}:${viewerEmployeeId ?? "all"}`;
    const enriched = await withServerCache(cacheKey, 60_000, async () => {
      const rosterClause =
        viewerRole === "Employee" && viewerEmployeeId
          ? Prisma.sql`
              COALESCE((
                SELECT json_agg(json_build_object('brandId', bp."brandId", 'employeeId', rba."employeeId"))
                FROM "RosterBrandAssignment" rba
                JOIN "BrandProcess" bp ON bp.id = rba."brandProcessId"
                WHERE rba."employeeId" = ${viewerEmployeeId}
              ), '[]'::json)
            `
          : Prisma.sql`'[]'::json`;

      const rows = await prisma.$queryRaw<
        Array<{
          payload: {
            brands: BrandSqlRow[];
            rosterRows: Array<{ brandId: string; employeeId: string }>;
          };
        }>
      >`
        WITH emp_skills AS (
          SELECT
            s."employeeId",
            json_agg(json_build_object('processId', s."processId", 'proficiency', s.proficiency)) AS skills
          FROM "EmployeeProcessSkill" s
          GROUP BY s."employeeId"
        ),
        ov_agg AS (
          SELECT
            ov."brandProcessId",
            json_agg(json_build_object(
              'id', ov.id,
              'brandProcessId', ov."brandProcessId",
              'date', to_char(ov.date, 'YYYY-MM-DD"T"00:00:00.000"Z"'),
              'isOpen', ov."isOpen",
              'minStaffOverride', ov."minStaffOverride",
              'reason', ov.reason
            ) ORDER BY ov.date ASC) AS overrides
          FROM "BrandProcessOverride" ov
          GROUP BY ov."brandProcessId"
        ),
        as_agg AS (
          SELECT
            a."brandProcessId",
            json_agg(json_build_object(
              'id', a.id,
              'brandProcessId', a."brandProcessId",
              'employeeId', a."employeeId",
              'assignmentType', a."assignmentType",
              'priority', a.priority,
              'employee', json_build_object(
                'id', emp.id,
                'employeeCode', emp."employeeCode",
                'name', emp.name,
                'email', emp.email,
                'podId', emp."podId",
                'isActive', emp."isActive",
                'dailyWorkloadLimit', emp."dailyWorkloadLimit",
                'skills', COALESCE(es.skills, '[]'::json)
              )
            ) ORDER BY a."assignmentType" ASC, a.priority ASC) AS assignments
          FROM "BrandProcessAssignment" a
          JOIN "Employee" emp ON emp.id = a."employeeId"
          LEFT JOIN emp_skills es ON es."employeeId" = emp.id
          GROUP BY a."brandProcessId"
        ),
        bp_agg AS (
          SELECT
            bp."brandId",
            json_agg(json_build_object(
              'id', bp.id,
              'brandId', bp."brandId",
              'processId', bp."processId",
              'calendarType', bp."calendarType",
              'minStaff', bp."minStaff",
              'workloadWeight', bp."workloadWeight",
              'isActive', bp."isActive",
              'process', json_build_object(
                'id', pr.id,
                'code', pr.code,
                'name', pr.name,
                'description', pr.description,
                'defaultWorkloadWeight', pr."defaultWorkloadWeight"
              ),
              'overrides', COALESCE(oa.overrides, '[]'::json),
              'assignments', COALESCE(aa.assignments, '[]'::json)
            ) ORDER BY pr.code ASC) AS "brandProcesses"
          FROM "BrandProcess" bp
          JOIN "Process" pr ON pr.id = bp."processId"
          LEFT JOIN ov_agg oa ON oa."brandProcessId" = bp.id
          LEFT JOIN as_agg aa ON aa."brandProcessId" = bp.id
          GROUP BY bp."brandId"
        )
        SELECT json_build_object(
          'brands', COALESCE((
            SELECT json_agg(row_to_json(b_row))
            FROM (
              SELECT
                b.id,
                b.name,
                b."websiteUrl",
                b.description,
                b."podId",
                b."isActive",
                b."manualStatus",
                b.priority,
                b."contactName",
                b."contactChannel",
                b."handoverTasks",
                b."pendingItems",
                b.notes,
                CASE WHEN pod.id IS NOT NULL THEN json_build_object('id', pod.id, 'name', pod.name) ELSE NULL END AS pod,
                COALESCE(ba."brandProcesses", '[]'::json) AS "brandProcesses"
              FROM "Brand" b
              LEFT JOIN "Pod" pod ON pod.id = b."podId"
              LEFT JOIN bp_agg ba ON ba."brandId" = b.id
              ORDER BY pod.name ASC NULLS LAST, b.name ASC
            ) b_row
          ), '[]'::json),
          'rosterRows', ${rosterClause}
        ) AS payload
      `;

      const payload = rows[0]?.payload ?? { brands: [], rosterRows: [] };
      const rosterBrandEmployees = new Map<string, string[]>();
      for (const row of payload.rosterRows ?? []) {
        const list = rosterBrandEmployees.get(row.brandId) ?? [];
        if (!list.includes(row.employeeId)) list.push(row.employeeId);
        rosterBrandEmployees.set(row.brandId, list);
      }

      const withRoster = (payload.brands ?? []).map((b) => ({
        ...b,
        rosterEmployeeIds: rosterBrandEmployees.get(b.id) ?? [],
      }));

      const scopedBrands = filterBrandsForViewer({
        brands: withRoster,
        viewerRole,
        viewerEmployeeId,
      });

      return scopedBrands.map(({ rosterEmployeeIds: _ignored, ...brand }) => {
        void _ignored;
        const computedStatus = computeBrandWorkStatus({
          isActive: brand.isActive,
          manualStatus: brand.manualStatus,
        });

        const totalWorkloadWeight = brand.brandProcesses
          .filter((bp) => bp.isActive)
          .reduce((sum, bp) => sum + bp.workloadWeight, 0);

        return {
          ...brand,
          computedStatus,
          totalWorkloadWeight,
        };
      });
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
      : BrandWorkStatus.NOT_STARTED;
    const priority = (body.priority ?? "MEDIUM") as BrandPriority;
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

    invalidateServerCache(["brands", "history"]);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to create brand.");
  }
}
