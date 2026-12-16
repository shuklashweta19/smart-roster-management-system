import { NextResponse } from "next/server";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { resetAndSeedDemoData } from "@/lib/demoSeed";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    if (body?.actorRole !== "Manager") {
      return jsonError("Only managers can reset demo data.", 403);
    }

    const summary = await resetAndSeedDemoData();
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    return handleApiError(error, "Could not reset demo data.");
  }
}
