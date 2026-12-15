import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { formatDateISO } from "@/lib/validators";
import {
  classifyRosterConflicts,
  computeBrandWorkStatus,
  computeEmployeeBandwidth,
  computeMonthlyAttendanceCounts,
  isTaskOverdue,
} from "@/lib/workforce";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const employeeId = searchParams.get("employeeId");
    const todayIso = new Date().toISOString().slice(0, 10);
    const requestedMonth = searchParams.get("month");
    const todayDate = new Date(`${todayIso}T00:00:00.000Z`);

    const [
      employeeCount,
      totalEmployeeCount,
      podCount,
      brandCount,
      pendingLeaves,
      holidaysCount,
      brandProcesses,
      rosterSummary,
      employeesFull,
      podsFull,
      brandsFull,
      tasksFull,
      approvedLeavesToday,
      attendanceToday,
      recentHistory,
      employeeDetail,
    ] = await Promise.all([
      prisma.employee.count({ where: { isActive: true } }),
      prisma.employee.count(),
      prisma.pod.count(),
      prisma.brand.count({ where: { isActive: true } }),
      prisma.leaveRequest.count({ where: { status: "PENDING" } }),
      prisma.publicHoliday.count(),
      prisma.brandProcess.findMany({
        where: { isActive: true, brand: { isActive: true } },
        include: {
          brand: { select: { id: true, name: true } },
          process: { select: { code: true } },
          assignments: { select: { assignmentType: true } },
        },
      }),
      requestedMonth
        ? prisma.rosterMonth.findUnique({
            where: { monthKey: requestedMonth },
            include: {
              conflicts: true,
            },
          })
        : prisma.rosterMonth.findFirst({
            orderBy: { monthKey: "desc" },
            include: {
              conflicts: true,
            },
          }),
      prisma.employee.findMany({
        orderBy: [{ employeeCode: "asc" }, { name: "asc" }],
        include: {
          pod: { select: { id: true, name: true } },
          assignments: {
            where: { assignmentType: "PRIMARY" },
            include: {
              brandProcess: {
                select: {
                  isActive: true,
                  workloadWeight: true,
                  brand: { select: { isActive: true } },
                },
              },
            },
          },
        },
      }),
      prisma.pod.findMany({
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
      prisma.brand.findMany({
        orderBy: { name: "asc" },
        include: {
          pod: { select: { id: true, name: true } },
          tasks: {
            select: { id: true, status: true, priority: true },
          },
        },
      }),
      prisma.task.findMany({
        orderBy: [{ priority: "asc" }, { deadline: "asc" }],
        include: {
          brand: { select: { id: true, name: true } },
          assignments: {
            include: {
              employee: { select: { id: true, name: true, employeeCode: true } },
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
      prisma.attendanceRecord.findMany({
        where: { date: todayDate },
        select: { employeeId: true, status: true, checkInNote: true },
      }),
      prisma.changeHistory.findMany({
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
      employeeId
        ? prisma.employee.findUnique({
            where: { id: employeeId },
            include: {
              pod: { select: { name: true } },
              assignments: {
                include: {
                  brandProcess: {
                    select: {
                      brand: {
                        select: {
                          id: true,
                          name: true,
                          isActive: true,
                          manualStatus: true,
                          tasks: { select: { status: true } },
                        },
                      },
                      process: { select: { id: true, code: true, name: true } },
                    },
                  },
                },
              },
              leaveRequests: {
                where: { status: { in: ["PENDING", "APPROVED"] } },
                orderBy: { startDate: "asc" },
              },
              compOffs: {
                where: { status: "AVAILABLE" },
              },
              taskAssignments: {
                include: {
                  task: {
                    include: {
                      brand: { select: { id: true, name: true } },
                      process: { select: { code: true, name: true } },
                      progressUpdates: { orderBy: { createdAt: "desc" }, take: 2 },
                    },
                  },
                },
              },
              feedbackReceived: {
                orderBy: [{ feedbackDate: "desc" }, { createdAt: "desc" }],
                take: 6,
                include: {
                  brand: { select: { name: true } },
                  task: { select: { title: true } },
                },
              },
              notifications: {
                where: { recipientRole: "EMPLOYEE" },
                orderBy: { createdAt: "desc" },
                take: 10,
              },
            },
          })
        : Promise.resolve(null),
    ]);

    const brandsMissingBackup = new Set<string>();
    for (const bp of brandProcesses) {
      const hasBackup = bp.assignments.some((a) => a.assignmentType === "BACKUP");
      if (!hasBackup) {
        brandsMissingBackup.add(bp.brand.name);
      }
    }

    const classified = classifyRosterConflicts(rosterSummary?.conflicts ?? []);
    const datedCoverageGaps = [...classified.coverageGaps].sort((a, b) =>
      formatDateISO(a.date).localeCompare(formatDateISO(b.date))
    );
    const ruleWarnings = [...classified.ruleIssues].sort((a, b) =>
      formatDateISO(a.date).localeCompare(formatDateISO(b.date))
    );
    const backupWarningsCount = classified.backupWarnings.length;
    const preferenceNotesCount = classified.preferenceNotes.length;

    const todayGapsCount = datedCoverageGaps.filter(
      (c) => formatDateISO(c.date) === todayIso
    ).length;
    const monthGapsCount = datedCoverageGaps.length;
    const ruleIssuesCount = ruleWarnings.length;
    const totalActiveProcesses = Math.max(1, brandProcesses.length);
    const assignedProcessesCount = brandProcesses.filter((bp) =>
      bp.assignments.some((a) => a.assignmentType === "PRIMARY")
    ).length;

    const rosterDaysInMonth = rosterSummary
      ? new Date(Date.UTC(rosterSummary.year, rosterSummary.month, 0)).getUTCDate()
      : 30;
    const totalMonthlySlots = Math.max(1, rosterDaysInMonth * totalActiveProcesses);
    const coveragePercent = rosterSummary
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(((totalMonthlySlots - monthGapsCount) / totalMonthlySlots) * 100)
          )
        )
      : Math.round((assignedProcessesCount / totalActiveProcesses) * 100);

    // Bandwidth & Availability analytics across real DB rows
    const onLeaveTodaySet = new Set(approvedLeavesToday.map((l) => l.employeeId));
    const empBandwidthList = employeesFull.map((emp) => {
      const activeWorkload = emp.assignments
        .filter((a) => a.brandProcess.isActive && a.brandProcess.brand.isActive)
        .reduce((sum, a) => sum + a.brandProcess.workloadWeight, 0);
      const bw = computeEmployeeBandwidth({
        isActive: emp.isActive,
        onApprovedLeave: onLeaveTodaySet.has(emp.id),
        activeWorkload,
        dailyWorkloadLimit: emp.dailyWorkloadLimit,
      });
      return { emp, bw };
    });

    const availableBandwidthCount = empBandwidthList.filter(
      (x) =>
        x.bw.availabilityStatus === "AVAILABLE" ||
        x.bw.availabilityStatus === "PARTIALLY_AVAILABLE"
    ).length;
    const freeToAssignCount = empBandwidthList.filter((x) => x.bw.isFreeToAssign).length;

    const overloadedEmployees = empBandwidthList
      .filter((x) => x.emp.isActive && x.bw.activeWorkload >= x.emp.dailyWorkloadLimit)
      .slice(0, 5)
      .map((x) => ({
        id: x.emp.id,
        name: x.emp.name,
        employeeCode: x.emp.employeeCode,
        activeWorkload: x.bw.activeWorkload,
        dailyWorkloadLimit: x.bw.dailyWorkloadLimit,
        occupiedPercent: x.bw.occupiedPercent,
      }));

    // Brand status breakdown
    const brandStatusBreakdown = {
      NOT_STARTED: 0,
      ONGOING: 0,
      ON_HOLD: 0,
      COMPLETED: 0,
      INACTIVE: 0,
    };
    const computedBrandMap = new Map<string, ReturnType<typeof computeBrandWorkStatus>>();
    for (const b of brandsFull) {
      const st = computeBrandWorkStatus({
        isActive: b.isActive,
        manualStatus: b.manualStatus,
        tasks: b.tasks,
      });
      brandStatusBreakdown[st]++;
      computedBrandMap.set(b.id, st);
    }

    // Task stats
    const taskCounts = {
      total: tasksFull.length,
      ongoing: tasksFull.filter(
        (t) =>
          t.status === "IN_PROGRESS" ||
          t.status === "BLOCKED" ||
          t.status === "UNDER_REVIEW"
      ).length,
      pending: tasksFull.filter((t) => t.status === "NOT_STARTED").length,
      overdue: tasksFull.filter((t) => isTaskOverdue(t, todayIso)).length,
      urgent: tasksFull.filter((t) => t.priority === "URGENT" && t.status !== "COMPLETED")
        .length,
      completed: tasksFull.filter((t) => t.status === "COMPLETED").length,
    };

    // Pod breakdown (stacked workforce + task completion)
    const podBreakdown = podsFull.map((pod) => {
      const podEmps = empBandwidthList.filter((x) => x.emp.pod?.id === pod.id);
      const podActiveCount = podEmps.filter(
        (x) => x.emp.isActive && !onLeaveTodaySet.has(x.emp.id)
      ).length;
      const podOnLeaveCount = podEmps.filter((x) => onLeaveTodaySet.has(x.emp.id)).length;
      const podBrands = brandsFull.filter((b) => b.pod?.id === pod.id);
      const podBrandIds = new Set(podBrands.map((b) => b.id));
      const podTasks = tasksFull.filter((t) => t.brandId && podBrandIds.has(t.brandId));
      const completedTasks = podTasks.filter((t) => t.status === "COMPLETED").length;

      return {
        id: pod.id,
        name: pod.name,
        totalEmployees: podEmps.length,
        activeCount: podActiveCount,
        onLeaveCount: podOnLeaveCount,
        brandCount: podBrands.length,
        totalTasks: podTasks.length,
        completedTasks,
        completionRate:
          podTasks.length > 0 ? Math.round((completedTasks / podTasks.length) * 100) : 100,
      };
    });

    // Attendance summary for today (distinct from Roster W!)
    const attendanceSummary = {
      date: todayIso,
      totalActive: employeeCount,
      present: attendanceToday.filter((a) => a.status === "PRESENT").length,
      absent: attendanceToday.filter((a) => a.status === "ABSENT").length,
      late: attendanceToday.filter((a) => a.status === "LATE").length,
      halfDay: attendanceToday.filter((a) => a.status === "HALF_DAY").length,
      onApprovedLeave: onLeaveTodaySet.size,
      unmarked: Math.max(0, employeeCount - attendanceToday.length),
    };

    const managerAnalytics = {
      totalEmployees: totalEmployeeCount,
      activeEmployees: employeeCount,
      employeesOnLeaveToday: onLeaveTodaySet.size,
      availableBandwidthCount,
      freeToAssignCount,
      coveragePercent,
      totalActiveProcesses,
      activeBrands: brandCount,
      brandStatusBreakdown,
      taskCounts,
      statusColumns: {
        needsAttention: [
          ...datedCoverageGaps.slice(0, 4).map((c, idx) => ({
            id: `gap-${idx}`,
            kind: "gap" as const,
            title: c.title,
            subtitle: `${formatDateISO(c.date)} · ${c.explanation}`,
            href: "/conflicts",
            tag: "Gap",
          })),
          ...Array.from(brandsMissingBackup)
            .sort()
            .slice(0, 4)
            .map((brandName) => ({
              id: `nobackup-${brandName}`,
              kind: "risk" as const,
              title: `${brandName}: no backup person`,
              subtitle: "Every required day relies on one person — assign a backup.",
              href: "/brands?risk=1",
              tag: "No backup person",
            })),
          ...ruleWarnings.slice(0, 3).map((c, idx) => ({
            id: `rule-${idx}`,
            kind: "rule" as const,
            title: c.title,
            subtitle: `${formatDateISO(c.date)} · ${c.explanation}`,
            href: "/conflicts",
            tag: "Rule issue",
          })),
        ],
        inProgress: tasksFull
          .filter((t) => t.status === "IN_PROGRESS" || t.status === "UNDER_REVIEW")
          .slice(0, 4)
          .map((t) => ({
            id: t.id,
            kind: "task" as const,
            title: t.title,
            subtitle: `${t.brand?.name ?? "Operations"} · ${t.assignments.map((a) => a.employee.name).join(", ") || "Unassigned"}`,
            href: `/tasks?taskId=${t.id}`,
            tag: t.status === "UNDER_REVIEW" ? "Reviewing" : "Working",
          })),
        waiting: tasksFull
          .filter((t) => t.status === "NOT_STARTED")
          .slice(0, 4)
          .map((t) => ({
            id: t.id,
            kind: "task" as const,
            title: t.title,
            subtitle: `${t.brand?.name ?? "Operations"} · ${t.deadline ? `Due ${formatDateISO(t.deadline)}` : "Pending start"}`,
            href: `/tasks?taskId=${t.id}`,
            tag: "To do",
          })),
        resolved: tasksFull
          .filter((t) => t.status === "COMPLETED")
          .slice(0, 4)
          .map((t) => ({
            id: t.id,
            kind: "task" as const,
            title: t.title,
            subtitle: `${t.brand?.name ?? "Operations"} · Finished`,
            href: `/tasks?taskId=${t.id}`,
            tag: "Done",
          })),
      },
      podBreakdown,
      attendanceSummary,
      priorityAttention: {
        urgentTasks: tasksFull
          .filter((t) => t.priority === "URGENT" && t.status !== "COMPLETED")
          .slice(0, 5)
          .map((t) => ({
            id: t.id,
            title: t.title,
            brandName: t.brand?.name ?? "Internal",
            deadline: t.deadline ? formatDateISO(t.deadline) : null,
            status: t.status,
            assignees: t.assignments.map((a) => a.employee.name),
          })),
        overdueTasks: tasksFull
          .filter((t) => isTaskOverdue(t, todayIso))
          .slice(0, 5)
          .map((t) => ({
            id: t.id,
            title: t.title,
            brandName: t.brand?.name ?? "Internal",
            deadline: t.deadline ? formatDateISO(t.deadline) : null,
            priority: t.priority,
            assignees: t.assignments.map((a) => a.employee.name),
          })),
        overloadedEmployees,
      },
      recentActivity: recentHistory.map((h) => ({
        id: h.id,
        actorName: h.actorName,
        actorRole: h.actorRole,
        actionType: h.actionType,
        summary: h.summary,
        createdAt: h.createdAt,
      })),
      employeePreview: empBandwidthList.slice(0, 6).map(({ emp, bw }) => ({
        id: emp.id,
        employeeCode: emp.employeeCode,
        name: emp.name,
        roleTitle: emp.roleTitle,
        podName: emp.pod?.name ?? "Unassigned",
        joiningDate: emp.joiningDate ? formatDateISO(emp.joiningDate) : null,
        availabilityStatus: bw.availabilityStatus,
        occupiedPercent: bw.occupiedPercent,
        availablePercent: bw.availablePercent,
        isFreeToAssign: bw.isFreeToAssign,
      })),
    };

    // Employee personal dashboard data
    let employeeDashboard = null;
    if (employeeDetail) {
      const empAttendanceToday =
        attendanceToday.find((a) => a.employeeId === employeeDetail.id) ?? null;

      // Next 7 days schedule + current month attendance summary & mini calendar
      const monthPrefix = requestedMonth ?? todayIso.slice(0, 7);
      const [mY, mM] = monthPrefix.split("-").map(Number);
      const monthStart = new Date(Date.UTC(mY, mM - 1, 1));
      const monthEnd = new Date(Date.UTC(mY, mM, 0));

      const next7Iso: string[] = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(todayDate);
        d.setUTCDate(d.getUTCDate() + i);
        next7Iso.push(formatDateISO(d));
      }
      const [empRosterStatuses, upcomingHolidays, monthAttendance, monthLeaves] =
        await Promise.all([
          prisma.rosterDayStatus.findMany({
            where: {
              employeeId: employeeDetail.id,
              date: {
                gte: todayDate,
                lte: new Date(`${next7Iso[next7Iso.length - 1]}T00:00:00.000Z`),
              },
            },
          }),
          prisma.publicHoliday.findMany({
            where: {
              date: {
                gte: todayDate,
                lte: new Date(`${next7Iso[next7Iso.length - 1]}T00:00:00.000Z`),
              },
            },
          }),
          prisma.attendanceRecord.findMany({
            where: {
              employeeId: employeeDetail.id,
              date: { gte: monthStart, lte: monthEnd },
            },
            orderBy: { date: "asc" },
          }),
          prisma.leaveRequest.findMany({
            where: {
              employeeId: employeeDetail.id,
              status: "APPROVED",
              startDate: { lte: monthEnd },
              endDate: { gte: monthStart },
            },
          }),
        ]);

      const rosterByDate = new Map(
        empRosterStatuses.map((r) => [formatDateISO(r.date), r.statusCode])
      );
      const holidayByDate = new Map(
        upcomingHolidays.map((h) => [formatDateISO(h.date), h.name])
      );

      // Build month attendance calendar & counts using shared helper
      const monthlyAtt = computeMonthlyAttendanceCounts({
        monthKey: monthPrefix,
        records: monthAttendance,
        approvedLeaves: monthLeaves,
      });
      const monthAttendanceByDate = new Map(
        monthAttendance.map((a) => [formatDateISO(a.date), a.status])
      );
      const leaveDaysSet = new Set(monthlyAtt.leaveDates);

      const attendanceCalendarDays = Array.from(
        { length: monthlyAtt.daysInMonth },
        (_, i) => {
          const iso = `${monthPrefix}-${String(i + 1).padStart(2, "0")}`;
          return {
            date: iso,
            rosterStatus: leaveDaysSet.has(iso) ? ("L" as const) : null,
            attendanceStatus: monthAttendanceByDate.get(iso) ?? null,
          };
        }
      );

      const monthlyAttendanceSummary = {
        monthKey: monthPrefix,
        presentCount: monthlyAtt.presentCount,
        absentCount: monthlyAtt.absentCount,
        leaveCount: monthlyAtt.leaveCount,
        days: attendanceCalendarDays,
      };

      const empTasks = employeeDetail.taskAssignments.map((ta) => ta.task);
      const uniqueBrandsMap = new Map<
        string,
        { id: string; name: string; status: string; processes: string[] }
      >();
      for (const a of employeeDetail.assignments) {
        const b = a.brandProcess.brand;
        const existing = uniqueBrandsMap.get(b.id) ?? {
          id: b.id,
          name: b.name,
          status: computeBrandWorkStatus({
            isActive: b.isActive,
            manualStatus: b.manualStatus,
            tasks: b.tasks,
          }),
          processes: [],
        };
        if (!existing.processes.includes(a.brandProcess.process.code)) {
          existing.processes.push(a.brandProcess.process.code);
        }
        uniqueBrandsMap.set(b.id, existing);
      }

      employeeDashboard = {
        todayIso,
        todayAttendance: empAttendanceToday
          ? { status: empAttendanceToday.status, checkInNote: empAttendanceToday.checkInNote }
          : null,
        todayRosterStatus: rosterByDate.get(todayIso) ?? null,
        tasks: {
          all: empTasks,
          urgent: empTasks.filter(
            (t) => t.priority === "URGENT" && t.status !== "COMPLETED"
          ),
          dueToday: empTasks.filter(
            (t) =>
              t.deadline &&
              t.status !== "COMPLETED" &&
              formatDateISO(t.deadline) === todayIso
          ),
          overdue: empTasks.filter((t) => isTaskOverdue(t, todayIso)),
          inProgress: empTasks.filter(
            (t) =>
              t.status === "IN_PROGRESS" ||
              t.status === "BLOCKED" ||
              t.status === "UNDER_REVIEW"
          ),
          upcoming: empTasks.filter(
            (t) =>
              t.status === "NOT_STARTED" &&
              (!t.deadline || formatDateISO(t.deadline) > todayIso)
          ),
          recentlyCompleted: empTasks
            .filter((t) => t.status === "COMPLETED")
            .slice(0, 5),
        },
        assignedBrands: Array.from(uniqueBrandsMap.values()),
        upcomingSchedule: next7Iso.map((d) => ({
          date: d,
          rosterStatus: rosterByDate.get(d) ?? null,
          holidayName: holidayByDate.get(d) ?? null,
        })),
        recentFeedback: employeeDetail.feedbackReceived,
        monthlyAttendanceSummary,
        unreadNotifications: employeeDetail.notifications.filter((n) => !n.isRead),
      };
    }

    const employeeSummary = employeeDetail
      ? {
          podName: employeeDetail.pod?.name ?? "Unassigned",
          dailyWorkloadLimit: employeeDetail.dailyWorkloadLimit,
          assignedBrandsCount: new Set(
            employeeDetail.assignments.map((a) => a.brandProcess.brand.id)
          ).size,
          assignedProcessCount: employeeDetail.assignments.length,
          activeLeavesCount: employeeDetail.leaveRequests.length,
          availableCompOffsCount: employeeDetail.compOffs.length,
        }
      : null;

    return NextResponse.json({
      connected: true,
      employeeCount,
      podCount,
      brandCount,
      pendingLeaves,
      holidaysCount,
      atRiskBrandCount: brandsMissingBackup.size,
      atRiskBrands: Array.from(brandsMissingBackup).sort(),
      rosterStatus: rosterSummary?.status ?? null,
      todayGapsCount,
      monthGapsCount,
      ruleIssuesCount,
      backupWarningsCount,
      preferenceNotesCount,
      employeeSummary,
      managerAnalytics,
      employeeDashboard,
    });
  } catch (err) {
    return NextResponse.json(
      {
        connected: false,
        error:
          err instanceof Error
            ? err.message
            : "Database not connected or migrations not applied yet.",
      },
      { status: 200 }
    );
  }
}
