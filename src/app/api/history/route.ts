import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-utils";
import { withServerCache } from "@/lib/serverCache";
import { Prisma } from "@prisma/client";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const monthKey = searchParams.get("month");
    const paginated = searchParams.get("paginated") === "1";
    const limitParam = Number(searchParams.get("limit") ?? "30");
    const take = Math.min(150, Math.max(1, Number.isFinite(limitParam) ? limitParam : 30));
    const offsetParam = Number(searchParams.get("offset") ?? "0");
    const skip = Math.max(0, Number.isFinite(offsetParam) ? offsetParam : 0);

    const cacheKey = `history:${monthKey ?? "all"}:${paginated ? 1 : 0}:${take}:${skip}`;
    const result = await withServerCache(cacheKey, 60_000, async () => {
      const limit = paginated ? take + 1 : 150;
      const offset = paginated ? skip : 0;
      const whereSql = monthKey
        ? Prisma.sql`WHERE rm."monthKey" = ${monthKey}`
        : Prisma.empty;

      const rows = await prisma.$queryRaw<
        Array<{
          id: string;
          actorRole: string;
          actorName: string;
          actionType: string;
          entityType: string | null;
          summary: string;
          reason: string | null;
          affectedDates: string[];
          hasUndoSnapshot: boolean;
          isUndone: boolean;
          undoneAt: string | null;
          createdAt: string;
          rosterMonth: { monthKey: string; status: string } | null;
        }>
      >`
        SELECT
          ch.id,
          ch."actorRole",
          ch."actorName",
          ch."actionType",
          ch."entityType",
          ch.summary,
          ch.reason,
          ch."affectedDates",
          (ch."beforeSnapshot" IS NOT NULL) AS "hasUndoSnapshot",
          ch."isUndone",
          CASE WHEN ch."undoneAt" IS NOT NULL THEN to_char(ch."undoneAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END AS "undoneAt",
          to_char(ch."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
          CASE WHEN rm.id IS NOT NULL THEN json_build_object('monthKey', rm."monthKey", 'status', rm.status) ELSE NULL END AS "rosterMonth"
        FROM "ChangeHistory" ch
        LEFT JOIN "RosterMonth" rm ON rm.id = ch."rosterMonthId"
        ${whereSql}
        ORDER BY ch."createdAt" DESC
        LIMIT ${limit} OFFSET ${offset}
      `;

      const hasMore = paginated && rows.length > take;
      const entries = paginated ? rows.slice(0, take) : rows;
      return paginated ? { entries, hasMore } : entries;
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err, "Failed to load change history.");
  }
}
