import { NextResponse } from "next/server";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { generateAndPersistRoster } from "@/lib/scheduler/service";
import { invalidateServerCache } from "@/lib/serverCache";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const actorRole = String(body.actorRole ?? "Manager");
    if (actorRole !== "Manager") {
      return jsonError("Only a Manager can generate or overwrite a roster.", 403);
    }

    const year = Number(body.year ?? 2026);
    const month = Number(body.month ?? 12);

    if (!Number.isInteger(year) || year < 2020 || year > 2035) {
      return jsonError("Year must be between 2020 and 2035.");
    }
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      return jsonError("Month must be between 1 and 12.");
    }

    const { rosterMonth, plan } = await generateAndPersistRoster(year, month);
    invalidateServerCache(["roster", "overview", "insights", "history", "compOffs"]);

    return NextResponse.json({
      monthKey: plan.monthKey,
      rosterMonthId: rosterMonth.id,
      status: rosterMonth.status,
      daysCount: plan.dates.length,
      dayStatusCount: plan.dayStatuses.length,
      brandAssignmentCount: plan.brandAssignments.length,
      earnedCompOffCount: plan.earnedCompOffs.length,
      conflictCount: plan.conflicts.length,
      conflicts: plan.conflicts,
    });
  } catch (err) {
    if (err instanceof Error && err.message === "ROSTER_PUBLISHED") {
      return jsonError(
        "This roster is currently PUBLISHED and locked. Move it back to DRAFT before regenerating.",
        409
      );
    }
    return handleApiError(err, "Failed to generate monthly roster.");
  }
}
