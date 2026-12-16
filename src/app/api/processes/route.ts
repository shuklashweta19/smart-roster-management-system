import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { invalidateServerCache, withServerCache } from "@/lib/serverCache";

export async function GET() {
  try {
    const processes = await withServerCache("processes:all", 180_000, async () => {
      return prisma.process.findMany({
        orderBy: { code: "asc" },
        include: {
          _count: { select: { brandProcesses: true, employeeSkills: true } },
        },
      });
    });
    return NextResponse.json(processes);
  } catch (err) {
    return handleApiError(err, "Failed to load processes.");
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const code = String(body.code ?? "").trim().toUpperCase();
    const name = String(body.name ?? "").trim();
    const description = body.description ? String(body.description).trim() : null;
    const defaultWorkloadWeight = Number(body.defaultWorkloadWeight ?? 1);

    if (!code || !name) {
      return jsonError("Process code and name are required.");
    }
    if (!Number.isInteger(defaultWorkloadWeight) || defaultWorkloadWeight < 1 || defaultWorkloadWeight > 5) {
      return jsonError("Default workload weight must be between 1 and 5.");
    }

    const created = await prisma.process.create({
      data: { code, name, description, defaultWorkloadWeight },
    });
    invalidateServerCache(["processes"]);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to create process.");
  }
}
