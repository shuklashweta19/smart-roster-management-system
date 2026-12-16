import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { validateWeeklyOffPattern } from "@/lib/validators";
import { computeEmployeeBandwidth } from "@/lib/workforce";
import { invalidateServerCache, withServerCache } from "@/lib/serverCache";
import { Prisma, SkillProficiency, WeeklyOffMode } from "@prisma/client";

interface FullEmployeeRow {
  id: string;
  employeeCode: string | null;
  name: string;
  email: string;
  phone: string | null;
  roleTitle: string;
  joiningDate: string | null;
  podId: string | null;
  isActive: boolean;
  weeklyOffMode: WeeklyOffMode;
  weeklyOffCount: number;
  preferredOffDays: number[];
  dailyWorkloadLimit: number;
  availabilityNotes: string | null;
  pod: { id: string; name: string; leadId: string | null } | null;
  ledPod: { id: string; name: string } | null;
  skills: Array<{
    id: string;
    employeeId: string;
    processId: string;
    proficiency: SkillProficiency;
    process: { id: string; code: string; name: string };
  }>;
  assignments: Array<{
    id: string;
    brandProcessId: string;
    employeeId: string;
    assignmentType: string;
    priority: number;
    brandProcess: {
      id: string;
      isActive: boolean;
      workloadWeight: number;
      brand: { id: string; name: string; isActive: boolean };
      process: { id: string; code: string; name: string };
    };
  }>;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const minimal = searchParams.get("minimal") === "1";
    const withDirectory = searchParams.get("withDirectory") === "1";

    if (minimal) {
      const minimalEmployees = await withServerCache(
        "employees:minimal",
        60_000,
        async () => {
          const rows = await prisma.$queryRaw<
            Array<{
              id: string;
              employeeCode: string | null;
              name: string;
              roleTitle: string;
              isActive: boolean;
              podName: string | null;
            }>
          >`
            SELECT
              e.id,
              e."employeeCode",
              e.name,
              e."roleTitle",
              e."isActive",
              pod.name AS "podName"
            FROM "Employee" e
            LEFT JOIN "Pod" pod ON pod.id = e."podId"
            ORDER BY pod.name ASC NULLS LAST, e."employeeCode" ASC NULLS LAST, e.name ASC
          `;
          return rows.map((r) => ({
            id: r.id,
            employeeCode: r.employeeCode,
            name: r.name,
            roleTitle: r.roleTitle,
            isActive: r.isActive,
            pod: r.podName ? { name: r.podName } : null,
          }));
        }
      );
      return NextResponse.json(minimalEmployees);
    }

    const todayIso = new Date().toISOString().slice(0, 10);

    const directorySelectSql = withDirectory
      ? Prisma.sql`,
          'pods', COALESCE((
            SELECT json_agg(row_to_json(p_row))
            FROM (
              SELECT
                pod.id,
                pod.name,
                pod.description,
                pod."leadId",
                CASE WHEN ld.id IS NOT NULL THEN json_build_object('id', ld.id, 'name', ld.name, 'email', ld.email) ELSE NULL END AS lead,
                json_build_object(
                  'employees', (SELECT COUNT(*)::int FROM "Employee" em WHERE em."podId" = pod.id),
                  'brands', (SELECT COUNT(*)::int FROM "Brand" br WHERE br."podId" = pod.id)
                ) AS "_count"
              FROM "Pod" pod
              LEFT JOIN "Employee" ld ON ld.id = pod."leadId"
              ORDER BY pod.name ASC
            ) p_row
          ), '[]'::json),
          'processes', COALESCE((
            SELECT json_agg(row_to_json(pr_row))
            FROM (
              SELECT
                pr.id,
                pr.code,
                pr.name,
                pr.description,
                pr."defaultWorkloadWeight"
              FROM "Process" pr
              ORDER BY pr.code ASC
            ) pr_row
          ), '[]'::json)`
      : Prisma.empty;

