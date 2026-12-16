import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { validatePodLeadCandidate } from "@/lib/validators";
import { invalidateServerCache } from "@/lib/serverCache";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const name = body.name !== undefined ? String(body.name).trim() : undefined;
    const description =
      body.description !== undefined
        ? body.description
          ? String(body.description).trim()
          : null
        : undefined;
    const leadId =
      body.leadId !== undefined ? (body.leadId ? String(body.leadId) : null) : undefined;

    if (name !== undefined && !name) {
      return jsonError("Pod name cannot be empty.");
    }

    if (leadId) {
      const candidate = await prisma.employee.findUnique({
        where: { id: leadId },
        include: { ledPod: { select: { id: true } } },
      });
      if (!candidate) return jsonError("Selected Pod Lead does not exist.", 404);
      const check = validatePodLeadCandidate({
        employeeActive: candidate.isActive,
        employeePodId: candidate.podId,
        targetPodId: id,
        alreadyLeadingPodId: candidate.ledPod?.id ?? null,
      });
      if (!check.valid) return jsonError(check.error!);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existingPod = await tx.pod.findUnique({ where: { id } });
      if (!existingPod) {
        throw new Error("POD_NOT_FOUND");
      }

      if (
        leadId !== undefined &&
        existingPod.leadId &&
        existingPod.leadId !== leadId
      ) {
        await tx.employee.updateMany({
          where: { id: existingPod.leadId, roleTitle: "Pod Lead" },
          data: { roleTitle: "Operations Specialist" },
        });
      }

      const pod = await tx.pod.update({
        where: { id },
        data: { name, description, leadId },
      });
      if (leadId) {
        await tx.employee.update({
          where: { id: leadId },
          data: { podId: id, roleTitle: "Pod Lead" },
        });
      }
      return pod;
    });

    invalidateServerCache(["pods", "employees", "brands", "overview", "roster"]);
    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof Error && err.message === "POD_NOT_FOUND") {
      return jsonError("Pod not found.", 404);
    }
    return handleApiError(err, "Failed to update pod.");
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await prisma.$transaction(async (tx) => {
      const existingPod = await tx.pod.findUnique({ where: { id } });
      if (existingPod?.leadId) {
        await tx.employee.updateMany({
          where: { id: existingPod.leadId, roleTitle: "Pod Lead" },
          data: { roleTitle: "Operations Specialist" },
        });
      }
      await tx.pod.delete({ where: { id } });
    });
    invalidateServerCache(["pods", "employees", "brands", "overview", "roster"]);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err, "Failed to delete pod.");
  }
}
