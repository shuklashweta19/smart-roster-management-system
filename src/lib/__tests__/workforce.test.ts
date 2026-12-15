import { describe, it, expect } from "vitest";
import {
  classifyRosterConflicts,
  computeEmployeeBandwidth,
  computeBrandWorkStatus,
  computeMonthlyAttendanceCounts,
  computeTaskDurationMetrics,
  computeTeamFairnessAverage,
  filterBrandsForViewer,
  formatMinutesAsHours,
  getTaskOverdueDays,
  isTaskOverdue,
} from "../workforce";

describe("computeEmployeeBandwidth", () => {
  it("marks inactive employees as INACTIVE with 0% available", () => {
    const res = computeEmployeeBandwidth({
      isActive: false,
      onApprovedLeave: false,
      activeWorkload: 1,
      dailyWorkloadLimit: 5,
    });
    expect(res.availabilityStatus).toBe("INACTIVE");
    expect(res.availablePercent).toBe(0);
    expect(res.remainingBandwidth).toBe(0);
  });

  it("marks employees on approved leave as ON_LEAVE even if workload is low", () => {
    const res = computeEmployeeBandwidth({
      isActive: true,
      onApprovedLeave: true,
      activeWorkload: 2,
      dailyWorkloadLimit: 5,
    });
    expect(res.availabilityStatus).toBe("ON_LEAVE");
    expect(res.availablePercent).toBe(0);
  });

  it("calculates available vs occupied percentages accurately", () => {
    const partial = computeEmployeeBandwidth({
      isActive: true,
      onApprovedLeave: false,
      activeWorkload: 3,
      dailyWorkloadLimit: 5,
    });
    expect(partial.availabilityStatus).toBe("PARTIALLY_AVAILABLE");
    expect(partial.occupiedPercent).toBe(60);
    expect(partial.availablePercent).toBe(40);
    expect(partial.remainingBandwidth).toBe(2);
    expect(partial.isFreeToAssign).toBe(true); // 60% < 70%

    const open = computeEmployeeBandwidth({
      isActive: true,
      onApprovedLeave: false,
      activeWorkload: 1,
      dailyWorkloadLimit: 5,
    });
    expect(open.availabilityStatus).toBe("AVAILABLE");

    const full = computeEmployeeBandwidth({
      isActive: true,
      onApprovedLeave: false,
      activeWorkload: 5,
      dailyWorkloadLimit: 5,
    });
    expect(full.availabilityStatus).toBe("FULLY_OCCUPIED");
    expect(full.availablePercent).toBe(0);
  });
});

describe("computeBrandWorkStatus", () => {
  it("returns INACTIVE when brand is inactive", () => {
    expect(
      computeBrandWorkStatus({
        isActive: false,
        manualStatus: "ON_HOLD",
        tasks: [{ status: "IN_PROGRESS" }],
      })
    ).toBe("INACTIVE");
  });

  it("respects ON_HOLD manual override on active brand", () => {
    expect(
      computeBrandWorkStatus({
        isActive: true,
        manualStatus: "ON_HOLD",
        tasks: [{ status: "IN_PROGRESS" }],
      })
    ).toBe("ON_HOLD");
  });

  it("returns NOT_STARTED when there are no tasks or all tasks are NOT_STARTED", () => {
    expect(
      computeBrandWorkStatus({ isActive: true, manualStatus: null, tasks: [] })
    ).toBe("NOT_STARTED");
    expect(
      computeBrandWorkStatus({
        isActive: true,
        manualStatus: null,
        tasks: [{ status: "NOT_STARTED" }],
      })
    ).toBe("NOT_STARTED");
  });

  it("returns ONGOING when at least one task is active (IN_PROGRESS, BLOCKED, UNDER_REVIEW)", () => {
    expect(
      computeBrandWorkStatus({
        isActive: true,
        manualStatus: null,
        tasks: [{ status: "COMPLETED" }, { status: "IN_PROGRESS" }],
      })
    ).toBe("ONGOING");
  });

  it("returns COMPLETED when all tasks are completed", () => {
    expect(
      computeBrandWorkStatus({
        isActive: true,
        manualStatus: null,
        tasks: [{ status: "COMPLETED" }, { status: "COMPLETED" }],
      })
    ).toBe("COMPLETED");
  });
});

