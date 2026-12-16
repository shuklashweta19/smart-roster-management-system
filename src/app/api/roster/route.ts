import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { getMonthDates } from "@/lib/scheduler/calendar";
import { withServerCache } from "@/lib/serverCache";
import { Prisma } from "@prisma/client";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const monthKey = searchParams.get("month") ?? "2026-12";
    const includeGrid = searchParams.get("full") === "1";
    const scopeEmployeeId = searchParams.get("employeeId");

    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      return jsonError("Month parameter must be in YYYY-MM format.");
    }

    const [yStr, mStr] = monthKey.split("-");
    const yearNum = Number(yStr);
    const monthNum = Number(mStr);
    const dates = getMonthDates(yearNum, monthNum);
    const monthStartStr = dates[0];
    const monthEndStr = dates[dates.length - 1];

    if (!includeGrid) {
      const summaryKey = `roster:summary:${monthKey}:${scopeEmployeeId ?? "all"}`;
      const summaryRes = await withServerCache(summaryKey, 60_000, async () => {
        const conflictWhere = scopeEmployeeId
          ? Prisma.sql`AND (rc."employeeId" = ${scopeEmployeeId} OR EXISTS (SELECT 1 FROM "BrandProcessAssignment" bpa WHERE bpa."brandProcessId" = rc."brandProcessId" AND bpa."employeeId" = ${scopeEmployeeId}))`
          : Prisma.empty;

        const rows = await prisma.$queryRaw<
          Array<{ roster: Record<string, unknown> | null }>
        >`
          SELECT
            CASE WHEN rm.id IS NULL THEN NULL ELSE json_build_object(
              'id', rm.id,
              'monthKey', rm."monthKey",
              'year', rm.year,
              'month', rm.month,
              'status', rm.status,
              'generatedAt', CASE WHEN rm."generatedAt" IS NOT NULL THEN to_char(rm."generatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
              'publishedAt', CASE WHEN rm."publishedAt" IS NOT NULL THEN to_char(rm."publishedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
              'conflicts', COALESCE((
                SELECT json_agg(row_to_json(c_row))
                FROM (
                  SELECT
                    rc.id,
                    rc."rosterMonthId",
                    to_char(rc.date, 'YYYY-MM-DD"T"00:00:00.000"Z"') AS date,
                    rc."conflictType",
                    rc.severity,
                    rc."brandProcessId",
                    rc."employeeId",
                    rc.title,
                    rc.explanation,
                    rc."isResolved",
                    CASE
                      WHEN bp.id IS NOT NULL THEN json_build_object(
                        'id', bp.id,
                        'brand', json_build_object('id', br.id, 'name', br.name, 'podId', br."podId"),
                        'process', json_build_object('id', pr.id, 'code', pr.code, 'name', pr.name)
                      )
                      ELSE NULL
                    END AS "brandProcess",
                    CASE
                      WHEN emp.id IS NOT NULL THEN json_build_object('id', emp.id, 'name', emp.name)
                      ELSE NULL
                    END AS employee
                  FROM "RosterConflict" rc
                  LEFT JOIN "BrandProcess" bp ON bp.id = rc."brandProcessId"
                  LEFT JOIN "Brand" br ON br.id = bp."brandId"
                  LEFT JOIN "Process" pr ON pr.id = bp."processId"
                  LEFT JOIN "Employee" emp ON emp.id = rc."employeeId"
                  WHERE rc."rosterMonthId" = rm.id
                  ${conflictWhere}
                  ORDER BY rc.severity ASC, rc.date ASC
                ) c_row
              ), '[]'::json),
              '_count', json_build_object(
                'dayStatuses', (SELECT COUNT(*)::int FROM "RosterDayStatus" ds WHERE ds."rosterMonthId" = rm.id),
                'brandAssignments', (SELECT COUNT(*)::int FROM "RosterBrandAssignment" rba WHERE rba."rosterMonthId" = rm.id),
                'conflicts', (SELECT COUNT(*)::int FROM "RosterConflict" rc WHERE rc."rosterMonthId" = rm.id)
              )
            ) END AS roster
          FROM (SELECT 1) dummy
          LEFT JOIN "RosterMonth" rm ON rm."monthKey" = ${monthKey}
        `;

        const roster = rows[0]?.roster ?? null;
        if (!roster) {
          return { exists: false, monthKey };
        }
        return { exists: true, roster };
      });
      return NextResponse.json(summaryRes);
    }

    const fullKey = `roster:full:${monthKey}:${scopeEmployeeId ?? "all"}`;
    const fullRes = await withServerCache(fullKey, 60_000, async () => {
      const conflictScopeSql = scopeEmployeeId
        ? Prisma.sql`AND (rc."employeeId" = ${scopeEmployeeId} OR EXISTS (SELECT 1 FROM "BrandProcessAssignment" bpa WHERE bpa."brandProcessId" = rc."brandProcessId" AND bpa."employeeId" = ${scopeEmployeeId}))`
        : Prisma.empty;
      const empFilterSql = scopeEmployeeId
        ? Prisma.sql`AND e.id = ${scopeEmployeeId}`
        : Prisma.empty;
      const dsScopeSql = scopeEmployeeId
        ? Prisma.sql`AND ds."employeeId" = ${scopeEmployeeId}`
        : Prisma.empty;
      const rbaScopeSql = scopeEmployeeId
        ? Prisma.sql`AND rba."employeeId" = ${scopeEmployeeId}`
        : Prisma.empty;
      const leaveScopeSql = scopeEmployeeId
        ? Prisma.sql`AND l."employeeId" = ${scopeEmployeeId}`
        : Prisma.empty;

      const rows = await prisma.$queryRaw<
        Array<{ payload: Record<string, unknown> & { roster: { year: number; month: number } | null } }>
      >`
        WITH rm AS (
          SELECT * FROM "RosterMonth" WHERE "monthKey" = ${monthKey} LIMIT 1
        )
        SELECT json_build_object(
          'roster', (
            SELECT CASE WHEN rm.id IS NULL THEN NULL ELSE json_build_object(
              'id', rm.id,
              'monthKey', rm."monthKey",
              'year', rm.year,
              'month', rm.month,
              'status', rm.status,
              'generatedAt', CASE WHEN rm."generatedAt" IS NOT NULL THEN to_char(rm."generatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
              'publishedAt', CASE WHEN rm."publishedAt" IS NOT NULL THEN to_char(rm."publishedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
              'conflicts', COALESCE((
                SELECT json_agg(row_to_json(c_row))
                FROM (
                  SELECT
                    rc.id,
                    rc."rosterMonthId",
                    to_char(rc.date, 'YYYY-MM-DD"T"00:00:00.000"Z"') AS date,
                    rc."conflictType",
                    rc.severity,
                    rc."brandProcessId",
                    rc."employeeId",
                    rc.title,
                    rc.explanation,
                    rc."isResolved",
                    CASE
                      WHEN bp.id IS NOT NULL THEN json_build_object(
                        'id', bp.id,
                        'brand', json_build_object('id', br.id, 'name', br.name, 'podId', br."podId"),
                        'process', json_build_object('id', pr.id, 'code', pr.code, 'name', pr.name)
                      )
                      ELSE NULL
                    END AS "brandProcess",
                    CASE
                      WHEN emp.id IS NOT NULL THEN json_build_object('id', emp.id, 'name', emp.name)
                      ELSE NULL
                    END AS employee
                  FROM "RosterConflict" rc
                  LEFT JOIN "BrandProcess" bp ON bp.id = rc."brandProcessId"
                  LEFT JOIN "Brand" br ON br.id = bp."brandId"
                  LEFT JOIN "Process" pr ON pr.id = bp."processId"
                  LEFT JOIN "Employee" emp ON emp.id = rc."employeeId"
                  WHERE rc."rosterMonthId" = rm.id
                  ${conflictScopeSql}
                  ORDER BY rc.severity ASC, rc.date ASC
                ) c_row
              ), '[]'::json),
              '_count', json_build_object(
                'dayStatuses', (SELECT COUNT(*)::int FROM "RosterDayStatus" ds WHERE ds."rosterMonthId" = rm.id),
                'brandAssignments', (SELECT COUNT(*)::int FROM "RosterBrandAssignment" rba WHERE rba."rosterMonthId" = rm.id),
                'conflicts', (SELECT COUNT(*)::int FROM "RosterConflict" rc WHERE rc."rosterMonthId" = rm.id)
              )
            ) END
            FROM (SELECT 1) dummy
            LEFT JOIN rm ON true
          ),
          'dayStatuses', COALESCE((
            SELECT json_agg(json_build_object(
              'employeeId', ds."employeeId",
              'date', to_char(ds.date, 'YYYY-MM-DD'),
              'statusCode', ds."statusCode",
              'isManualOverride', ds."isManualOverride",
              'notes', ds.notes
            ))
            FROM "RosterDayStatus" ds
            JOIN rm ON ds."rosterMonthId" = rm.id
            WHERE 1=1 ${dsScopeSql}
          ), '[]'::json),
          'brandAssignments', COALESCE((
            SELECT json_agg(json_build_object(
              'brandProcessId', rba."brandProcessId",
              'employeeId', rba."employeeId",
              'date', to_char(rba.date, 'YYYY-MM-DD'),
              'isReplacement', rba."isReplacement",
              'isManualOverride', rba."isManualOverride"
            ))
            FROM "RosterBrandAssignment" rba
            JOIN rm ON rba."rosterMonthId" = rm.id
            WHERE 1=1 ${rbaScopeSql}
          ), '[]'::json),
          'employees', COALESCE((
            SELECT json_agg(row_to_json(emp_row))
            FROM (
              SELECT
                e.id,
                e.name,
                e."podId",
                e."dailyWorkloadLimit",
                CASE WHEN pod.id IS NOT NULL THEN json_build_object('id', pod.id, 'name', pod.name) ELSE NULL END AS pod,
                COALESCE((
                  SELECT json_agg(json_build_object('processId', s."processId"))
                  FROM "EmployeeProcessSkill" s
                  WHERE s."employeeId" = e.id
                ), '[]'::json) AS skills
              FROM "Employee" e
              LEFT JOIN "Pod" pod ON pod.id = e."podId"
              WHERE e."isActive" = true ${empFilterSql}
              ORDER BY pod.name ASC NULLS LAST, e.name ASC
            ) emp_row
          ), '[]'::json),
          'pods', COALESCE((
            SELECT json_agg(json_build_object('id', pod.id, 'name', pod.name, 'leadId', pod."leadId") ORDER BY pod.name ASC)
            FROM "Pod" pod
          ), '[]'::json),
          'processes', COALESCE((
            SELECT json_agg(json_build_object('id', pr.id, 'code', pr.code, 'name', pr.name) ORDER BY pr.code ASC)
            FROM "Process" pr
          ), '[]'::json),
          'brands', COALESCE((
            SELECT json_agg(row_to_json(b_row))
            FROM (
              SELECT
                b.id,
                b.name,
                b."podId",
                CASE WHEN pod.id IS NOT NULL THEN json_build_object('id', pod.id, 'name', pod.name) ELSE NULL END AS pod,
                COALESCE((
                  SELECT json_agg(json_build_object(
                    'id', bp.id,
                    'brandId', bp."brandId",
                    'processId', bp."processId",
                    'calendarType', bp."calendarType",
                    'minStaff', bp."minStaff",
                    'workloadWeight', bp."workloadWeight",
                    'isActive', bp."isActive",
                    'process', json_build_object('id', pr.id, 'code', pr.code, 'name', pr.name),
                    'overrides', COALESCE((
                      SELECT json_agg(json_build_object(
                        'date', to_char(ov.date, 'YYYY-MM-DD'),
                        'isOpen', ov."isOpen",
                        'minStaffOverride', ov."minStaffOverride",
                        'reason', ov.reason
                      ))
                      FROM "BrandProcessOverride" ov
                      WHERE ov."brandProcessId" = bp.id
                        AND ov.date >= ${monthStartStr}::date
                        AND ov.date <= ${monthEndStr}::date
                    ), '[]'::json),
                    'assignments', COALESCE((
                      SELECT json_agg(json_build_object(
                        'employeeId', a."employeeId",
                        'assignmentType', a."assignmentType",
                        'priority', a.priority
                      ))
                      FROM "BrandProcessAssignment" a
                      WHERE a."brandProcessId" = bp.id
                    ), '[]'::json)
                  ))
                  FROM "BrandProcess" bp
                  JOIN "Process" pr ON pr.id = bp."processId"
                  WHERE bp."brandId" = b.id AND bp."isActive" = true
                ), '[]'::json) AS "brandProcesses"
              FROM "Brand" b
              LEFT JOIN "Pod" pod ON pod.id = b."podId"
              WHERE b."isActive" = true
              ORDER BY b.name ASC
            ) b_row
          ), '[]'::json),
          'holidays', COALESCE((
            SELECT json_agg(json_build_object(
              'id', h.id,
              'date', to_char(h.date, 'YYYY-MM-DD'),
              'name', h.name,
              'isOptional', h."isOptional"
            ) ORDER BY h.date ASC)
            FROM "PublicHoliday" h
            WHERE h.date >= ${monthStartStr}::date AND h.date <= ${monthEndStr}::date
          ), '[]'::json),
          'leaves', COALESCE((
            SELECT json_agg(json_build_object(
              'id', l.id,
              'employeeId', l."employeeId",
              'startDate', to_char(l."startDate", 'YYYY-MM-DD'),
              'endDate', to_char(l."endDate", 'YYYY-MM-DD'),
              'leaveType', l."leaveType"
            ))
            FROM "LeaveRequest" l
            WHERE l.status = 'APPROVED'
              AND l."startDate" <= ${monthEndStr}::date
              AND l."endDate" >= ${monthStartStr}::date
              ${leaveScopeSql}
          ), '[]'::json)
        ) AS payload
      `;

      const payload = rows[0]?.payload;
      if (!payload || !payload.roster) {
        return { exists: false, monthKey };
      }
      return {
        exists: true,
        ...payload,
        dates: getMonthDates(payload.roster.year, payload.roster.month),
      };
    });

    return NextResponse.json(fullRes);
  } catch (err) {
    return handleApiError(err, "Failed to load roster.");
  }
}
