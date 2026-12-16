import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { validatePodLeadCandidate } from "@/lib/validators";
import { invalidateServerCache, withServerCache } from "@/lib/serverCache";

export async function GET() {
  try {
    const pods = await withServerCache("pods:all", 120_000, async () => {
      return prisma.pod.findMany({
        orderBy: { name: "asc" },
        include: {
          lead: { select: { id: true, name: true, email: true } },
          _count: { select: { employees: true, brands: true } },
        },
      });
    });
    return NextResponse.json(pods);
  } catch (err) {
    return handleApiError(err, "Failed to load pods.");
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = String(body.name ?? "").trim();
    const description = body.description ? String(body.description).trim() : null;
    const leadId = body.leadId ? String(body.leadId) : null;

    if (!name) {
      return jsonError("Pod name is required.");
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
        targetPodId: "__new__",
        alreadyLeadingPodId: candidate.ledPod?.id ?? null,
      });
      if (!check.valid) return jsonError(check.error!);
    }

    const pod = await prisma.$transaction(async (tx) => {
      const created = await tx.pod.create({
        data: { name, description, leadId },
      });
      if (leadId) {
        await tx.employee.update({
          where: { id: leadId },
          data: { podId: created.id, roleTitle: "Pod Lead" },
        });
      }
      return created;
    });

    invalidateServerCache(["pods", "employees"]);
    return NextResponse.json(pod, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to create pod.");
  }
}
