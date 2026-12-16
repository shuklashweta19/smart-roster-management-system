import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-utils";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const monthKey = searchParams.get("month");
    const paginated = searchParams.get("paginated") === "1";
    const limitParam = Number(searchParams.get("limit") ?? "30");
    const take = Math.min(150, Math.max(1, Number.isFinite(limitParam) ? limitParam : 30));
    const offsetParam = Number(searchParams.get("offset") ?? "0");
    const skip = Math.max(0, Number.isFinite(offsetParam) ? offsetParam : 0);

    const rawEntries = await prisma.changeHistory.findMany({
      where: monthKey
        ? { rosterMonth: { monthKey } }
        : undefined,
      orderBy: { createdAt: "desc" },
      take: paginated ? take + 1 : 150,
      skip: paginated ? skip : undefined,
      select: {
        id: true,
        actorRole: true,
        actorName: true,
        actionType: true,
        entityType: true,
        summary: true,
        reason: true,
        affectedDates: true,
        beforeSnapshot: true,
        isUndone: true,
        undoneAt: true,
        createdAt: true,
        rosterMonth: { select: { monthKey: true, status: true } },
      },
    });

    const hasMore = paginated && rawEntries.length > take;
    const sliced = paginated ? rawEntries.slice(0, take) : rawEntries;

    const entries = sliced.map(({ beforeSnapshot, ...rest }) => ({
      ...rest,
      hasUndoSnapshot: beforeSnapshot !== null && beforeSnapshot !== undefined,
    }));

    if (paginated) {
      return NextResponse.json({ entries, hasMore });
    }
    return NextResponse.json(entries);
  } catch (err) {
    return handleApiError(err, "Failed to load change history.");
  }
}
