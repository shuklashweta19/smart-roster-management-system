import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { autoRepairDraftRostersForDates } from "@/lib/scheduler/service";
import { invalidateServerCache, withServerCache } from "@/lib/serverCache";

export async function GET() {
  try {
    const holidays = await withServerCache("holidays:all", 120_000, async () => {
      return prisma.publicHoliday.findMany({
        orderBy: { date: "asc" },
      });
    });
    return NextResponse.json(holidays);
  } catch (err) {
    return handleApiError(err, "Failed to load public holidays.");
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const dateStr = String(body.date ?? "");
    const name = String(body.name ?? "").trim();
    const isOptional = Boolean(body.isOptional ?? false);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !name) {
      return jsonError("Holiday date (YYYY-MM-DD) and name are required.");
    }

    const created = await prisma.publicHoliday.create({
      data: {
        date: new Date(`${dateStr}T00:00:00.000Z`),
        name,
        isOptional,
      },
    });

    const repairInfo = await autoRepairDraftRostersForDates(
      new Map([[dateStr.slice(0, 7), [dateStr]]]),
      `Public holiday added: ${name} (${dateStr})`
    );

    invalidateServerCache(["holidays", "roster", "history"]);
    return NextResponse.json({ ...created, repairInfo }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to create public holiday.");
  }
}
