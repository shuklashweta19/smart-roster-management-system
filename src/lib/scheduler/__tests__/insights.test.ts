import { describe, it, expect } from "vitest";
import {
  computeBrandRiskReport,
  computeFairnessScores,
  computeLeaveFriendlyCalendar,
  rankReplacementCandidates,
  simulateLeaveImpact,
} from "../insights";
import { generateRosterPlan } from "../solver";
import type {
  SchedulerBrandProcess,
  SchedulerEmployee,
  SchedulerInput,
} from "../types";

const PROC_CS = "proc-cs";
const PROC_NDR = "proc-ndr";

function makeEmp(
  overrides: Partial<SchedulerEmployee> & { id: string; name: string }
): SchedulerEmployee {
  return {
    podId: "pod-1",
    isActive: true,
    weeklyOffMode: "PREFERRED",
    weeklyOffCount: 1,
    preferredOffDays: [0],
    dailyWorkloadLimit: 5,
    skillProcessIds: [PROC_CS, PROC_NDR],
    ...overrides,
  };
}

function makeBp(
  overrides: Partial<SchedulerBrandProcess> & { id: string; brandName: string }
): SchedulerBrandProcess {
  return {
    brandId: `brand-${overrides.id}`,
    brandPodId: "pod-1",
    processId: PROC_CS,
    processCode: "CS",
    processName: "Customer Support",
    calendarType: "DAYS_365",
    minStaff: 1,
    workloadWeight: 1,
    isActive: true,
    overrides: [],
    assignments: [],
    ...overrides,
  };
}