describe("computeTaskDurationMetrics", () => {
  it("flags NOT_STARTED past startDate as missedStartDate, but not future startDate", () => {
    const res = computeTaskDurationMetrics({
      status: "NOT_STARTED",
      estimatedMinutes: 240,
      actualMinutes: 0,
      startDate: "2026-12-10",
      deadline: "2026-12-20",
      todayIso: "2026-12-14",
    });
    expect(res.isNotStarted).toBe(true);
    expect(res.missedStartDate).toBe(true);
    expect(res.plannedBarPercent).toBe(0);
    expect(res.overrunBarPercent).toBe(0);
    expect(res.isOverdue).toBe(false);

    const futureTask = computeTaskDurationMetrics({
      status: "NOT_STARTED",
      estimatedMinutes: 120,
      actualMinutes: 0,
      startDate: "2026-12-20",
      deadline: "2026-12-25",
      todayIso: "2026-12-14",
    });
    expect(futureTask.missedStartDate).toBe(false);
  });

  it("splits planned green vs overrun orange bars when actual exceeds estimated", () => {
    const res = computeTaskDurationMetrics({
      status: "COMPLETED",
      estimatedMinutes: 240, // 4h
      actualMinutes: 330, // 5.5h -> 1.5h overrun
      deadline: "2026-12-10",
      todayIso: "2026-12-14",
    });
    expect(res.isNotStarted).toBe(false);
    expect(res.additionalMinutes).toBe(90);
    expect(res.plannedMinutesCovered).toBe(240);
    expect(res.plannedBarPercent + res.overrunBarPercent).toBe(100);
    expect(res.plannedBarPercent).toBe(73);
    expect(res.overrunBarPercent).toBe(27);
    expect(res.isOverdue).toBe(false); // Completed tasks are not marked overdue
  });

  it("detects overdue unfinished tasks and formats durations cleanly", () => {
    const res = computeTaskDurationMetrics({
      status: "IN_PROGRESS",
      estimatedMinutes: 180,
      actualMinutes: 90,
      deadline: "2026-12-10",
      todayIso: "2026-12-14",
    });
    expect(res.isOverdue).toBe(true);
    expect(res.additionalMinutes).toBe(0);
    expect(formatMinutesAsHours(330)).toBe("5.5h");
    expect(formatMinutesAsHours(240)).toBe("4h");
  });
});

describe("computeTeamFairnessAverage", () => {
  it("computes the rounded average from `score` returned by insights API", () => {
    expect(
      computeTeamFairnessAverage([{ score: 85 }, { score: 90 }, { score: 95 }])
    ).toBe(90);
    expect(computeTeamFairnessAverage([{ score: 82 }, { score: 85 }])).toBe(84);
  });

  it("supports legacy `fairnessScore` property and ignores invalid/NaN entries", () => {
    expect(
      computeTeamFairnessAverage([
        { fairnessScore: 80 },
        { score: Number.NaN },
        {},
        { score: 100 },
      ])
    ).toBe(90);
  });

  it("returns null on empty or invalid inputs instead of NaN, and handles 0 safely", () => {
    expect(computeTeamFairnessAverage([])).toBeNull();
    expect(computeTeamFairnessAverage(null)).toBeNull();
    expect(computeTeamFairnessAverage(undefined)).toBeNull();
    expect(computeTeamFairnessAverage([{ score: Number.NaN }])).toBeNull();
    expect(computeTeamFairnessAverage([{ score: 0 }])).toBe(0);
  });
});

describe("computeMonthlyAttendanceCounts (Attendance consistency)", () => {
  it("counts full-month Present (PRESENT/LATE/HALF_DAY), Absent, and approved leave days identically", () => {
    const records = [
      { date: "2026-12-01", status: "PRESENT" },
      { date: "2026-12-02", status: "LATE" },
      { date: "2026-12-03", status: "HALF_DAY" },
      { date: "2026-12-04", status: "ABSENT" },
      { date: "2026-11-30", status: "PRESENT" }, // previous month excluded
    ];
    const approvedLeaves = [
      { startDate: "2026-12-10", endDate: "2026-12-12" },
      { startDate: "2026-12-11", endDate: "2026-12-11" }, // overlapping leave day deduplicated
    ];
    const res = computeMonthlyAttendanceCounts({
      monthKey: "2026-12",
      records,
      approvedLeaves,
    });
    expect(res.presentCount).toBe(3);
    expect(res.presentExactCount).toBe(1);
    expect(res.lateCount).toBe(1);
    expect(res.halfDayCount).toBe(1);
    expect(res.absentCount).toBe(1);
    expect(res.leaveCount).toBe(3);
    expect(res.leaveDates).toEqual(["2026-12-10", "2026-12-11", "2026-12-12"]);
  });
});

