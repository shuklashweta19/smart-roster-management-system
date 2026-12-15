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
      return NextResponse.json({ employees: [], brands: [], tasks: [] });
    }

    const [employees, brands, tasks] = await Promise.all([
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
                        tasks: {
                          some: {
                            assignments: { some: { employeeId } },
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
        },
      }),
      prisma.task.findMany({
        where: {
          AND: [
            {
              OR: [
                { title: { contains: q, mode: "insensitive" } },
                { description: { contains: q, mode: "insensitive" } },
                { brand: { name: { contains: q, mode: "insensitive" } } },
              ],
            },
            ...(role === "Employee" && employeeId
              ? [{ assignments: { some: { employeeId } } }]
              : []),
          ],
        },
        take: 6,
        select: {
          id: true,
          title: true,
          priority: true,
          status: true,
          brand: { select: { name: true } },
        },
      }),
    ]);

    return NextResponse.json({ employees, brands, tasks });
  } catch (err) {
    return handleApiError(err, "Search failed.");
  }
}