describe("Phase 5 Standout Insights & Simulation Engine", () => {
  it("ranks vulnerable single-operator brands without backups as HIGH risk", () => {
    const alice = makeEmp({ id: "e1", name: "Alice" });
    const bob = makeEmp({ id: "e2", name: "Bob" });

    const soloNoBackup = makeBp({
      id: "bp1",
      brandId: "b1",
      brandName: "SoloRisk",
      assignments: [{ employeeId: "e1", assignmentType: "PRIMARY", priority: 1 }],
    });
    const backedUp = makeBp({
      id: "bp2",
      brandId: "b2",
      brandName: "SafeBrand",
      assignments: [
        { employeeId: "e1", assignmentType: "PRIMARY", priority: 1 },
        { employeeId: "e2", assignmentType: "BACKUP", priority: 1 },
      ],
    });

    const report = computeBrandRiskReport([soloNoBackup, backedUp], [alice, bob], []);
    expect(report[0].brandName).toBe("SoloRisk");
    expect(report[0].riskLevel).toBe("HIGH");
    expect(report[1].brandName).toBe("SafeBrand");
    expect(report[1].riskLevel).toBe("LOW");
  });

  it("ranks backup suggestions strictly enforcing qualification, workload, leave, and weekly-off rules", () => {
    const primary = makeEmp({ id: "e1", name: "Primary" });
    const namedBackup = makeEmp({
      id: "e2",
      name: "Named Backup",
      podId: "pod-1",
      preferredOffDays: [4],
    });
    const unqualified = makeEmp({
      id: "e3",
      name: "Unqualified",
      skillProcessIds: [PROC_NDR],
    });
    const overloaded = makeEmp({
      id: "e4",
      name: "Overloaded",
      dailyWorkloadLimit: 1,
    });
    const onLeave = makeEmp({ id: "e5", name: "OnLeave" });

    const bpTarget = makeBp({
      id: "bp-target",
      brandName: "TargetBrand",
      assignments: [
        { employeeId: "e1", assignmentType: "PRIMARY", priority: 1 },
        { employeeId: "e2", assignmentType: "BACKUP", priority: 1 },
      ],
    });
    const bpOther = makeBp({ id: "bp-other", brandName: "OtherBrand" });

    const dates = [
      "2026-12-13",
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
    ];
    const employees = [primary, namedBackup, unqualified, overloaded, onLeave];

    const candidates = rankReplacementCandidates({
      brandProcess: bpTarget,
      dateStr: "2026-12-15",
      dates,
      employees,
      brandProcesses: [bpTarget, bpOther],
      dayStatuses: employees.flatMap((e) =>
        dates.map((d) => ({
          employeeId: e.id,
          date: d,
          statusCode: d === "2026-12-13" ? ("WO" as const) : ("W" as const),
          isManualOverride: false,
        }))
      ),
      brandAssignments: [
        // Overloaded already at 1/1 on Dec 15
        {
          brandProcessId: "bp-other",
          employeeId: "e4",
          date: "2026-12-15",
          isReplacement: false,
          isManualOverride: false,
        },
      ],
      leaves: [
        {
          id: "lv1",
          employeeId: "e5",
          startDate: "2026-12-15",
          endDate: "2026-12-15",
          leaveType: "PLANNED",
          status: "APPROVED",
          reason: null,
        },
      ],
      holidays: [],
    });

    // Only Named Backup (e2) and Primary (e1) are eligible; unqualified, overloaded, and onLeave are excluded
    const ids = candidates.map((c) => c.employeeId);
    expect(ids).toContain("e2");
    expect(ids).not.toContain("e3");
    expect(ids).not.toContain("e4");
    expect(ids).not.toContain("e5");
    expect(candidates[0].employeeId).toBe("e2");
    expect(candidates[0].reasons.some((r) => r.includes("Named Backup #1"))).toBe(true);
  });

  it("what-if simulator previews leave impact read-only without mutating original snapshot", () => {
    const e1 = makeEmp({ id: "e1", name: "Solo", skillProcessIds: [PROC_CS] });
    const bp = makeBp({
      id: "bp1",
      brandName: "SoloBrand",
      assignments: [{ employeeId: "e1", assignmentType: "PRIMARY", priority: 1 }],
    });

    const input: SchedulerInput = {
      year: 2026,
      month: 12,
      employees: [e1],
      brandProcesses: [bp],
      leaves: [],
      holidays: [],
    };
    const plan = generateRosterPlan(input);
    const snapshotBefore = JSON.stringify(plan.dayStatuses);

    const sim = simulateLeaveImpact(
      input,
      {
        dayStatuses: plan.dayStatuses,
        brandAssignments: plan.brandAssignments,
      },
      {
        employeeId: "e1",
        startDate: "2026-12-14",
        endDate: "2026-12-15",
        leaveType: "PLANNED",
      }
    );

    expect(sim.impactLevel).toBe("BLOCKED");
    expect(sim.newGapsCount).toBe(2);
    // Original snapshot must remain untouched
    expect(JSON.stringify(plan.dayStatuses)).toBe(snapshotBefore);
  });

  it("computes fairness scores and leave-friendly calendar statuses accurately", () => {
    const e1 = makeEmp({ id: "e1", name: "Alice", preferredOffDays: [0] });
    const e2 = makeEmp({ id: "e2", name: "Bob", preferredOffDays: [3] });
    const bp = makeBp({
      id: "bp1",
      brandName: "BrandOne",
      assignments: [
        { employeeId: "e1", assignmentType: "PRIMARY", priority: 1 },
        { employeeId: "e2", assignmentType: "BACKUP", priority: 1 },
      ],
    });

    const input: SchedulerInput = {
      year: 2026,
      month: 12,
      employees: [e1, e2],
      brandProcesses: [bp],
      leaves: [],
      holidays: [],
    };
    const plan = generateRosterPlan(input);

    const fairness = computeFairnessScores({
      dates: plan.dates,
      employees: [e1, e2],
      dayStatuses: plan.dayStatuses,
      brandAssignments: plan.brandAssignments,
      brandProcesses: [bp],
      holidays: [],
    });

    expect(fairness).toHaveLength(2);
    for (const f of fairness) {
      expect(f.score).toBeGreaterThanOrEqual(0);
      expect(f.score).toBeLessThanOrEqual(100);
    }

    const calAlice = computeLeaveFriendlyCalendar(
      input,
      {
        dayStatuses: plan.dayStatuses,
        brandAssignments: plan.brandAssignments,
      },
      "e1"
    );

    expect(calAlice).toHaveLength(31);
    // Days when Bob covers Alice should be SAFE; Bob's WO day (Wed) is RISKY or BLOCKED
    expect(calAlice.some((d) => d.status === "SAFE")).toBe(true);
  });
});
