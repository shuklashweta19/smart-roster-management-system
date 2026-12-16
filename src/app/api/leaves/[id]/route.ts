import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import {
  autoRepairDraftRostersForDates,
  groupDateRangeByMonth,
} from "@/lib/scheduler/service";
import { invalidateServerCache } from "@/lib/serverCache";
import { LeaveStatus } from "@prisma/client";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const status = body.status as LeaveStatus | undefined;

    if (!status) {
      return jsonError("New leave status is required.");
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.leaveRequest.findUnique({
        where: { id },
        include: { compOff: true },
      });
      if (!existing) throw new Error("NOT_FOUND");

      const leave = await tx.leaveRequest.update({
        where: { id },
        data: { status },
      });

      // If a COMP_OFF leave is rejected or cancelled, release the linked comp-off credit
      if (
        existing.compOff &&
        (status === LeaveStatus.REJECTED || status === LeaveStatus.CANCELLED)
      ) {
        const now = new Date();
        const nextStatus =
          existing.compOff.expiresAt < now ? "EXPIRED" : "AVAILABLE";
        await tx.compOff.update({
          where: { id: existing.compOff.id },
          data: {
            status: nextStatus,
            usedDate: null,
            usedLeaveRequestId: null,
          },
        });
      }

      return { leave, prevStatus: existing.status };
    });

    let repairInfo = null;
    if (
      updated.leave.status === LeaveStatus.APPROVED ||
      updated.prevStatus === LeaveStatus.APPROVED
    ) {
      const datesByMonth = groupDateRangeByMonth(
        updated.leave.startDate,
        updated.leave.endDate
      );
      repairInfo = await autoRepairDraftRostersForDates(
        datesByMonth,
        `Leave request ${updated.leave.status.toLowerCase()} (${updated.leave.startDate.toISOString().slice(0, 10)} to ${updated.leave.endDate.toISOString().slice(0, 10)})`
      );
    }

    invalidateServerCache(["leaves", "compOffs", "roster", "overview", "history"]);
    return NextResponse.json({ ...updated.leave, repairInfo });
  } catch (err) {
    if (err instanceof Error && err.message === "NOT_FOUND") {
      return jsonError("Leave request not found.", 404);
    }
    return handleApiError(err, "Failed to update leave request.");
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await prisma.$transaction(async (tx) => {
      const existing = await tx.leaveRequest.findUnique({
        where: { id },
        include: { compOff: true },
      });
      if (!existing) return;
      if (existing.compOff) {
        const now = new Date();
        await tx.compOff.update({
          where: { id: existing.compOff.id },
          data: {
            status: existing.compOff.expiresAt < now ? "EXPIRED" : "AVAILABLE",
            usedDate: null,
            usedLeaveRequestId: null,
          },
        });
      }
      await tx.leaveRequest.delete({ where: { id } });
    });
    invalidateServerCache(["leaves", "compOffs"]);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err, "Failed to delete leave request.");
  }
}
