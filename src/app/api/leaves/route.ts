import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { canRedeemCompOff, validateDateRange } from "@/lib/validators";
import { invalidateServerCache, withServerCache } from "@/lib/serverCache";
import { LeaveStatus, LeaveType, Prisma } from "@prisma/client";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const employeeId = searchParams.get("employeeId");
    const status = searchParams.get("status") as LeaveStatus | null;
    const limitParam = searchParams.get("limit");
    const offsetParam = searchParams.get("offset");
    const take = limitParam
      ? Math.min(200, Math.max(1, Number(limitParam) || 50))
      : undefined;
    const skip = offsetParam ? Math.max(0, Number(offsetParam) || 0) : undefined;

    const cacheKey = `leaves:${employeeId ?? "all"}:${status ?? "all"}:${take ?? "all"}:${skip ?? 0}`;
    const leaves = await withServerCache(cacheKey, 60_000, async () => {
      const conditions: Prisma.Sql[] = [Prisma.sql`1=1`];
      if (employeeId) {
        conditions.push(Prisma.sql`l."employeeId" = ${employeeId}`);
      }
      if (status) {
        conditions.push(Prisma.sql`l.status::text = ${status}`);
      }
      const whereSql = Prisma.join(conditions, " AND ");
      const limitSql =
        take !== undefined ? Prisma.sql`LIMIT ${take}` : Prisma.empty;
      const offsetSql =
        skip !== undefined ? Prisma.sql`OFFSET ${skip}` : Prisma.empty;

      return prisma.$queryRaw<
        Array<{
          id: string;
          employeeId: string;
          startDate: string;
          endDate: string;
          leaveType: LeaveType;
          status: LeaveStatus;
          reason: string | null;
          createdAt: string;
          employee: {
            id: string;
            name: string;
            pod: { id: string; name: string } | null;
          };
          compOff: {
            id: string;
            earnedDate: string;
            status: string;
          } | null;
        }>
      >`
        SELECT
          l.id,
          l."employeeId",
          to_char(l."startDate", 'YYYY-MM-DD"T"00:00:00.000"Z"') AS "startDate",
          to_char(l."endDate", 'YYYY-MM-DD"T"00:00:00.000"Z"') AS "endDate",
          l."leaveType",
          l.status,
          l.reason,
          to_char(l."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
          json_build_object(
            'id', e.id,
            'name', e.name,
            'pod', CASE WHEN pod.id IS NOT NULL THEN json_build_object('id', pod.id, 'name', pod.name) ELSE NULL END
          ) AS employee,
          CASE
            WHEN co.id IS NOT NULL THEN json_build_object(
              'id', co.id,
              'earnedDate', to_char(co."earnedDate", 'YYYY-MM-DD"T"00:00:00.000"Z"'),
              'status', co.status
            )
            ELSE NULL
          END AS "compOff"
        FROM "LeaveRequest" l
        JOIN "Employee" e ON e.id = l."employeeId"
        LEFT JOIN "Pod" pod ON pod.id = e."podId"
        LEFT JOIN "CompOff" co ON co."usedLeaveRequestId" = l.id
        WHERE ${whereSql}
        ORDER BY l.status ASC, l."startDate" ASC
        ${limitSql} ${offsetSql}
      `;
    });

    return NextResponse.json(leaves);
  } catch (err) {
    return handleApiError(err, "Failed to load leave requests.");
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const employeeId = String(body.employeeId ?? "");
    const startDateStr = String(body.startDate ?? "");
    const endDateStr = String(body.endDate ?? "");
    const leaveType = (body.leaveType ?? "PLANNED") as LeaveType;
    const status = (body.status ?? "PENDING") as LeaveStatus;
    const reason = body.reason ? String(body.reason).trim() : null;
    const compOffId = body.compOffId ? String(body.compOffId) : null;

    if (!employeeId) return jsonError("Employee is required.");

    const dateCheck = validateDateRange(startDateStr, endDateStr);
    if (!dateCheck.valid || !dateCheck.start || !dateCheck.end) {
      return jsonError(dateCheck.error!);
    }

    const start = dateCheck.start;
    const end = dateCheck.end;

    // Prevent overlapping PENDING or APPROVED leave for the same employee
    const overlap = await prisma.leaveRequest.findFirst({
      where: {
        employeeId,
        status: { in: [LeaveStatus.PENDING, LeaveStatus.APPROVED] },
        startDate: { lte: end },
        endDate: { gte: start },
      },
    });
    if (overlap) {
      return jsonError(
        "This employee already has a pending or approved leave overlapping those dates.",
        409
      );
    }

    if (leaveType === LeaveType.COMP_OFF) {
      if (start.getTime() !== end.getTime()) {
        return jsonError("Comp-off leave can only be redeemed for a single day per credit.");
      }
      if (!compOffId) {
        return jsonError("Please select an available comp-off credit to redeem.");
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      let compOffToUse = null;
      if (leaveType === LeaveType.COMP_OFF && compOffId) {
        compOffToUse = await tx.compOff.findUnique({ where: { id: compOffId } });
        if (!compOffToUse || compOffToUse.employeeId !== employeeId) {
          throw new Error("COMP_OFF_NOT_FOUND");
        }
        const check = canRedeemCompOff({
          status: compOffToUse.status,
          usedLeaveRequestId: compOffToUse.usedLeaveRequestId,
          expiresAt: compOffToUse.expiresAt,
          targetDate: start,
        });
        if (!check.valid) {
          throw new Error(`COMP_OFF_INVALID:${check.error}`);
        }
      }

      const leave = await tx.leaveRequest.create({
        data: {
          employeeId,
          startDate: start,
          endDate: end,
          leaveType,
          status,
          reason,
        },
        include: {
          employee: { select: { id: true, name: true, pod: { select: { name: true } } } },
        },
      });

      if (compOffToUse) {
        await tx.compOff.update({
          where: { id: compOffToUse.id },
          data: {
            status: "USED",
            usedDate: start,
            usedLeaveRequestId: leave.id,
          },
        });
      }

      return leave;
    });

    invalidateServerCache(["leaves", "compOffs"]);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "COMP_OFF_NOT_FOUND") {
        return jsonError("Selected comp-off credit was not found for this employee.", 404);
      }
      if (err.message.startsWith("COMP_OFF_INVALID:")) {
        return jsonError(err.message.replace("COMP_OFF_INVALID:", ""));
      }
    }
    return handleApiError(err, "Failed to create leave request.");
  }
}
