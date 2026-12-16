import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { invalidateServerCache } from "@/lib/serverCache";
import { RosterStatus } from "@prisma/client";

export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const actorRole = String(body.actorRole ?? "Manager");
    const actorName = String(body.actorName ?? "Operations Manager");
    const monthKey = String(body.monthKey ?? "");
    const status = body.status as RosterStatus | undefined;
    const reason = String(body.reason ?? "").trim();

    if (actorRole !== "Manager") {
      return jsonError("Only a Manager can publish or reopen a roster.", 403);
    }
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      return jsonError("monthKey must be in YYYY-MM format.");
    }
    if (status !== "DRAFT" && status !== "PUBLISHED") {
      return jsonError("Status must be DRAFT or PUBLISHED.");
    }

    const existing = await prisma.rosterMonth.findUnique({ where: { monthKey } });
    if (!existing) {
      return jsonError(`Roster for ${monthKey} was not found.`, 404);
    }
    if (existing.status === status) {
      return NextResponse.json(existing);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.rosterMonth.update({
        where: { id: existing.id },
        data: {
          status,
          publishedAt: status === "PUBLISHED" ? new Date() : null,
        },
      });

      await tx.changeHistory.create({
        data: {
          rosterMonthId: existing.id,
          actorRole,
          actorName,
          actionType: status === "PUBLISHED" ? "PUBLISH_ROSTER" : "REOPEN_DRAFT",
          entityType: "RosterMonth",
          summary:
            status === "PUBLISHED"
              ? `Published ${monthKey} roster (locked for edits).`
              : `Moved ${monthKey} roster back to DRAFT for editing.`,
          reason:
            reason ||
            (status === "PUBLISHED"
              ? "Manager finalized monthly schedule"
              : "Manager reopened draft to make updates"),
          beforeSnapshot: { status: existing.status },
          afterSnapshot: { status },
        },
      });

      return next;
    });

    invalidateServerCache(["roster", "overview", "history"]);
    return NextResponse.json(updated);
  } catch (err) {
    return handleApiError(err, "Failed to update roster status.");
  }
}