describe("classifyRosterConflicts (Coverage gaps vs Rule issues vs Backup warnings)", () => {
  it("separates 16 backup warnings and rule issues from actual coverage gaps without hiding them", () => {
    const sample = [
      { conflictType: "NO_ONE_AVAILABLE", id: "1" },
      { conflictType: "UNDERSTAFFED", id: "2" },
      { conflictType: "WEEKLY_OFF_VIOLATION", id: "3" },
      { conflictType: "EXCESS_WORKLOAD", id: "4" },
      { conflictType: "NO_BACKUP_RISK", id: "5" },
      { conflictType: "NO_BACKUP_RISK", id: "6" },
      { conflictType: "PREFERENCE_BROKEN", id: "7" },
    ];
    const out = classifyRosterConflicts(sample);
    expect(out.coverageGaps.map((x) => x.id)).toEqual(["1", "2"]);
    expect(out.ruleIssues.map((x) => x.id)).toEqual(["3", "4"]);
    expect(out.backupWarnings.map((x) => x.id)).toEqual(["5", "6"]);
    expect(out.preferenceNotes.map((x) => x.id)).toEqual(["7"]);
  });
});

describe("filterBrandsForViewer (Employee brand visibility)", () => {
  const brands = [
    {
      id: "b1",
      brandProcesses: [
        { isActive: true, assignments: [{ employeeId: "emp-1" }] },
      ],
      tasks: [],
      rosterEmployeeIds: [],
    },
    {
      id: "b2",
      brandProcesses: [
        { isActive: true, assignments: [{ employeeId: "emp-2" }] },
      ],
      tasks: [{ assignments: [{ employeeId: "emp-1" }] }], // assigned via task (even cross-pod)
      rosterEmployeeIds: [],
    },
    {
      id: "b3",
      brandProcesses: [
        { isActive: true, assignments: [{ employeeId: "emp-2" }] },
      ],
      tasks: [],
      rosterEmployeeIds: ["emp-1"], // covering on roster
    },
    {
      id: "b4",
      brandProcesses: [
        { isActive: true, assignments: [{ employeeId: "emp-3" }] },
      ],
      tasks: [],
      rosterEmployeeIds: [],
    },
  ];

  it("gives Managers full visibility and scopes Employees to assigned/task/cover brands", () => {
    expect(
      filterBrandsForViewer({ brands, viewerRole: "Manager" }).map((b) => b.id)
    ).toEqual(["b1", "b2", "b3", "b4"]);
    expect(
      filterBrandsForViewer({
        brands,
        viewerRole: "Employee",
        viewerEmployeeId: "emp-1",
      }).map((b) => b.id)
    ).toEqual(["b1", "b2", "b3"]);
    expect(
      filterBrandsForViewer({
        brands,
        viewerRole: "Employee",
        viewerEmployeeId: "",
      })
    ).toEqual([]);
  });
});

describe("Overdue task detection helpers", () => {
  it("flags overdue unfinished tasks, computes days late, and ignores completed or due-today tasks", () => {
    expect(
      isTaskOverdue({ deadline: "2026-12-12", status: "IN_PROGRESS" }, "2026-12-15")
    ).toBe(true);
    expect(getTaskOverdueDays("2026-12-12", "2026-12-15")).toBe(3);

    expect(
      isTaskOverdue({ deadline: "2026-12-15", status: "NOT_STARTED" }, "2026-12-15")
    ).toBe(false);
    expect(
      isTaskOverdue({ deadline: "2026-12-12", status: "COMPLETED" }, "2026-12-15")
    ).toBe(false);
    expect(getTaskOverdueDays("2026-12-15", "2026-12-15")).toBe(0);
  });
});
