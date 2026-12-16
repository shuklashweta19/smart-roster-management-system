import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { formatDateISO } from "@/lib/validators";
import { getMonthDates } from "@/lib/scheduler/calendar";
import { loadSchedulerInput } from "@/lib/scheduler/service";
import { withServerCache } from "@/lib/serverCache";
import {
  computeBrandRiskReport,
  computeFairnessScores,
} from "@/lib/scheduler/insights";
import { CalendarType, DayStatusCode, WeeklyOffMode } from "@prisma/client";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const monthKey = searchParams.get("month") ?? "2026-12";
    const includeMode = searchParams.get("include") ?? "all";
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      return jsonError("month must be in YYYY-MM format.");
    }

    const [yStr, mStr] = monthKey.split("-");
    const year = Number(yStr);
    const month = Number(mStr);
    const dates = getMonthDates(year, month);

    if (includeMode === "fairnessOnly") {
      const payload = await withServerCache(
        `insights:fairness:${monthKey}`,
        60_000,
        async () => {
          const monthStartStr = dates[0];
          const monthEndStr = dates[dates.length - 1];

          const rows = await prisma.$queryRaw<
            Array<{
              payload: {
                rosterExists: boolean;
                employees: Array<{
                  id: string;
                  name: string;
                  podId: string | null;
                  isActive: boolean;
                  weeklyOffMode: WeeklyOffMode;
                  weeklyOffCount: number;
                  preferredOffDays: number[];
                  dailyWorkloadLimit: number;
                }>;
                brandProcesses: Array<{
                  id: string;
                  brandId: string;
                  brandName: string;
                  brandPodId: string | null;
                  processId: string;
                  processCode: string;
                  processName: string;
                  calendarType: CalendarType;
                  minStaff: number;
                  workloadWeight: number;
                  isActive: boolean;
                }>;
                holidays: Array<{ date: string; name: string; isOptional: boolean }>;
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
              };
            }>
          >`
            WITH rm AS (
              SELECT id FROM "RosterMonth" WHERE "monthKey" = ${monthKey} LIMIT 1
            )
            SELECT json_build_object(
              'rosterExists', EXISTS(SELECT 1 FROM rm),
              'employees', COALESCE((
                SELECT json_agg(json_build_object(
                  'id', e.id,
                  'name', e.name,
                  'podId', e."podId",
                  'isActive', e."isActive",
                  'weeklyOffMode', e."weeklyOffMode",
                  'weeklyOffCount', e."weeklyOffCount",
                  'preferredOffDays', e."preferredOffDays",
                  'dailyWorkloadLimit', e."dailyWorkloadLimit"
                ) ORDER BY e.name ASC)
                FROM "Employee" e
                WHERE e."isActive" = true
              ), '[]'::json),
              'brandProcesses', COALESCE((
                SELECT json_agg(json_build_object(
                  'id', bp.id,
                  'brandId', bp."brandId",
                  'brandName', b.name,
                  'brandPodId', b."podId",
                  'processId', bp."processId",
                  'processCode', pr.code,
                  'processName', pr.name,
                  'calendarType', bp."calendarType",
                  'minStaff', bp."minStaff",
                  'workloadWeight', bp."workloadWeight",
                  'isActive', bp."isActive"
                ))
                FROM "BrandProcess" bp
                JOIN "Brand" b ON b.id = bp."brandId"
                JOIN "Process" pr ON pr.id = bp."processId"
                WHERE bp."isActive" = true AND b."isActive" = true
              ), '[]'::json),
              'holidays', COALESCE((
                SELECT json_agg(json_build_object(
                  'date', to_char(h.date, 'YYYY-MM-DD'),
                  'name', h.name,
                  'isOptional', h."isOptional"
                ))
                FROM "PublicHoliday" h
                WHERE h.date >= ${monthStartStr}::date AND h.date <= ${monthEndStr}::date
              ), '[]'::json),
              'dayStatuses', COALESCE((
                SELECT json_agg(json_build_object(
                  'employeeId', ds."employeeId",
                  'date', to_char(ds.date, 'YYYY-MM-DD'),
                  'statusCode', ds."statusCode"
                ))
                FROM "RosterDayStatus" ds
                JOIN rm ON ds."rosterMonthId" = rm.id
              ), '[]'::json),
              'brandAssignments', COALESCE((
                SELECT json_agg(json_build_object(
                  'brandProcessId', rba."brandProcessId",
                  'employeeId', rba."employeeId",
                  'date', to_char(rba.date, 'YYYY-MM-DD'),
                  'isReplacement', rba."isReplacement"
                ))
                FROM "RosterBrandAssignment" rba
                JOIN rm ON rba."rosterMonthId" = rm.id
              ), '[]'::json)
            ) AS payload
          `;

          const data = rows[0]?.payload;
          const fairnessScores =
            data && data.rosterExists
              ? computeFairnessScores({
                  dates,
                  employees: data.employees.map((e) => ({
                    ...e,
                    skillProcessIds: [],
                  })),
                  dayStatuses: data.dayStatuses.map((s) => ({
                    ...s,
                    isManualOverride: false,
                    notes: null,
                  })),
                  brandAssignments: data.brandAssignments.map((a) => ({
                    ...a,
                    isManualOverride: false,
                  })),
                  brandProcesses: data.brandProcesses.map((bp) => ({
                    ...bp,
                    overrides: [],
                    assignments: [],
                  })),
                  holidays: data.holidays,
                })
              : [];

          return {
            monthKey,
            rosterExists: Boolean(data?.rosterExists),
            brandRisks: [],
            fairnessScores,
          };
        }
      );

      return NextResponse.json(payload);
    }

    const fullPayload = await withServerCache(
      `insights:full:${monthKey}`,
      60_000,
      async () => {
        const [input, roster] = await Promise.all([
          loadSchedulerInput(year, month),
          prisma.rosterMonth.findUnique({
            where: { monthKey },
            select: {
              dayStatuses: {
                select: {
                  employeeId: true,
                  date: true,
                  statusCode: true,
                  isManualOverride: true,
                  notes: true,
                },
              },
              brandAssignments: {
                select: {
                  brandProcessId: true,
                  employeeId: true,
                  date: true,
                  isReplacement: true,
                  isManualOverride: true,
                },
              },
            },
          }),
        ]);

        const brandRisks = computeBrandRiskReport(
          input.brandProcesses,
          input.employees,
          input.leaves
        );

        const fairnessScores = roster
          ? computeFairnessScores({
              dates,
              employees: input.employees,
              dayStatuses: roster.dayStatuses.map((s) => ({
                employeeId: s.employeeId,
                date: formatDateISO(s.date),
                statusCode: s.statusCode,
                isManualOverride: s.isManualOverride,
                notes: s.notes,
              })),
              brandAssignments: roster.brandAssignments.map((a) => ({
                brandProcessId: a.brandProcessId,
                employeeId: a.employeeId,
                date: formatDateISO(a.date),
                isReplacement: a.isReplacement,
                isManualOverride: a.isManualOverride,
              })),
              brandProcesses: input.brandProcesses,
              holidays: input.holidays,
            })
          : [];

        return {
          monthKey,
          rosterExists: Boolean(roster),
          brandRisks,
          fairnessScores,
        };
      }
    );

    return NextResponse.json(fullPayload);
  } catch (err) {
    return handleApiError(err, "Failed to compute roster insights.");
  }
}
