import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonError } from "@/lib/api-utils";
import { validateWeeklyOffPattern } from "@/lib/validators";
import { autoRepairAllDraftRosters } from "@/lib/scheduler/service";
import { invalidateServerCache } from "@/lib/serverCache";
import { SkillProficiency, WeeklyOffMode } from "@prisma/client";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();

    const existing = await prisma.employee.findUnique({
      where: { id },
      include: { ledPod: true },
    });
    if (!existing) {
      return jsonError("Employee not found.", 404);
    }

    const name = body.name !== undefined ? String(body.name).trim() : existing.name;
    const email =
      body.email !== undefined ? String(body.email).trim().toLowerCase() : existing.email;
    const phone =
      body.phone !== undefined ? (body.phone ? String(body.phone).trim() : null) : existing.phone;
    const roleTitle =
      body.roleTitle !== undefined ? String(body.roleTitle).trim() : existing.roleTitle;
    const podId =
      body.podId !== undefined ? (body.podId ? String(body.podId) : null) : existing.podId;
    const isActive =
      body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive;
    const weeklyOffMode = (body.weeklyOffMode ?? existing.weeklyOffMode) as WeeklyOffMode;
    const weeklyOffCount =
      body.weeklyOffCount !== undefined
        ? Number(body.weeklyOffCount)
        : existing.weeklyOffCount;
    const preferredOffDays = Array.isArray(body.preferredOffDays)
      ? body.preferredOffDays.map(Number)
      : existing.preferredOffDays;
    const dailyWorkloadLimit =
      body.dailyWorkloadLimit !== undefined
        ? Number(body.dailyWorkloadLimit)
        : existing.dailyWorkloadLimit;
    const availabilityNotes =
      body.availabilityNotes !== undefined
        ? body.availabilityNotes
          ? String(body.availabilityNotes).trim()
          : null
        : existing.availabilityNotes;

    if (!name || !email) {
      return jsonError("Name and email cannot be empty.");
    }
    if (!Number.isInteger(dailyWorkloadLimit) || dailyWorkloadLimit < 1 || dailyWorkloadLimit > 20) {
      return jsonError("Daily workload limit must be an integer between 1 and 20.");
    }

    // Pod lead integrity validation: cannot deactivate or move a Pod Lead out of their led pod
    if (existing.ledPod) {
      if (!isActive) {
        return jsonError(
          `Cannot mark ${existing.name} inactive while they lead ${existing.ledPod.name}. Reassign the Pod Lead first.`
        );
      }
      if (podId !== existing.ledPod.id) {
        return jsonError(
          `Cannot move ${existing.name} out of ${existing.ledPod.name} while they are its Pod Lead.`
        );
      }
    }

    const patternCheck = validateWeeklyOffPattern(
      weeklyOffMode,
      weeklyOffCount,
      preferredOffDays
    );
    if (!patternCheck.valid) {
      return jsonError(patternCheck.error!);
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (Array.isArray(body.skills)) {
        const skillMap = new Map<string, SkillProficiency>();
        for (const s of body.skills as Array<{
          processId: string;
          proficiency?: SkillProficiency;
        }>) {
          if (s.processId) {
            skillMap.set(s.processId, s.proficiency ?? SkillProficiency.TRAINED);
          }
        }

        // Prevent removing a skill while the employee is actively assigned to that process
        const activeAssignments = await tx.brandProcessAssignment.findMany({
          where: { employeeId: id },
          include: {
            brandProcess: {
              include: {
                brand: { select: { name: true } },
                process: { select: { id: true, code: true } },
              },
            },
          },
        });
        for (const a of activeAssignments) {
          if (!skillMap.has(a.brandProcess.processId)) {
            throw new Error(
              `SKILL_IN_USE:${a.brandProcess.process.code} is still assigned on ${a.brandProcess.brand.name}. Remove that brand assignment first.`
            );
          }
        }

        await tx.employeeProcessSkill.deleteMany({ where: { employeeId: id } });
        if (skillMap.size > 0) {
          await tx.employeeProcessSkill.createMany({
            data: Array.from(skillMap.entries()).map(([processId, proficiency]) => ({
              employeeId: id,
              processId,
              proficiency,
            })),
          });
        }
      }

      return tx.employee.update({
        where: { id },
        data: {
          name,
          email,
          phone,
          roleTitle,
          podId,
          isActive,
          weeklyOffMode,
          weeklyOffCount,
          preferredOffDays: patternCheck.normalizedDays,
          dailyWorkloadLimit,
          availabilityNotes,
        },
        include: {
          pod: { select: { id: true, name: true } },
          skills: { include: { process: true } },
        },
      });
    });

    const repairInfo = await autoRepairAllDraftRosters(
      `Employee availability/rules updated for ${updated.name}`
    );

    invalidateServerCache(["employees", "roster", "overview", "insights", "history"]);
    return NextResponse.json({ ...updated, repairInfo });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("SKILL_IN_USE:")) {
      return jsonError(err.message.replace("SKILL_IN_USE:", ""));
    }
    return handleApiError(err, "Failed to update employee.");
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await prisma.employee.findUnique({
      where: { id },
      include: { ledPod: true },
    });
    if (!existing) {
      return jsonError("Employee not found.", 404);
    }
    if (existing.ledPod) {
      return jsonError(
        `Cannot delete ${existing.name} while they are Pod Lead of ${existing.ledPod.name}. Reassign the Pod Lead first.`
      );
    }
    await prisma.employee.delete({ where: { id } });
    invalidateServerCache(["employees", "pods", "roster", "overview", "insights"]);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err, "Failed to delete employee.");
  }
}
