import { describe, it, expect } from "vitest";
import {
  classifyRosterConflicts,
  computeEmployeeBandwidth,
  computeBrandWorkStatus,
  computeTeamFairnessAverage,
  filterBrandsForViewer,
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

describe("computeBrandWorkStatus (manager-controlled)", () => {
  it("returns INACTIVE when brand is inactive or explicitly set INACTIVE", () => {
    expect(
      computeBrandWorkStatus({
        isActive: false,
        manualStatus: "ONGOING",
      })
    ).toBe("INACTIVE");
    expect(
      computeBrandWorkStatus({
        isActive: true,
        manualStatus: "INACTIVE",
      })
    ).toBe("INACTIVE");
  });

  it("defaults active brands with null manualStatus to NOT_STARTED", () => {
    expect(
      computeBrandWorkStatus({ isActive: true, manualStatus: null })
    ).toBe("NOT_STARTED");
  });

  it("preserves all manager-controlled statuses explicitly", () => {
    expect(computeBrandWorkStatus({ isActive: true, manualStatus: "ONGOING" })).toBe("ONGOING");
    expect(computeBrandWorkStatus({ isActive: true, manualStatus: "NOT_STARTED" })).toBe("NOT_STARTED");
    expect(computeBrandWorkStatus({ isActive: true, manualStatus: "ON_HOLD" })).toBe("ON_HOLD");
    expect(computeBrandWorkStatus({ isActive: true, manualStatus: "COMPLETED" })).toBe("COMPLETED");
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
      rosterEmployeeIds: [],
    },
    {
      id: "b2",
      brandProcesses: [
        { isActive: true, assignments: [{ employeeId: "emp-2" }] },
      ],
      rosterEmployeeIds: ["emp-1"], // covering on roster
    },
    {
      id: "b3",
      brandProcesses: [
        { isActive: true, assignments: [{ employeeId: "emp-3" }] },
      ],
      rosterEmployeeIds: [],
    },
  ];

  it("gives Managers full visibility and scopes Employees to assigned or roster-covering brands", () => {
    expect(
      filterBrandsForViewer({ brands, viewerRole: "Manager" }).map((b) => b.id)
    ).toEqual(["b1", "b2", "b3"]);
    expect(
      filterBrandsForViewer({
        brands,
        viewerRole: "Employee",
        viewerEmployeeId: "emp-1",
      }).map((b) => b.id)
    ).toEqual(["b1", "b2"]);
    expect(
      filterBrandsForViewer({
        brands,
        viewerRole: "Employee",
        viewerEmployeeId: "",
      })
    ).toEqual([]);
  });
});
