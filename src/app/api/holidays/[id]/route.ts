import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-utils";
import { autoRepairDraftRostersForDates } from "@/lib/scheduler/service";
import { formatDateISO } from "@/lib/validators";
import { invalidateServerCache } from "@/lib/serverCache";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await prisma.publicHoliday.findUnique({ where: { id } });
    await prisma.publicHoliday.delete({ where: { id } });
    if (existing) {
      const dateStr = formatDateISO(existing.date);
      await autoRepairDraftRostersForDates(
        new Map([[dateStr.slice(0, 7), [dateStr]]]),
        `Public holiday removed: ${existing.name} (${dateStr})`
      );
    }
    invalidateServerCache(["holidays", "roster", "history"]);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err, "Failed to delete public holiday.");
  }
}
