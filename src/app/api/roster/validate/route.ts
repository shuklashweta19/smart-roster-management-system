import { NextResponse } from "next/server";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { validateAndPersistRoster } from "@/lib/scheduler/service";
import { invalidateServerCache } from "@/lib/serverCache";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const monthKey = String(body.monthKey ?? "");
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      return jsonError("monthKey must be in YYYY-MM format.");
    }

    const result = await validateAndPersistRoster(monthKey);
    if (!result) {
      return jsonError(`No roster exists yet for ${monthKey}. Generate it first.`, 404);
    }
    invalidateServerCache(["roster", "overview", "insights", "history"]);

    return NextResponse.json({
      monthKey,
      conflictCount: result.conflicts.length,
      conflicts: result.conflicts,
    });
  } catch (err) {
    return handleApiError(err, "Failed to validate roster.");
  }
}
