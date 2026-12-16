import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { invalidateServerCache } from "@/lib/serverCache";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const code =
      body.code !== undefined ? String(body.code).trim().toUpperCase() : undefined;
    const name = body.name !== undefined ? String(body.name).trim() : undefined;
    const description =
      body.description !== undefined
        ? body.description
          ? String(body.description).trim()
          : null
        : undefined;
    const defaultWorkloadWeight =
      body.defaultWorkloadWeight !== undefined
        ? Number(body.defaultWorkloadWeight)
        : undefined;

    if (code !== undefined && !code) return jsonError("Process code cannot be empty.");
    if (name !== undefined && !name) return jsonError("Process name cannot be empty.");

    const updated = await prisma.process.update({
      where: { id },
      data: { code, name, description, defaultWorkloadWeight },
    });
    invalidateServerCache(["processes"]);
    return NextResponse.json(updated);
  } catch (err) {
    return handleApiError(err, "Failed to update process.");
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await prisma.process.delete({ where: { id } });
    invalidateServerCache(["processes"]);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err, "Failed to delete process.");
  }
}
