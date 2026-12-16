import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { formatDateISO } from "@/lib/validators";
import { getMonthDates } from "@/lib/scheduler/calendar";
import { loadSchedulerInput } from "@/lib/scheduler/service";
import { rankReplacementCandidates } from "@/lib/scheduler/insights";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const monthKey = searchParams.get("month") ?? "2026-12";
    const brandProcessId = searchParams.get("brandProcessId") ?? "";
    const dateStr = searchParams.get("date") ?? "";

    if (
      !/^\d{4}-\d{2}$/.test(monthKey) ||
      !brandProcessId ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ) {
      return jsonError("month, brandProcessId, and date (YYYY-MM-DD) are required.");
    }

    const [yStr, mStr] = monthKey.split("-");
    const year = Number(yStr);
    const month = Number(mStr);

    const dates = getMonthDates(year, month);
    const [input, roster, bpMeta] = await Promise.all([
      loadSchedulerInput(year, month),
      prisma.rosterMonth.findUnique({
        where: { monthKey },
        select: {
          dayStatuses: {
            select: {
              employeeId: true,
              date: true,
              statusCode: true,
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
      prisma.brandProcess.findUnique({
        where: { id: brandProcessId },
        select: {
          id: true,
          brandId: true,
          processId: true,
          brand: {
            select: {
              id: true,
              name: true,
              contactName: true,
              contactChannel: true,
              handoverTasks: true,
              pendingItems: true,
              notes: true,
            },
          },
          process: { select: { code: true, name: true } },
        },
      }),
    ]);

    if (!roster) {
      return jsonError(`No roster exists for ${monthKey}.`, 404);
    }
    const bpInput = input.brandProcesses.find((b) => b.id === brandProcessId);
    if (!bpInput || !bpMeta) {
      return jsonError("Brand-process not found.", 404);
    }

    const candidates = rankReplacementCandidates({
      brandProcess: bpInput,
      dateStr,
      dates,
      employees: input.employees,
      brandProcesses: input.brandProcesses,
      dayStatuses: roster.dayStatuses.map((s) => ({
        employeeId: s.employeeId,
        date: formatDateISO(s.date),
        statusCode: s.statusCode,
        isManualOverride: false,
        notes: null,
      })),
      brandAssignments: roster.brandAssignments.map((a) => ({
        brandProcessId: a.brandProcessId,
        employeeId: a.employeeId,
        date: formatDateISO(a.date),
        isReplacement: a.isReplacement,
        isManualOverride: a.isManualOverride,
      })),
      leaves: input.leaves,
      holidays: input.holidays,
    });

    return NextResponse.json({
      brandProcess: {
        id: bpMeta.id,
        brandId: bpMeta.brandId,
        processId: bpMeta.processId,
        assignedEmployeeIds: bpInput.assignments.map((a) => a.employeeId),
        brandName: bpMeta.brand.name,
        processCode: bpMeta.process.code,
        processName: bpMeta.process.name,
        handover: {
          brandId: bpMeta.brand.id,
          brandName: bpMeta.brand.name,
          contactName: bpMeta.brand.contactName,
          contactChannel: bpMeta.brand.contactChannel,
          handoverTasks: bpMeta.brand.handoverTasks,
          pendingItems: bpMeta.brand.pendingItems,
          notes: bpMeta.brand.notes,
        },
      },
      date: dateStr,
      candidates,
    });
  } catch (err) {
    return handleApiError(err, "Failed to compute ranked replacement suggestions.");
  }
}
