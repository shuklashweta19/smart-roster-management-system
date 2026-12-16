import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { invalidateServerCache, withServerCache } from "@/lib/serverCache";
import { CompOffStatus } from "@prisma/client";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const employeeId = searchParams.get("employeeId");
    const todayIso = new Date().toISOString().slice(0, 10);

    const compOffs = await withServerCache(
      `compOffs:${employeeId ?? "all"}:${todayIso}`,
      60_000,
      async () => {
        // Auto-expire any AVAILABLE comp-offs whose expiry date has passed
        const today = new Date(`${todayIso}T00:00:00.000Z`);
        await prisma.compOff.updateMany({
          where: {
            status: CompOffStatus.AVAILABLE,
            expiresAt: { lt: today },
          },
          data: { status: CompOffStatus.EXPIRED },
        });

        return prisma.compOff.findMany({
          where: employeeId ? { employeeId } : undefined,
          orderBy: [{ status: "asc" }, { earnedDate: "desc" }],
          include: {
            employee: { select: { id: true, name: true, email: true } },
            usedLeaveRequest: { select: { id: true, startDate: true, status: true } },
          },
        });
      }
    );
    return NextResponse.json(compOffs);
  } catch (err) {
    return handleApiError(err, "Failed to load comp-offs.");
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const employeeId = String(body.employeeId ?? "");
    const earnedDateStr = String(body.earnedDate ?? "");
    const reason = String(body.reason ?? "").trim();

    if (!employeeId || !/^\d{4}-\d{2}-\d{2}$/.test(earnedDateStr) || !reason) {
      return jsonError("Employee, earned date (YYYY-MM-DD), and reason are required.");
    }

    const earnedDate = new Date(`${earnedDateStr}T00:00:00.000Z`);
    const expiresAt = new Date(earnedDate);
    expiresAt.setUTCDate(expiresAt.getUTCDate() + 90);

    const existing = await prisma.compOff.findUnique({
      where: { employeeId_earnedDate: { employeeId, earnedDate } },
    });
    if (existing) {
      return jsonError(
        "A comp-off credit has already been earned by this employee on that date.",
        409
      );
    }

    const created = await prisma.compOff.create({
      data: {
        employeeId,
        earnedDate,
        expiresAt,
        reason,
        status: CompOffStatus.AVAILABLE,
      },
      include: { employee: { select: { id: true, name: true } } },
    });

    invalidateServerCache(["compOffs"]);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to record comp-off.");
  }
}
