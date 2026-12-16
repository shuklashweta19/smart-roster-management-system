import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { formatDateISO } from "@/lib/validators";
import { getMonthDates } from "@/lib/scheduler/calendar";
import { computeFairnessScores } from "@/lib/scheduler/insights";
import { withServerCache } from "@/lib/serverCache";
import {
  classifyRosterConflicts,
  computeEmployeeBandwidth,
  computeTeamFairnessAverage,
} from "@/lib/workforce";
import {
  CalendarType,
  ConflictSeverity,
  ConflictType,
  DayStatusCode,
  Prisma,
  RosterStatus,
  WeeklyOffMode,
} from "@prisma/client";

interface OverviewSqlPayload {
  employeeCount: number;
  totalEmployeeCount: number;
  podCount: number;
  brandCount: number;
  pendingLeaves: number;
  holidays: Array<{ date: string; name: string; isOptional: boolean }>;
  brandProcesses: Array<{
    id: string;
    brandId: string;
    processId: string;
    calendarType: CalendarType;
    minStaff: number;
    workloadWeight: number;
    isActive: boolean;
    brand: { id: string; name: string; podId: string | null };
    process: { code: string; name: string };
    hasPrimary: boolean;
    hasBackup: boolean;
  }>;
  rosterSummary: {
    year: number;
    month: number;
    status: RosterStatus;
    conflicts: Array<{
      id: string;
      date: string;
      conflictType: ConflictType;
      severity: ConflictSeverity;
      brandProcessId: string | null;
      employeeId: string | null;
      title: string;
      explanation: string;
    }>;
    dayStatuses: Array<{
      employeeId: string;
      date: string;
      statusCode: DayStatusCode;
    }>;
    brandAssignments: Array<{
      brandProcessId: string;
      employeeId: string;
      date: string;
      isReplacement: boolean;
    }>;
  } | null;
  employeesFull: Array<{
    id: string;
    name: string;
    podId: string | null;
    isActive: boolean;
    weeklyOffMode: WeeklyOffMode;
    weeklyOffCount: number;
    preferredOffDays: number[];
    dailyWorkloadLimit: number;
    activeWorkload: number;
  }>;
  onLeaveTodayIds: string[];
  recentHistory: Array<{
    id: string;
    actorName: string;
    actorRole: string;
    actionType: string;
    summary: string;
    createdAt: string;
  }>;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const todayIso = new Date().toISOString().slice(0, 10);
    const requestedMonth = searchParams.get("month");

