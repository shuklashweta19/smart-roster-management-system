import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { invalidateServerCache } from "@/lib/serverCache";
import { CalendarType } from "@prisma/client";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const brandId = String(body.brandId ?? "");
    const processId = String(body.processId ?? "");
    const calendarType = (body.calendarType ?? "DAYS_365") as CalendarType;
    const minStaff = Number(body.minStaff ?? 1);
    const workloadWeight = Number(body.workloadWeight ?? 1);

    if (!brandId || !processId) {
      return jsonError("Brand and process are required.");
    }
    if (!Number.isInteger(minStaff) || minStaff < 1 || minStaff > 10) {
      return jsonError("Minimum staff must be between 1 and 10.");
    }
    if (!Number.isInteger(workloadWeight) || workloadWeight < 1 || workloadWeight > 5) {
      return jsonError("Workload weight must be between 1 and 5.");
    }

    const created = await prisma.brandProcess.create({
      data: { brandId, processId, calendarType, minStaff, workloadWeight },
      include: { process: true, assignments: true, overrides: true },
    });
    invalidateServerCache(["brands", "overview", "roster"]);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to add process to brand.");
  }
}
