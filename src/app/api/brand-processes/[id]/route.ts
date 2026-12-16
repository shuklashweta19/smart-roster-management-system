import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { autoRepairAllDraftRosters } from "@/lib/scheduler/service";
import { invalidateServerCache } from "@/lib/serverCache";
import { CalendarType } from "@prisma/client";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();

    const minStaff =
      body.minStaff !== undefined ? Number(body.minStaff) : undefined;
    const workloadWeight =
      body.workloadWeight !== undefined ? Number(body.workloadWeight) : undefined;

    if (minStaff !== undefined && (!Number.isInteger(minStaff) || minStaff < 1 || minStaff > 10)) {
      return jsonError("Minimum staff must be an integer between 1 and 10.");
    }
    if (
      workloadWeight !== undefined &&
      (!Number.isInteger(workloadWeight) || workloadWeight < 1 || workloadWeight > 5)
    ) {
      return jsonError("Workload weight must be an integer between 1 and 5.");
    }

    const updated = await prisma.brandProcess.update({
      where: { id },
      data: {
        calendarType: body.calendarType as CalendarType | undefined,
        minStaff,
        workloadWeight,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : undefined,
      },
    });
    const repairInfo = await autoRepairAllDraftRosters(
      "Brand-process calendar or minimum staff rule updated"
    );

    invalidateServerCache(["brands", "roster", "overview", "history"]);
    return NextResponse.json({ ...updated, repairInfo });
  } catch (err) {
    return handleApiError(err, "Failed to update brand-process configuration.");
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await prisma.brandProcess.delete({ where: { id } });
    invalidateServerCache(["brands", "roster", "overview"]);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err, "Failed to remove process from brand.");
  }
}
