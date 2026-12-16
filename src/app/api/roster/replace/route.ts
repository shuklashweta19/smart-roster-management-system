import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { formatDateISO } from "@/lib/validators";
import { getMonthDates, groupDatesIntoWeeks } from "@/lib/scheduler/calendar";
import { loadSchedulerInput, validateAndPersistRoster } from "@/lib/scheduler/service";
import { rankReplacementCandidates } from "@/lib/scheduler/insights";
import { invalidateServerCache } from "@/lib/serverCache";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const actorRole = String(body.actorRole ?? "Manager");
    const actorName = String(body.actorName ?? "Operations Manager");
    const monthKey = String(body.monthKey ?? "");
    const brandProcessId = String(body.brandProcessId ?? "");
    const dateStr = String(body.date ?? "");
    const replacementEmployeeId = String(body.replacementEmployeeId ?? "");
    const removeEmployeeId = body.removeEmployeeId
      ? String(body.removeEmployeeId)
      : null;
    const reason = String(
      body.reason ?? "Applied ranked replacement recommendation"
    ).trim();

    if (actorRole !== "Manager") {
      return jsonError("Only a Manager can apply replacement cover.", 403);
    }
    if (
      !/^\d{4}-\d{2}$/.test(monthKey) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dateStr) ||
      !brandProcessId ||
      !replacementEmployeeId
    ) {
      return jsonError("monthKey, date, brandProcessId, and replacementEmployeeId are required.");
    }

    const roster = await prisma.rosterMonth.findUnique({
      where: { monthKey },
      include: { dayStatuses: true, brandAssignments: true },
    });
    if (!roster) return jsonError(`Roster ${monthKey} not found.`, 404);
    if (roster.status === "PUBLISHED") {
      return jsonError(
        "This roster is PUBLISHED. Reopen it as Draft before applying replacements.",
        409
      );
    }

    const [yStr, mStr] = monthKey.split("-");
    const year = Number(yStr);
    const month = Number(mStr);
    const input = await loadSchedulerInput(year, month);
    const bpInput = input.brandProcesses.find((b) => b.id === brandProcessId);
    if (!bpInput) return jsonError("Brand-process not found.", 404);

    const dates = getMonthDates(year, month);
    const dayStatuses = roster.dayStatuses.map((s) => ({
      employeeId: s.employeeId,
      date: formatDateISO(s.date),
      statusCode: s.statusCode,
      isManualOverride: s.isManualOverride,
      notes: s.notes,
    }));
    const brandAssignments = roster.brandAssignments.map((a) => ({
      brandProcessId: a.brandProcessId,
      employeeId: a.employeeId,
      date: formatDateISO(a.date),
      isReplacement: a.isReplacement,
      isManualOverride: a.isManualOverride,
    }));

    const candidates = rankReplacementCandidates({
      brandProcess: bpInput,
      dateStr,
      dates,
      employees: input.employees,
      brandProcesses: input.brandProcesses,
      dayStatuses,
      brandAssignments,
      leaves: input.leaves,
      holidays: input.holidays,
    });

    const chosen = candidates.find((c) => c.employeeId === replacementEmployeeId);
    if (!chosen) {
      return jsonError(
        "Selected employee is not eligible (must be qualified, active, not on leave, within daily workload limit, and preserve a weekly off)."
      );
    }

    // If replacement was on WO on dateStr, find an idle W day in the same week for WO swap
    let swapWoDate: string | null = null;
    if (chosen.requiresWoSwap) {
      const targetWeek =
        groupDatesIntoWeeks(dates).find((w) => w.includes(dateStr)) ?? [];
      const woInWeek = targetWeek.filter((d) =>
        dayStatuses.some(
          (s) =>
            s.employeeId === replacementEmployeeId &&
            s.date === d &&
            s.statusCode === "WO"
        )
      ).length;
      if (woInWeek < 2) {
        swapWoDate =
          targetWeek.find((d) => {
            if (d === dateStr) return false;
            const st = dayStatuses.find(
              (s) => s.employeeId === replacementEmployeeId && s.date === d
            );
            const hasWork = brandAssignments.some(
              (a) => a.employeeId === replacementEmployeeId && a.date === d
            );
            return st?.statusCode === "W" && !hasWork;
          }) ?? null;
      }
    }

    const affectedDates = swapWoDate ? [dateStr, swapWoDate] : [dateStr];

    await prisma.$transaction(async (tx) => {
      const dateObj = new Date(`${dateStr}T00:00:00.000Z`);
      const affectedDateObjs = affectedDates.map(
        (d) => new Date(`${d}T00:00:00.000Z`)
      );

      const prevDayStatuses = await tx.rosterDayStatus.findMany({
        where: { rosterMonthId: roster.id, date: { in: affectedDateObjs } },
      });
      const prevAssignments = await tx.rosterBrandAssignment.findMany({
        where: { rosterMonthId: roster.id, date: { in: affectedDateObjs } },
      });

      if (removeEmployeeId) {
        await tx.rosterBrandAssignment.deleteMany({
          where: {
            rosterMonthId: roster.id,
            brandProcessId,
            employeeId: removeEmployeeId,
            date: dateObj,
          },
        });
      }

      await tx.rosterDayStatus.upsert({
        where: {
          rosterMonthId_employeeId_date: {
            rosterMonthId: roster.id,
            employeeId: replacementEmployeeId,
            date: dateObj,
          },
        },
        update: { statusCode: "W", isManualOverride: true },
        create: {
          rosterMonthId: roster.id,
          employeeId: replacementEmployeeId,
          date: dateObj,
          statusCode: "W",
          isManualOverride: true,
        },
      });

      if (swapWoDate) {
        const swapObj = new Date(`${swapWoDate}T00:00:00.000Z`);
        await tx.rosterDayStatus.upsert({
          where: {
            rosterMonthId_employeeId_date: {
              rosterMonthId: roster.id,
              employeeId: replacementEmployeeId,
              date: swapObj,
            },
          },
          update: { statusCode: "WO", isManualOverride: true },
          create: {
            rosterMonthId: roster.id,
            employeeId: replacementEmployeeId,
            date: swapObj,
            statusCode: "WO",
            isManualOverride: true,
          },
        });
      }

      await tx.rosterBrandAssignment.create({
        data: {
          rosterMonthId: roster.id,
          brandProcessId,
          employeeId: replacementEmployeeId,
          date: dateObj,
          isReplacement: true,
          isManualOverride: true,
        },
      });

      await tx.changeHistory.create({
        data: {
          rosterMonthId: roster.id,
          actorRole,
          actorName,
          actionType: "APPLY_REPLACEMENT",
          entityType: "RosterDates",
          summary: `Assigned ${chosen.employeeName} to cover ${bpInput.brandName} (${bpInput.processCode}) on ${dateStr}.`,
          reason: `${reason} (${chosen.reasons.join("; ")})`,
          affectedDates,
          beforeSnapshot: {
            affectedDates,
            dayStatuses: prevDayStatuses.map((s) => ({
              employeeId: s.employeeId,
              date: formatDateISO(s.date),
              statusCode: s.statusCode,
              isManualOverride: s.isManualOverride,
              notes: s.notes,
            })),
            assignments: prevAssignments.map((a) => ({
              brandProcessId: a.brandProcessId,
              employeeId: a.employeeId,
              date: formatDateISO(a.date),
              isReplacement: a.isReplacement,
              isManualOverride: a.isManualOverride,
            })),
          },
        },
      });
    });

    const validation = await validateAndPersistRoster(monthKey);
    invalidateServerCache(["roster", "overview", "insights", "history"]);

    return NextResponse.json({
      applied: true,
      replacementEmployeeName: chosen.employeeName,
      totalConflicts: validation?.conflicts.length ?? 0,
    });
  } catch (err) {
    return handleApiError(err, "Failed to apply replacement.");
  }
}
