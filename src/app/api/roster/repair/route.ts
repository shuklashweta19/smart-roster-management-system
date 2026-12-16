import { NextResponse } from "next/server";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { repairAndPersistDays } from "@/lib/scheduler/service";
import { invalidateServerCache } from "@/lib/serverCache";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const actorRole = String(body.actorRole ?? "Manager");
    if (actorRole !== "Manager") {
      return jsonError("Only a Manager can run roster repairs.", 403);
    }

    const monthKey = String(body.monthKey ?? "");
    const dates: string[] = Array.isArray(body.dates) ? body.dates.map(String) : [];
    const reason = String(body.reason ?? "Targeted rule/leave repair").trim();

    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      return jsonError("monthKey must be in YYYY-MM format.");
    }
    if (dates.length === 0 || dates.some((d: string) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) {
      return jsonError("Provide at least one valid YYYY-MM-DD date to repair.");
    }

    const result = await repairAndPersistDays(monthKey, dates, reason);
    if (!result) {
      return jsonError(`No roster exists yet for ${monthKey}. Generate it first.`, 404);
    }
    invalidateServerCache(["roster", "overview", "insights", "history"]);

    return NextResponse.json({
      monthKey,
      repairedDates: dates,
      conflictCount: result.repaired.conflicts.length,
      conflicts: result.repaired.conflicts,
    });
  } catch (err) {
    if (err instanceof Error && err.message === "ROSTER_PUBLISHED") {
      return jsonError(
        "This roster is currently PUBLISHED and locked. Move it back to DRAFT before repairing.",
        409
      );
    }
    return handleApiError(err, "Failed to run targeted day repair.");
  }
}
