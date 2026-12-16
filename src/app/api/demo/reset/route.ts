import { NextResponse } from "next/server";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { resetAndSeedDemoData } from "@/lib/demoSeed";
import { invalidateServerCache } from "@/lib/serverCache";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    if (process.env.ALLOW_DEMO_RESET !== "true") {
      return jsonError(
        'Reset demo data is disabled in this environment. Set ALLOW_DEMO_RESET="true" in your environment variables to enable it, or run "npm run demo:reset" locally.',
        403
      );
    }

    const body = await req.json().catch(() => ({}));
    if (body?.actorRole !== "Manager") {
      return jsonError("Only managers can reset demo data.", 403);
    }

    const summary = await resetAndSeedDemoData();
    invalidateServerCache(["all"]);
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    return handleApiError(error, "Could not reset demo data.");
  }
}