    const cacheKey = withDirectory
      ? `employees:directory:${todayIso}`
      : `employees:full:${todayIso}`;

    const data = await withServerCache(
      cacheKey,
      60_000,
      async () => {
        const result = await prisma.$queryRaw<
          Array<{
            payload: {
              employees: FullEmployeeRow[];
              onLeaveIds: string[];
              pods?: unknown[];
              processes?: unknown[];
            };
          }>
        >`
          SELECT json_build_object(
            'employees', COALESCE((
              SELECT json_agg(row_to_json(emp_row))
              FROM (
                SELECT
                  e.id,
                  e."employeeCode",
                  e.name,
                  e.email,
                  e.phone,
                  e."roleTitle",
                  CASE WHEN e."joiningDate" IS NOT NULL THEN to_char(e."joiningDate", 'YYYY-MM-DD"T"00:00:00.000"Z"') ELSE NULL END AS "joiningDate",
                  e."podId",
                  e."isActive",
                  e."weeklyOffMode",
                  e."weeklyOffCount",
                  e."preferredOffDays",
                  e."dailyWorkloadLimit",
                  e."availabilityNotes",
                  CASE WHEN pod.id IS NOT NULL THEN json_build_object('id', pod.id, 'name', pod.name, 'leadId', pod."leadId") ELSE NULL END AS pod,
                  CASE WHEN lpod.id IS NOT NULL THEN json_build_object('id', lpod.id, 'name', lpod.name) ELSE NULL END AS "ledPod",
                  COALESCE((
                    SELECT json_agg(row_to_json(sk_row))
                    FROM (
                      SELECT
                        s.id,
                        s."employeeId",
                        s."processId",
                        s.proficiency,
                        json_build_object('id', pr.id, 'code', pr.code, 'name', pr.name) AS process
                      FROM "EmployeeProcessSkill" s
                      JOIN "Process" pr ON pr.id = s."processId"
                      WHERE s."employeeId" = e.id
                    ) sk_row
                  ), '[]'::json) AS skills,
                  COALESCE((
                    SELECT json_agg(row_to_json(as_row))
                    FROM (
                      SELECT
                        a.id,
                        a."brandProcessId",
                        a."employeeId",
                        a."assignmentType",
                        a.priority,
                        json_build_object(
                          'id', bp.id,
                          'isActive', bp."isActive",
                          'workloadWeight', bp."workloadWeight",
                          'brand', json_build_object('id', br.id, 'name', br.name, 'isActive', br."isActive"),
                          'process', json_build_object('id', pr.id, 'code', pr.code, 'name', pr.name)
                        ) AS "brandProcess"
                      FROM "BrandProcessAssignment" a
                      JOIN "BrandProcess" bp ON bp.id = a."brandProcessId"
                      JOIN "Brand" br ON br.id = bp."brandId"
                      JOIN "Process" pr ON pr.id = bp."processId"
                      WHERE a."employeeId" = e.id
                    ) as_row
                  ), '[]'::json) AS assignments
                FROM "Employee" e
                LEFT JOIN "Pod" pod ON pod.id = e."podId"
                LEFT JOIN "Pod" lpod ON lpod."leadId" = e.id
                ORDER BY pod.name ASC NULLS LAST, e."employeeCode" ASC NULLS LAST, e.name ASC
              ) emp_row
            ), '[]'::json),
            'onLeaveIds', COALESCE((
              SELECT json_agg(DISTINCT l."employeeId")
              FROM "LeaveRequest" l
              WHERE l.status = 'APPROVED'
                AND l."startDate" <= ${todayIso}::date
                AND l."endDate" >= ${todayIso}::date
            ), '[]'::json)
            ${directorySelectSql}
          ) AS payload
        `;

        const payload = result[0]?.payload ?? { employees: [], onLeaveIds: [] };
        const onLeaveSet = new Set(payload.onLeaveIds ?? []);

        const enriched = (payload.employees ?? []).map((emp) => {
          const activeWorkload = emp.assignments
            .filter(
              (a) =>
                a.assignmentType === "PRIMARY" &&
                a.brandProcess.isActive &&
                a.brandProcess.brand.isActive
            )
            .reduce((sum, a) => sum + a.brandProcess.workloadWeight, 0);

          const backupCount = emp.assignments.filter(
            (a) =>
              a.assignmentType === "BACKUP" &&
              a.brandProcess.isActive &&
              a.brandProcess.brand.isActive
          ).length;

          const bandwidth = {
            ...computeEmployeeBandwidth({
              isActive: emp.isActive,
              onApprovedLeave: onLeaveSet.has(emp.id),
              activeWorkload,
              dailyWorkloadLimit: emp.dailyWorkloadLimit,
            }),
            backupCount,
          };

          return {
            ...emp,
            bandwidth,
          };
        });

        if (withDirectory) {
          return {
            employees: enriched,
            pods: payload.pods ?? [],
            processes: payload.processes ?? [],
          };
        }
        return enriched;
      }
    );

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err, "Failed to load employees.");
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const phone = body.phone ? String(body.phone).trim() : null;
    const roleTitle = String(body.roleTitle ?? "Operations Specialist").trim();
    const podId = body.podId ? String(body.podId) : null;
    const isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;
    const weeklyOffMode = (body.weeklyOffMode ?? "PREFERRED") as WeeklyOffMode;
    const weeklyOffCount = Number(body.weeklyOffCount ?? 1);
    const preferredOffDays = Array.isArray(body.preferredOffDays)
      ? body.preferredOffDays.map(Number)
      : [0];
    const dailyWorkloadLimit = Number(body.dailyWorkloadLimit ?? 5);
    const availabilityNotes = body.availabilityNotes
      ? String(body.availabilityNotes).trim()
      : null;
    const joiningDate = body.joiningDate
      ? new Date(`${String(body.joiningDate)}T00:00:00.000Z`)
      : new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
    const skills: Array<{ processId: string; proficiency?: SkillProficiency }> =
      Array.isArray(body.skills) ? body.skills : [];

    if (!name || !email) {
      return jsonError("Name and email are required.");
    }
    if (!Number.isInteger(dailyWorkloadLimit) || dailyWorkloadLimit < 1 || dailyWorkloadLimit > 20) {
      return jsonError("Daily workload limit must be an integer between 1 and 20.");
    }

    const patternCheck = validateWeeklyOffPattern(
      weeklyOffMode,
      weeklyOffCount,
      preferredOffDays
    );
    if (!patternCheck.valid) {
      return jsonError(patternCheck.error!);
    }

    let employeeCode = body.employeeCode ? String(body.employeeCode).trim() : null;
    if (!employeeCode) {
      const total = await prisma.employee.count();
      employeeCode = `EMP-${String(total + 1).padStart(3, "0")}`;
    }

    // Deduplicate skills by processId
    const skillMap = new Map<string, SkillProficiency>();
    for (const s of skills) {
      if (s.processId) {
        skillMap.set(s.processId, s.proficiency ?? SkillProficiency.TRAINED);
      }
    }

    const employee = await prisma.employee.create({
      data: {
        employeeCode,
        name,
        email,
        phone,
        roleTitle,
        joiningDate,
        podId,
        isActive,
        weeklyOffMode,
        weeklyOffCount,
        preferredOffDays: patternCheck.normalizedDays,
        dailyWorkloadLimit,
        availabilityNotes,
        skills: {
          create: Array.from(skillMap.entries()).map(([processId, proficiency]) => ({
            processId,
            proficiency,
          })),
        },
      },
      include: {
        pod: { select: { id: true, name: true } },
        skills: { include: { process: true } },
      },
    });

    invalidateServerCache(["employees"]);
    return NextResponse.json(employee, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to create employee.");
  }
}
