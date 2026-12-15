import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-utils";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const monthKey = searchParams.get("month");

    const entries = await prisma.changeHistory.findMany({
      where: monthKey
        ? { rosterMonth: { monthKey } }
        : undefined,
      orderBy: { createdAt: "desc" },
      take: 150,
      include: {
        rosterMonth: { select: { monthKey: true, status: true } },
      },
    });

    return NextResponse.json(entries);
  } catch (err) {
    return handleApiError(err, "Failed to load change history.");
  }
}
