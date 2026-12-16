import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { autoRepairDraftRostersForDates } from "@/lib/scheduler/service";
import { formatDateISO } from "@/lib/validators";
import { invalidateServerCache } from "@/lib/serverCache";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const dateStr = String(body.date ?? "");
    const isOpen = body.isOpen !== undefined ? Boolean(body.isOpen) : true;
    const minStaffOverride =
      body.minStaffOverride !== undefined && body.minStaffOverride !== null && body.minStaffOverride !== ""
        ? Number(body.minStaffOverride)
        : null;
    const reason = body.reason ? String(body.reason).trim() : null;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return jsonError("Override date must be in YYYY-MM-DD format.");
    }

    if (
      minStaffOverride !== null &&
      (!Number.isInteger(minStaffOverride) || minStaffOverride < 0 || minStaffOverride > 20)
    ) {
      return jsonError("Staff override must be between 0 and 20.");
    }

    const date = new Date(`${dateStr}T00:00:00.000Z`);

    const override = await prisma.brandProcessOverride.upsert({
      where: { brandProcessId_date: { brandProcessId: id, date } },
      update: { isOpen, minStaffOverride, reason },
      create: { brandProcessId: id, date, isOpen, minStaffOverride, reason },
    });

    const repairInfo = await autoRepairDraftRostersForDates(
      new Map([[dateStr.slice(0, 7), [dateStr]]]),
      `Day override updated for ${dateStr}`
    );

    invalidateServerCache(["brands", "roster", "overview", "history"]);
    return NextResponse.json({ ...override, repairInfo }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to save day override.");
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(req.url);
    const overrideId = searchParams.get("overrideId");

    if (!overrideId) {
      return jsonError("overrideId query parameter is required.");
    }

    const existing = await prisma.brandProcessOverride.findFirst({
      where: { id: overrideId, brandProcessId: id },
    });
    await prisma.brandProcessOverride.deleteMany({
      where: { id: overrideId, brandProcessId: id },
    });

    if (existing) {
      const dateStr = formatDateISO(existing.date);
      await autoRepairDraftRostersForDates(
        new Map([[dateStr.slice(0, 7), [dateStr]]]),
        `Day override removed for ${dateStr}`
      );
    }
    invalidateServerCache(["brands", "roster", "overview", "history"]);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err, "Failed to delete day override.");
  }
}
