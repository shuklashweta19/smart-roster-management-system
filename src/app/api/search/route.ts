import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-utils";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") ?? "").trim();
    const role = searchParams.get("role") ?? "Manager";
    const employeeId = searchParams.get("employeeId");

    if (!q) {
      return NextResponse.json({ employees: [], brands: [] });
    }

    const [employees, brands] = await Promise.all([
      role === "Manager"
        ? prisma.employee.findMany({
            where: {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { employeeCode: { contains: q, mode: "insensitive" } },
                { roleTitle: { contains: q, mode: "insensitive" } },
                { pod: { name: { contains: q, mode: "insensitive" } } },
              ],
            },
            take: 6,
            select: {
              id: true,
              employeeCode: true,
              name: true,
              roleTitle: true,
              pod: { select: { name: true } },
            },
          })
        : Promise.resolve([]),
      prisma.brand.findMany({
        where: {
          AND: [
            {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { websiteUrl: { contains: q, mode: "insensitive" } },
              ],
            },
            ...(role === "Employee" && employeeId
              ? [
                  {
                    OR: [
                      {
                        brandProcesses: {
                          some: {
                            isActive: true,
                            assignments: { some: { employeeId } },
                          },
                        },
                      },
                      {
                        brandProcesses: {
                          some: {
                            rosterAssignments: { some: { employeeId } },
                          },
                        },
                      },
                    ],
                  },
                ]
              : []),
          ],
        },
        take: 6,
        select: {
          id: true,
          name: true,
          websiteUrl: true,
          pod: { select: { name: true } },
          brandProcesses: {
            where: { isActive: true },
            select: {
              id: true,
              assignments: {
                where: { assignmentType: "BACKUP" },
                orderBy: { priority: "asc" },
                select: {
                  employeeId: true,
                  employee: { select: { name: true } },
                },
              },
            },
          },
        },
      }),
    ]);

    const formattedBrands = brands.map((b) => {
      const activeProcesses = b.brandProcesses.length;
      const backedProcesses = b.brandProcesses.filter(
        (bp) => bp.assignments.length > 0
      ).length;
      const backupMap = new Map<string, string>();
      for (const bp of b.brandProcesses) {
        for (const a of bp.assignments) {
          backupMap.set(a.employeeId, a.employee.name);
        }
      }
      return {
        id: b.id,
        name: b.name,
        websiteUrl: b.websiteUrl,
        pod: b.pod,
        activeProcesses,
        backedProcesses,
        backupNames: Array.from(backupMap.values()),
      };
    });

    return NextResponse.json({ employees, brands: formattedBrands });
  } catch (err) {
    return handleApiError(err, "Search failed.");
  }
}
