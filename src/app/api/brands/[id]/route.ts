import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { invalidateServerCache } from "@/lib/serverCache";
import { BrandPriority, BrandWorkStatus } from "@prisma/client";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();

    const name = body.name !== undefined ? String(body.name).trim() : undefined;
    if (name !== undefined && !name) {
      return jsonError("Brand name cannot be empty.");
    }

    const nextManualStatus =
      body.manualStatus !== undefined
        ? body.manualStatus
          ? (String(body.manualStatus) as BrandWorkStatus)
          : null
        : undefined;
    const nextIsActive =
      body.isActive !== undefined
        ? Boolean(body.isActive)
        : nextManualStatus !== undefined && nextManualStatus !== null
          ? nextManualStatus !== "INACTIVE"
          : undefined;

    const updated = await prisma.brand.update({
      where: { id },
      data: {
        name,
        websiteUrl:
          body.websiteUrl !== undefined
            ? body.websiteUrl
              ? String(body.websiteUrl).trim()
              : null
            : undefined,
        description:
          body.description !== undefined
            ? body.description
              ? String(body.description).trim()
              : null
            : undefined,
        manualStatus: nextManualStatus,
        priority:
          body.priority !== undefined
            ? (String(body.priority) as BrandPriority)
            : undefined,
        podId: body.podId !== undefined ? (body.podId ? String(body.podId) : null) : undefined,
        isActive: nextIsActive,
        contactName:
          body.contactName !== undefined
            ? body.contactName
              ? String(body.contactName).trim()
              : null
            : undefined,
        contactChannel:
          body.contactChannel !== undefined
            ? body.contactChannel
              ? String(body.contactChannel).trim()
              : null
            : undefined,
        handoverTasks:
          body.handoverTasks !== undefined
            ? body.handoverTasks
              ? String(body.handoverTasks).trim()
              : null
            : undefined,
        pendingItems:
          body.pendingItems !== undefined
            ? body.pendingItems
              ? String(body.pendingItems).trim()
              : null
            : undefined,
        notes:
          body.notes !== undefined
            ? body.notes
              ? String(body.notes).trim()
              : null
            : undefined,
      },
    });
    invalidateServerCache(["brands", "overview", "roster"]);
    return NextResponse.json(updated);
  } catch (err) {
    return handleApiError(err, "Failed to update brand.");
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await prisma.brand.delete({ where: { id } });
    invalidateServerCache(["brands", "employees", "bandwidth", "overview", "roster", "insights"]);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err, "Failed to delete brand.");
  }
}