    const cacheKey = `overview:${requestedMonth ?? "latest"}:${todayIso}`;
    const body = await withServerCache(cacheKey, 60_000, async () => {
      const rosterSelectCondition = requestedMonth
        ? Prisma.sql`WHERE "monthKey" = ${requestedMonth}`
        : Prisma.sql`ORDER BY "monthKey" DESC LIMIT 1`;

      const rows = await prisma.$queryRaw<Array<{ payload: OverviewSqlPayload }>>`
        WITH target_roster AS (
          SELECT id, year, month, status
          FROM "RosterMonth"
          ${rosterSelectCondition}
        )
        SELECT json_build_object(
          'employeeCount', (SELECT COUNT(*)::int FROM "Employee" WHERE "isActive" = true),
          'totalEmployeeCount', (SELECT COUNT(*)::int FROM "Employee"),
          'podCount', (SELECT COUNT(*)::int FROM "Pod"),
          'brandCount', (SELECT COUNT(*)::int FROM "Brand" WHERE "isActive" = true),
          'pendingLeaves', (SELECT COUNT(*)::int FROM "LeaveRequest" WHERE status = 'PENDING'),
          'holidays', COALESCE((
            SELECT json_agg(json_build_object('date', to_char(h.date, 'YYYY-MM-DD'), 'name', h.name, 'isOptional', h."isOptional"))
            FROM "PublicHoliday" h
          ), '[]'::json),
          'brandProcesses', COALESCE((
            SELECT json_agg(json_build_object(
              'id', bp.id,
              'brandId', bp."brandId",
              'processId', bp."processId",
              'calendarType', bp."calendarType",
              'minStaff', bp."minStaff",
              'workloadWeight', bp."workloadWeight",
              'isActive', bp."isActive",
              'brand', json_build_object('id', b.id, 'name', b.name, 'podId', b."podId"),
              'process', json_build_object('code', pr.code, 'name', pr.name),
              'hasPrimary', EXISTS(SELECT 1 FROM "BrandProcessAssignment" a WHERE a."brandProcessId" = bp.id AND a."assignmentType" = 'PRIMARY'),
              'hasBackup', EXISTS(SELECT 1 FROM "BrandProcessAssignment" a WHERE a."brandProcessId" = bp.id AND a."assignmentType" = 'BACKUP')
            ))
            FROM "BrandProcess" bp
            JOIN "Brand" b ON b.id = bp."brandId"
            JOIN "Process" pr ON pr.id = bp."processId"
            WHERE bp."isActive" = true AND b."isActive" = true
          ), '[]'::json),
          'rosterSummary', (
            SELECT CASE WHEN tr.id IS NULL THEN NULL ELSE json_build_object(
              'year', tr.year,
              'month', tr.month,
              'status', tr.status,
              'conflicts', COALESCE((
                SELECT json_agg(json_build_object(
                  'id', rc.id,
                  'date', to_char(rc.date, 'YYYY-MM-DD'),
                  'conflictType', rc."conflictType",
                  'severity', rc.severity,
                  'brandProcessId', rc."brandProcessId",
                  'employeeId', rc."employeeId",
                  'title', rc.title,
                  'explanation', rc.explanation
                ) ORDER BY rc.severity ASC, rc.date ASC)
                FROM "RosterConflict" rc
                WHERE rc."rosterMonthId" = tr.id
              ), '[]'::json),
              'dayStatuses', COALESCE((
                SELECT json_agg(json_build_object(
                  'employeeId', ds."employeeId",
                  'date', to_char(ds.date, 'YYYY-MM-DD'),
                  'statusCode', ds."statusCode"
                ))
                FROM "RosterDayStatus" ds
                WHERE ds."rosterMonthId" = tr.id
              ), '[]'::json),
              'brandAssignments', COALESCE((
                SELECT json_agg(json_build_object(
                  'brandProcessId', rba."brandProcessId",
                  'employeeId', rba."employeeId",
                  'date', to_char(rba.date, 'YYYY-MM-DD'),
                  'isReplacement', rba."isReplacement"
                ))
                FROM "RosterBrandAssignment" rba
                WHERE rba."rosterMonthId" = tr.id
              ), '[]'::json)
            ) END
            FROM (SELECT 1) dummy
            LEFT JOIN target_roster tr ON true
          ),
          'employeesFull', COALESCE((
            SELECT json_agg(row_to_json(emp_row))
            FROM (
              SELECT
                e.id,
                e.name,
                e."podId",
                e."isActive",
                e."weeklyOffMode",
                e."weeklyOffCount",
                e."preferredOffDays",
                e."dailyWorkloadLimit",
                COALESCE((
                  SELECT SUM(bp."workloadWeight")::int
                  FROM "BrandProcessAssignment" a
                  JOIN "BrandProcess" bp ON bp.id = a."brandProcessId"
                  JOIN "Brand" b ON b.id = bp."brandId"
                  WHERE a."employeeId" = e.id
                    AND a."assignmentType" = 'PRIMARY'
                    AND bp."isActive" = true
                    AND b."isActive" = true
                ), 0) AS "activeWorkload"
              FROM "Employee" e
              ORDER BY e."employeeCode" ASC NULLS LAST, e.name ASC
            ) emp_row
          ), '[]'::json),
          'onLeaveTodayIds', COALESCE((
            SELECT json_agg(DISTINCT l."employeeId")
            FROM "LeaveRequest" l
            WHERE l.status = 'APPROVED'
              AND l."startDate" <= ${todayIso}::date
              AND l."endDate" >= ${todayIso}::date
          ), '[]'::json),
          'recentHistory', COALESCE((
            SELECT json_agg(row_to_json(ch_row))
            FROM (
              SELECT
                ch.id,
                ch."actorName",
                ch."actorRole",
                ch."actionType",
                ch.summary,
                to_char(ch."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"
              FROM "ChangeHistory" ch
              ORDER BY ch."createdAt" DESC
              LIMIT 6
            ) ch_row
          ), '[]'::json)
        ) AS payload
      `;

      const data = rows[0]?.payload;
      if (!data) {
        throw new Error("Overview query returned empty payload.");
      }

      const {
        employeeCount,
        totalEmployeeCount,
        podCount,
        brandCount,
        pendingLeaves,
        holidays,
        brandProcesses,
        rosterSummary,
        employeesFull,
        onLeaveTodayIds,
        recentHistory,
      } = data;

      const bpBrandMap = new Map(brandProcesses.map((bp) => [bp.id, bp.brand.name]));
      const brandsMissingBackupMap = new Map<string, number>();
      for (const bp of brandProcesses) {
        if (!bp.hasBackup) {
          brandsMissingBackupMap.set(
            bp.brand.name,
            (brandsMissingBackupMap.get(bp.brand.name) ?? 0) + 1
          );
        }
      }

      const classified = classifyRosterConflicts(rosterSummary?.conflicts ?? []);
      const datedCoverageGaps = [...classified.coverageGaps].sort((a, b) =>
        formatDateISO(a.date).localeCompare(formatDateISO(b.date))
      );
      const ruleWarnings = [...classified.ruleIssues].sort((a, b) =>
        formatDateISO(a.date).localeCompare(formatDateISO(b.date))
      );
      const backupWarningsCount = new Set(
        classified.backupWarnings.map((c) =>
          c.brandProcessId ? bpBrandMap.get(c.brandProcessId) ?? c.brandProcessId : c.id
        )
      ).size;
      const preferenceNotesCount = classified.preferenceNotes.length;

      const todayGapsCount = datedCoverageGaps.filter(
        (c) => formatDateISO(c.date) === todayIso
      ).length;
      const monthGapsCount = datedCoverageGaps.length;
      const ruleIssuesCount = ruleWarnings.length;
      const totalActiveProcesses = Math.max(1, brandProcesses.length);
      const assignedProcessesCount = brandProcesses.filter((bp) => bp.hasPrimary).length;

      const rosterDaysInMonth = rosterSummary
        ? new Date(Date.UTC(rosterSummary.year, rosterSummary.month, 0)).getUTCDate()
        : 30;
      const totalMonthlySlots = Math.max(1, rosterDaysInMonth * totalActiveProcesses);
      const rawCoveragePct = Math.round(
        ((totalMonthlySlots - monthGapsCount) / totalMonthlySlots) * 100
      );
      const coveragePercent = rosterSummary
        ? Math.max(
            0,
            Math.min(monthGapsCount > 0 ? 99 : 100, rawCoveragePct)
          )
        : Math.round((assignedProcessesCount / totalActiveProcesses) * 100);

      const onLeaveTodaySet = new Set(onLeaveTodayIds);
      const empBandwidthList = employeesFull.map((emp) => {
        const bw = computeEmployeeBandwidth({
          isActive: emp.isActive,
          onApprovedLeave: onLeaveTodaySet.has(emp.id),
          activeWorkload: emp.activeWorkload,
          dailyWorkloadLimit: emp.dailyWorkloadLimit,
        });
        return { emp, bw };
      });

      const availableBandwidthCount = empBandwidthList.filter(
        (x) =>
          x.bw.availabilityStatus === "AVAILABLE" ||
          x.bw.availabilityStatus === "PARTIALLY_AVAILABLE"
      ).length;
      const freeToAssignCount = empBandwidthList.filter((x) => x.bw.isFreeToAssign).length;

      const managerAnalytics = {
        totalEmployees: totalEmployeeCount,
        activeEmployees: employeeCount,
        employeesOnLeaveToday: onLeaveTodaySet.size,
        availableBandwidthCount,
        freeToAssignCount,
        coveragePercent,
        totalActiveProcesses,
        activeBrands: brandCount,
        statusColumns: {
          needsAttention: [
            ...datedCoverageGaps.slice(0, 4).map((c, idx) => ({
              id: `gap-${idx}`,
              kind: "gap" as const,
              title: c.title,
              subtitle: `${formatDateISO(c.date)} · ${c.explanation}`,
              href: "/conflicts",
              tag: "Gap",
            })),
            ...Array.from(brandsMissingBackupMap.entries())
              .sort((a, b) => a[0].localeCompare(b[0]))
              .slice(0, 4)
              .map(([brandName, missingCount]) => ({
                id: `nobackup-${brandName}`,
                kind: "risk" as const,
                title: `${brandName}: no backup person`,
                subtitle:
                  missingCount === 1
                    ? "Add one more trained person to 1 process."
                    : `Add one more trained person to each of the ${missingCount} processes.`,
                href: "/conflicts",
                tag: "No backup person",
              })),
            ...ruleWarnings.slice(0, 3).map((c, idx) => ({
              id: `rule-${idx}`,
              kind: "rule" as const,
              title: c.title,
              subtitle: `${formatDateISO(c.date)} · ${c.explanation}`,
              href: "/conflicts",
              tag: "Rule issue",
            })),
          ],
        },
        recentActivity: recentHistory,
      };

      const holidaysCount = holidays.length;

      let avgFairness: number | null = null;
      if (rosterSummary) {
        const dates = getMonthDates(rosterSummary.year, rosterSummary.month);
        const monthStartStr = dates[0];
        const monthEndStr = dates[dates.length - 1];
        const fairnessScores = computeFairnessScores({
          dates,
          employees: employeesFull.map((e) => ({
            id: e.id,
            name: e.name,
            podId: e.podId,
            isActive: e.isActive,
            weeklyOffMode: e.weeklyOffMode,
            weeklyOffCount: e.weeklyOffCount,
            preferredOffDays: e.preferredOffDays,
            dailyWorkloadLimit: e.dailyWorkloadLimit,
            skillProcessIds: [],
          })),
          dayStatuses: rosterSummary.dayStatuses.map((s) => ({
            employeeId: s.employeeId,
            date: s.date,
            statusCode: s.statusCode,
            isManualOverride: false,
            notes: null,
          })),
          brandAssignments: rosterSummary.brandAssignments.map((a) => ({
            brandProcessId: a.brandProcessId,
            employeeId: a.employeeId,
            date: a.date,
            isReplacement: a.isReplacement,
            isManualOverride: false,
          })),
          brandProcesses: brandProcesses.map((bp) => ({
            id: bp.id,
            brandId: bp.brandId,
            brandName: bp.brand.name,
            brandPodId: bp.brand.podId,
            processId: bp.processId,
            processCode: bp.process.code,
            processName: bp.process.name,
            calendarType: bp.calendarType,
            minStaff: bp.minStaff,
            workloadWeight: bp.workloadWeight,
            isActive: bp.isActive,
            overrides: [],
            assignments: [],
          })),
          holidays: holidays.filter(
            (h) => h.date >= monthStartStr && h.date <= monthEndStr
          ),
        });
        avgFairness = computeTeamFairnessAverage(fairnessScores);
      }

      return {
        connected: true,
        employeeCount,
        podCount,
        brandCount,
        pendingLeaves,
        holidaysCount,
        avgFairness,
        atRiskBrandCount: brandsMissingBackupMap.size,
        atRiskBrands: Array.from(brandsMissingBackupMap.keys()).sort(),
        rosterStatus: rosterSummary?.status ?? null,
        todayGapsCount,
        monthGapsCount,
        ruleIssuesCount,
        backupWarningsCount,
        preferenceNotesCount,
        managerAnalytics,
      };
    });

    return NextResponse.json(body);
  } catch (err) {
    return NextResponse.json(
      {
        connected: false,
        error:
          err instanceof Error
            ? err.message
            : "Database not connected or migrations not applied yet.",
      },
      { status: 200 }
    );
  }
}
