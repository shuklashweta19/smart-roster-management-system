import { describe, it, expect } from "vitest";
import {
  computeEmployeeBandwidth,
  computeBrandWorkStatus,
  computeTaskDurationMetrics,
  formatMinutesAsHours,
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
