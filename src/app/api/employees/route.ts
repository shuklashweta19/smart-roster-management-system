import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { validateWeeklyOffPattern } from "@/lib/validators";
import { computeEmployeeBandwidth } from "@/lib/workforce";
import { SkillProficiency, WeeklyOffMode } from "@prisma/client";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const minimal = searchParams.get("minimal") === "1";

    if (minimal) {
      const minimalEmployees = await prisma.employee.findMany({
        orderBy: [{ pod: { name: "asc" } }, { employeeCode: "asc" }, { name: "asc" }],
        select: {
          id: true,
          employeeCode: true,
          name: true,
          roleTitle: true,
          isActive: true,
          pod: { select: { name: true } },
        },
      });
      return NextResponse.json(minimalEmployees);
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const todayDate = new Date(`${todayIso}T00:00:00.000Z`);

    const [employees, approvedLeavesToday] = await Promise.all([
      prisma.employee.findMany({
        orderBy: [{ pod: { name: "asc" } }, { employeeCode: "asc" }, { name: "asc" }],
        include: {
          pod: { select: { id: true, name: true, leadId: true } },
          ledPod: { select: { id: true, name: true } },
          skills: {
            include: {
              process: { select: { id: true, code: true, name: true } },
            },
          },
          assignments: {
            include: {
              brandProcess: {
                select: {
                  id: true,
                  isActive: true,
                  workloadWeight: true,
                  brand: { select: { id: true, name: true, isActive: true } },
                  process: { select: { id: true, code: true, name: true } },
                },
              },
            },
          },
        },
      }),
      prisma.leaveRequest.findMany({
        where: {
          status: "APPROVED",
          startDate: { lte: todayDate },
          endDate: { gte: todayDate },
        },
        select: { employeeId: true },
      }),
    ]);

    const onLeaveSet = new Set(approvedLeavesToday.map((l) => l.employeeId));

    const enriched = employees.map((emp) => {
      const activeWorkload = emp.assignments
        .filter(
          (a) =>
            a.assignmentType === "PRIMARY" &&
            a.brandProcess.isActive &&
            a.brandProcess.brand.isActive
        )
        .reduce((sum, a) => sum + a.brandProcess.workloadWeight, 0);

      const backupCount = emp.assignments.filter(
        (a) =>
          a.assignmentType === "BACKUP" &&
          a.brandProcess.isActive &&
          a.brandProcess.brand.isActive
      ).length;

      const bandwidth = {
        ...computeEmployeeBandwidth({
          isActive: emp.isActive,
          onApprovedLeave: onLeaveSet.has(emp.id),
          activeWorkload,
          dailyWorkloadLimit: emp.dailyWorkloadLimit,
        }),
        backupCount,
      };

      return {
        ...emp,
        bandwidth,
      };
    });

    return NextResponse.json(enriched);
  } catch (err) {
    return handleApiError(err, "Failed to load employees.");
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const phone = body.phone ? String(body.phone).trim() : null;
    const roleTitle = String(body.roleTitle ?? "Operations Specialist").trim();
    const podId = body.podId ? String(body.podId) : null;
    const isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;
    const weeklyOffMode = (body.weeklyOffMode ?? "PREFERRED") as WeeklyOffMode;
    const weeklyOffCount = Number(body.weeklyOffCount ?? 1);
    const preferredOffDays = Array.isArray(body.preferredOffDays)
      ? body.preferredOffDays.map(Number)
      : [0];
    const dailyWorkloadLimit = Number(body.dailyWorkloadLimit ?? 5);
    const availabilityNotes = body.availabilityNotes
      ? String(body.availabilityNotes).trim()
      : null;
    const joiningDate = body.joiningDate
      ? new Date(`${String(body.joiningDate)}T00:00:00.000Z`)
      : new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
    const skills: Array<{ processId: string; proficiency?: SkillProficiency }> =
      Array.isArray(body.skills) ? body.skills : [];

    if (!name || !email) {
      return jsonError("Name and email are required.");
    }
    if (!Number.isInteger(dailyWorkloadLimit) || dailyWorkloadLimit < 1 || dailyWorkloadLimit > 20) {
      return jsonError("Daily workload limit must be an integer between 1 and 20.");
    }

    const patternCheck = validateWeeklyOffPattern(
      weeklyOffMode,
      weeklyOffCount,
      preferredOffDays
    );
    if (!patternCheck.valid) {
      return jsonError(patternCheck.error!);
    }

    let employeeCode = body.employeeCode ? String(body.employeeCode).trim() : null;
    if (!employeeCode) {
      const total = await prisma.employee.count();
      employeeCode = `EMP-${String(total + 1).padStart(3, "0")}`;
    }

    // Deduplicate skills by processId
    const skillMap = new Map<string, SkillProficiency>();
    for (const s of skills) {
      if (s.processId) {
        skillMap.set(s.processId, s.proficiency ?? SkillProficiency.TRAINED);
      }
    }

    const employee = await prisma.employee.create({
      data: {
        employeeCode,
        name,
        email,
        phone,
        roleTitle,
        joiningDate,
        podId,
        isActive,
        weeklyOffMode,
        weeklyOffCount,
        preferredOffDays: patternCheck.normalizedDays,
        dailyWorkloadLimit,
        availabilityNotes,
        skills: {
          create: Array.from(skillMap.entries()).map(([processId, proficiency]) => ({
            processId,
            proficiency,
          })),
        },
      },
      include: {
        pod: { select: { id: true, name: true } },
        skills: { include: { process: true } },
      },
    });

    return NextResponse.json(employee, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to create employee.");
  }
}
