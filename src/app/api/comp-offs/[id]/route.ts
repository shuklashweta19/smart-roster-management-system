import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { invalidateServerCache } from "@/lib/serverCache";
import { CompOffStatus } from "@prisma/client";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const status = body.status as CompOffStatus | undefined;

    if (!status) return jsonError("Status is required.");

    const existing = await prisma.compOff.findUnique({ where: { id } });
    if (!existing) return jsonError("Comp-off not found.", 404);
    if (existing.usedLeaveRequestId && status === CompOffStatus.AVAILABLE) {
      return jsonError("Cannot mark a comp-off available while linked to a leave request.");
    }

    const updated = await prisma.compOff.update({
      where: { id },
      data: { status },
    });
    invalidateServerCache(["compOffs", "leaves", "overview"]);
    return NextResponse.json(updated);
  } catch (err) {
    return handleApiError(err, "Failed to update comp-off.");
  }
}
