import { describe, it, expect } from "vitest";
import { groupDateRangeByMonth, resolveBrandProcessDayRequirement } from "../calendar";
import { generateRosterPlan } from "../solver";
import { validateRosterPlan } from "../validator";
import { repairAffectedDaysPlan } from "../repair";
import type {
  SchedulerBrandProcess,
  SchedulerEmployee,
  SchedulerHoliday,
  SchedulerInput,
} from "../types";

const PROC_CS = "proc-cs";
const PROC_ACC = "proc-acc";

function makeEmp(overrides: Partial<SchedulerEmployee> & { id: string; name: string }): SchedulerEmployee {
  return {
    podId: "pod-1",
    isActive: true,
    weeklyOffMode: "PREFERRED",
    weeklyOffCount: 1,
    preferredOffDays: [0],
    dailyWorkloadLimit: 5,
    skillProcessIds: [PROC_CS, PROC_ACC],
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

describe("Phase 2 Deterministic Scheduler & Conflict Detection", () => {
  it("resolves 365-day, daily-except-holidays, off-Sundays-and-holidays, and day overrides accurately", () => {
    const holidays = new Map<string, SchedulerHoliday>([
      ["2026-12-25", { date: "2026-12-25", name: "Christmas", isOptional: false }],
    ]);

    const bp365 = makeBp({
      id: "bp1",
      brandName: "B1",
      calendarType: "DAYS_365",
      overrides: [
        { date: "2026-12-19", isOpen: true, minStaffOverride: 3, reason: "Sale" },
        { date: "2026-12-28", isOpen: false, minStaffOverride: 0, reason: "Maintenance" },
      ],
    });
    const bpNoHol = makeBp({
      id: "bp2",
      brandName: "B2",
      calendarType: "DAILY_EXCEPT_HOLIDAYS",
    });
    const bpSunHol = makeBp({
      id: "bp3",
      brandName: "B3",
      calendarType: "OFF_SUNDAYS_AND_HOLIDAYS",
    });

    // 2026-12-20 is Sunday; 2026-12-25 is Friday (Christmas)
    expect(resolveBrandProcessDayRequirement(bp365, "2026-12-20", holidays)).toMatchObject({
      isOpen: true,
      requiredStaff: 1,
    });
    expect(resolveBrandProcessDayRequirement(bp365, "2026-12-25", holidays)).toMatchObject({
      isOpen: true,
      requiredStaff: 1,
    });
    expect(resolveBrandProcessDayRequirement(bp365, "2026-12-19", holidays)).toMatchObject({
      isOpen: true,
      requiredStaff: 3,
    });
    expect(resolveBrandProcessDayRequirement(bp365, "2026-12-28", holidays)).toMatchObject({
      isOpen: false,
      requiredStaff: 0,
    });

    expect(resolveBrandProcessDayRequirement(bpNoHol, "2026-12-25", holidays).isOpen).toBe(false);
    expect(resolveBrandProcessDayRequirement(bpNoHol, "2026-12-20", holidays).isOpen).toBe(true);

    expect(resolveBrandProcessDayRequirement(bpSunHol, "2026-12-20", holidays).isOpen).toBe(false);
    expect(resolveBrandProcessDayRequirement(bpSunHol, "2026-12-25", holidays).isOpen).toBe(false);
    expect(resolveBrandProcessDayRequirement(bpSunHol, "2026-12-21", holidays).isOpen).toBe(true);
  });

  it("never schedules approved leave as working and uses named backup to keep coverage", () => {
    const emp1 = makeEmp({ id: "e1", name: "Primary Alice" });
    const emp2 = makeEmp({ id: "e2", name: "Backup Bob", preferredOffDays: [2] });
    const bp = makeBp({
      id: "bp1",
      brandName: "GlowSkin",
      assignments: [
        { employeeId: "e1", assignmentType: "PRIMARY", priority: 1 },
        { employeeId: "e2", assignmentType: "BACKUP", priority: 1 },
      ],
    });

    const input: SchedulerInput = {
      year: 2026,
      month: 12,
      employees: [emp1, emp2],
      brandProcesses: [bp],
      leaves: [
        {
          id: "lv1",
          employeeId: "e1",
          startDate: "2026-12-14",
          endDate: "2026-12-16",
          leaveType: "PLANNED",
          status: "APPROVED",
          reason: "Trip",
        },
      ],
      holidays: [],
    };

    const result = generateRosterPlan(input);

    for (const d of ["2026-12-14", "2026-12-15", "2026-12-16"]) {
      const aliceStatus = result.dayStatuses.find(
        (s) => s.employeeId === "e1" && s.date === d
      );
      expect(aliceStatus?.statusCode).toBe("L");

      const aliceWork = result.brandAssignments.filter(
        (a) => a.employeeId === "e1" && a.date === d
      );
      expect(aliceWork).toHaveLength(0);

      const bpCover = result.brandAssignments.filter(
        (a) => a.brandProcessId === "bp1" && a.date === d
      );
      expect(bpCover).toHaveLength(1);
      expect(bpCover[0].employeeId).toBe("e2");
      expect(bpCover[0].isReplacement).toBe(true);
    }

    const gaps = result.conflicts.filter((c) => c.severity === "GAP");
    expect(gaps).toHaveLength(0);
  });

  it("enforces daily workload limits across multiple brands and processes and only assigns qualified staff", () => {
    // e1 has workload limit 2; bp1 + bp2 = 2, bp3 pushes to 3!
    // e2 is NOT qualified for PROC_ACC; e3 IS qualified for PROC_ACC
    const e1 = makeEmp({
      id: "e1",
      name: "Alice",
      dailyWorkloadLimit: 2,
      skillProcessIds: [PROC_CS, PROC_ACC],
    });
    const e2 = makeEmp({
      id: "e2",
      name: "Unqualified Bob",
      dailyWorkloadLimit: 5,
      skillProcessIds: [PROC_CS],
    });
    const e3 = makeEmp({
      id: "e3",
      name: "Qualified Carol",
      dailyWorkloadLimit: 5,
      skillProcessIds: [PROC_ACC],
    });

    const bp1 = makeBp({
      id: "bp1",
      brandName: "Brand A",
      processId: PROC_CS,
      processCode: "CS",
      assignments: [{ employeeId: "e1", assignmentType: "PRIMARY", priority: 1 }],
    });
    const bp2 = makeBp({
      id: "bp2",
      brandName: "Brand B",
      processId: PROC_CS,
      processCode: "CS",
      assignments: [{ employeeId: "e1", assignmentType: "PRIMARY", priority: 1 }],
    });
    const bp3 = makeBp({
      id: "bp3",
      brandName: "Brand C",
      processId: PROC_ACC,
      processCode: "ACC",
      assignments: [{ employeeId: "e1", assignmentType: "PRIMARY", priority: 1 }],
    });

    const result = generateRosterPlan({
      year: 2026,
      month: 12,
      employees: [e1, e2, e3],
      brandProcesses: [bp1, bp2, bp3],
      leaves: [],
      holidays: [],
    });

    // No employee should exceed their dailyWorkloadLimit on any day
    for (const d of result.dates) {
      const e1Count = result.brandAssignments.filter(
        (a) => a.employeeId === "e1" && a.date === d
      ).length;
      expect(e1Count).toBeLessThanOrEqual(2);

      // Unqualified Bob must NEVER be assigned to bp3 (PROC_ACC)
      const bobAcc = result.brandAssignments.filter(
        (a) => a.employeeId === "e2" && a.brandProcessId === "bp3" && a.date === d
      );
      expect(bobAcc).toHaveLength(0);
    }
  });

  it("prioritizes coverage over off-day preference by relocating WO within the week and flagging broken preference", () => {
    // Both employees prefer Sunday off, but Brand A operates 365 days!
    const e1 = makeEmp({
      id: "e1",
      name: "Alice",
      weeklyOffMode: "PREFERRED",
      preferredOffDays: [0],
    });
    const e2 = makeEmp({
      id: "e2",
      name: "Bob",
      weeklyOffMode: "PREFERRED",
      preferredOffDays: [0],
    });
    const bp = makeBp({
      id: "bp1",
      brandName: "AlwaysOpen",
      calendarType: "DAYS_365",
      assignments: [
        { employeeId: "e1", assignmentType: "PRIMARY", priority: 1 },
        { employeeId: "e2", assignmentType: "BACKUP", priority: 1 },
      ],
    });

    const result = generateRosterPlan({
      year: 2026,
      month: 12,
      employees: [e1, e2],
      brandProcesses: [bp],
      leaves: [],
      holidays: [],
    });

    // Every Sunday in Dec 2026 (6, 13, 20, 27) must be covered!
    for (const sun of ["2026-12-06", "2026-12-13", "2026-12-20", "2026-12-27"]) {
      const cover = result.brandAssignments.filter(
        (a) => a.brandProcessId === "bp1" && a.date === sun
      );
      expect(cover).toHaveLength(1);
    }

    // Zero hard gaps & zero weekly-off violations (WO relocated to another day in the week)
    expect(result.conflicts.filter((c) => c.severity === "GAP")).toHaveLength(0);
    // Soft preference override should be transparently flagged as INFO
    expect(
      result.conflicts.some((c) => c.conflictType === "PREFERENCE_BROKEN")
    ).toBe(true);
  });

  it("handles public holidays cleanly: working earns Comp-Off, idle closed-brand staff get H", () => {
    const e1 = makeEmp({ id: "e1", name: "365 Worker", preferredOffDays: [0] });
    const e2 = makeEmp({ id: "e2", name: "Holiday Brand Worker", preferredOffDays: [0] });

    const bp365 = makeBp({
      id: "bp1",
      brandName: "OpenOnXmas",
      calendarType: "DAYS_365",
      assignments: [{ employeeId: "e1", assignmentType: "PRIMARY", priority: 1 }],
    });
    const bpClosed = makeBp({
      id: "bp2",
      brandName: "ClosedOnXmas",
      calendarType: "DAILY_EXCEPT_HOLIDAYS",
      assignments: [{ employeeId: "e2", assignmentType: "PRIMARY", priority: 1 }],
    });

    const result = generateRosterPlan({
      year: 2026,
      month: 12,
      employees: [e1, e2],
      brandProcesses: [bp365, bpClosed],
      leaves: [],
      holidays: [{ date: "2026-12-25", name: "Christmas Day", isOptional: false }],
    });

    const e1Xmas = result.dayStatuses.find(
      (s) => s.employeeId === "e1" && s.date === "2026-12-25"
    );
    const e2Xmas = result.dayStatuses.find(
      (s) => s.employeeId === "e2" && s.date === "2026-12-25"
    );

    expect(e1Xmas?.statusCode).toBe("W");
    expect(e2Xmas?.statusCode).toBe("H");

    // e1 earns exactly 1 comp-off for working Christmas Day; e2 does not
    expect(
      result.earnedCompOffs.filter((c) => c.employeeId === "e1" && c.earnedDate === "2026-12-25")
    ).toHaveLength(1);
    expect(result.earnedCompOffs.filter((c) => c.employeeId === "e2")).toHaveLength(0);
  });

  it("never hides impossible scheduling gaps and explains every conflict type in plain English", () => {
    const e1 = makeEmp({
      id: "e1",
      name: "Sole Operator",
      dailyWorkloadLimit: 1,
      skillProcessIds: [PROC_CS],
    });
    const bp = makeBp({
      id: "bp1",
      brandName: "SoloBrand",
      minStaff: 2, // Impossible: only 1 qualified employee exists and she goes on leave!
      assignments: [{ employeeId: "e1", assignmentType: "PRIMARY", priority: 1 }],
    });

    const result = generateRosterPlan({
      year: 2026,
      month: 12,
      employees: [e1],
      brandProcesses: [bp],
      leaves: [
        {
          id: "lv1",
          employeeId: "e1",
          startDate: "2026-12-10",
          endDate: "2026-12-10",
          leaveType: "SICK",
          status: "APPROVED",
          reason: "Sick",
        },
      ],
      holidays: [],
    });

    const noOne = result.conflicts.find(
      (c) => c.date === "2026-12-10" && c.conflictType === "NO_ONE_AVAILABLE"
    );
    const understaffed = result.conflicts.find(
      (c) => c.date === "2026-12-11" && c.conflictType === "UNDERSTAFFED"
    );
    const noBackup = result.conflicts.find((c) => c.conflictType === "NO_BACKUP_RISK");

    expect(noOne).toBeDefined();
    expect(noOne?.explanation).toContain("Sole Operator");
    expect(understaffed).toBeDefined();
    expect(understaffed?.explanation).toContain("requires 2 staff");
    expect(noBackup).toBeDefined();
  });

  it("detects manual leave clashes, excess workload, and missing weekly offs via validateRosterPlan", () => {
    const emp = makeEmp({
      id: "e1",
      name: "Alice",
      dailyWorkloadLimit: 1,
      skillProcessIds: [PROC_CS],
    });
    const bp1 = makeBp({ id: "bp1", brandName: "Brand1" });
    const bp2 = makeBp({ id: "bp2", brandName: "Brand2" });
    const weekDates = [
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ];

    const conflicts = validateRosterPlan({
      dates: weekDates,
      employees: [emp],
      brandProcesses: [bp1, bp2],
      leaves: [
        {
          id: "lv1",
          employeeId: "e1",
          startDate: "2026-12-08",
          endDate: "2026-12-08",
          leaveType: "PLANNED",
          status: "APPROVED",
          reason: null,
        },
      ],
      holidays: [],
      // All 7 days forced to W -> no weekly off AND leave clash on Dec 08
      dayStatuses: weekDates.map((d) => ({
        employeeId: "e1",
        date: d,
        statusCode: "W",
        isManualOverride: true,
      })),
      // Two brands assigned on Dec 07 -> excess workload (2 > 1)
      brandAssignments: [
        { brandProcessId: "bp1", employeeId: "e1", date: "2026-12-07", isReplacement: false, isManualOverride: true },
        { brandProcessId: "bp2", employeeId: "e1", date: "2026-12-07", isReplacement: false, isManualOverride: true },
        { brandProcessId: "bp1", employeeId: "e1", date: "2026-12-08", isReplacement: false, isManualOverride: true },
      ],
    });

    expect(conflicts.some((c) => c.conflictType === "LEAVE_CLASH")).toBe(true);
    expect(conflicts.some((c) => c.conflictType === "EXCESS_WORKLOAD")).toBe(true);
    expect(conflicts.some((c) => c.conflictType === "WEEKLY_OFF_VIOLATION")).toBe(true);
  });

  it("targeted repair updates ONLY affected dates and preserves unaffected dates and manual overrides", () => {
    const e1 = makeEmp({ id: "e1", name: "Alice", preferredOffDays: [0] });
    const e2 = makeEmp({ id: "e2", name: "Bob", preferredOffDays: [4] }); // Thu off, working Tue Dec 15
    const bp = makeBp({
      id: "bp1",
      brandName: "GlowSkin",
      assignments: [
        { employeeId: "e1", assignmentType: "PRIMARY", priority: 1 },
        { employeeId: "e2", assignmentType: "BACKUP", priority: 1 },
      ],
    });

    const baseInput: SchedulerInput = {
      year: 2026,
      month: 12,
      employees: [e1, e2],
      brandProcesses: [bp],
      leaves: [],
      holidays: [],
    };

    const initial = generateRosterPlan(baseInput);

    // Simulate a manual override on Dec 10 (unaffected by Dec 15 leave!)
    const dayStatusesWithManual = initial.dayStatuses.map((ds) =>
      ds.employeeId === "e2" && ds.date === "2026-12-10"
        ? { ...ds, statusCode: "WO" as const, isManualOverride: true, notes: "Manual swap" }
        : ds
    );
    const assignmentsWithManual = initial.brandAssignments.map((a) =>
      a.date === "2026-12-10" ? { ...a, employeeId: "e1", isManualOverride: true } : a
    );

    // Now Alice takes approved leave on 2026-12-15 ONLY
    const updatedInput: SchedulerInput = {
      ...baseInput,
      leaves: [
        {
          id: "lv-new",
          employeeId: "e1",
          startDate: "2026-12-15",
          endDate: "2026-12-15",
          leaveType: "SICK",
          status: "APPROVED",
          reason: "Fever",
        },
      ],
    };

    const repaired = repairAffectedDaysPlan(
      updatedInput,
      { dayStatuses: dayStatusesWithManual, brandAssignments: assignmentsWithManual },
      ["2026-12-15"]
    );

    // 1. Unaffected manual override on Dec 10 MUST remain intact!
    const dec10Bob = repaired.dayStatuses.find(
      (s) => s.employeeId === "e2" && s.date === "2026-12-10"
    );
    expect(dec10Bob?.statusCode).toBe("WO");
    expect(dec10Bob?.isManualOverride).toBe(true);
    expect(dec10Bob?.notes).toBe("Manual swap");

    // 2. Affected date Dec 15 MUST reflect Alice on L and Bob covering GlowSkin!
    const dec15Alice = repaired.dayStatuses.find(
      (s) => s.employeeId === "e1" && s.date === "2026-12-15"
    );
    const dec15Cover = repaired.brandAssignments.filter((a) => a.date === "2026-12-15");
    expect(dec15Alice?.statusCode).toBe("L");
    expect(dec15Cover).toHaveLength(1);
    expect(dec15Cover[0].employeeId).toBe("e2");
    expect(dec15Cover[0].isReplacement).toBe(true);
  });

  it("targeted repair never mutates unaffected dates even when a single affected day cannot steal a backup's sole weekly off", () => {
    const e1 = makeEmp({ id: "e1", name: "Alice", preferredOffDays: [0] });
    const e2 = makeEmp({ id: "e2", name: "Bob", preferredOffDays: [2] }); // Tue Dec 15 is Bob's sole WO
    const bp = makeBp({
      id: "bp1",
      brandName: "GlowSkin",
      assignments: [
        { employeeId: "e1", assignmentType: "PRIMARY", priority: 1 },
        { employeeId: "e2", assignmentType: "BACKUP", priority: 1 },
      ],
    });

    const baseInput: SchedulerInput = {
      year: 2026,
      month: 12,
      employees: [e1, e2],
      brandProcesses: [bp],
      leaves: [],
      holidays: [],
    };
    const initial = generateRosterPlan(baseInput);

    const updatedInput: SchedulerInput = {
      ...baseInput,
      leaves: [
        {
          id: "lv-new",
          employeeId: "e1",
          startDate: "2026-12-15",
          endDate: "2026-12-15",
          leaveType: "SICK",
          status: "APPROVED",
          reason: "Sick",
        },
      ],
    };

    const repaired = repairAffectedDaysPlan(
      updatedInput,
      {
        dayStatuses: initial.dayStatuses,
        brandAssignments: initial.brandAssignments,
      },
      ["2026-12-15"]
    );

    // Unaffected date Dec 16 must remain identical to initial
    expect(repaired.dayStatuses.filter((s) => s.date === "2026-12-16")).toEqual(
      initial.dayStatuses.filter((s) => s.date === "2026-12-16")
    );
    // Because Bob cannot drop his sole WO without mutating Dec 16, Dec 15 is flagged transparently as a gap
    expect(
      repaired.conflicts.some(
        (c) => c.date === "2026-12-15" && c.conflictType === "NO_ONE_AVAILABLE"
      )
    ).toBe(true);
  });

  it("groups multi-month leave date ranges cleanly by monthKey for targeted repair", () => {
    const grouped = groupDateRangeByMonth(
      new Date("2026-12-30T00:00:00.000Z"),
      new Date("2027-01-02T00:00:00.000Z")
    );
    expect(grouped.get("2026-12")).toEqual(["2026-12-30", "2026-12-31"]);
    expect(grouped.get("2027-01")).toEqual(["2027-01-01", "2027-01-02"]);
  });
});
