import {
  getDayOfWeek,
  groupDatesIntoWeeks,
  resolveBrandProcessDayRequirement,
} from "./calendar";
import { repairAffectedDaysPlan, type ExistingRosterSnapshot } from "./repair";
import { validateRosterPlan } from "./validator";
import type {
  PlannedBrandAssignment,
  PlannedDayStatus,
  SchedulerBrandProcess,
  SchedulerEmployee,
  SchedulerHoliday,
  SchedulerInput,
  SchedulerLeave,
} from "./types";

// ------------------------------------------------------------------
// 1. Risk Dashboard: Coverage Risks & Vulnerable Brands
// ------------------------------------------------------------------

export type RiskLevel = "HIGH" | "MEDIUM" | "LOW";

export interface BrandRiskReportItem {
  brandId: string;
  brandName: string;
  podId: string | null;
  riskLevel: RiskLevel;
  riskScore: number; // higher = riskier
  primaryCount: number;
  processesTotal: number;
  processesWithoutBackup: number;
  upcomingLeaveExposure: number;
  reasons: string[];
}

export function computeBrandRiskReport(
  brandProcesses: SchedulerBrandProcess[],
  employees: SchedulerEmployee[],
  leaves: SchedulerLeave[]
): BrandRiskReportItem[] {
  const empById = new Map(employees.map((e) => [e.id, e]));
  const byBrand = new Map<string, SchedulerBrandProcess[]>();

  for (const bp of brandProcesses) {
    if (!bp.isActive) continue;
    byBrand.set(bp.brandId, [...(byBrand.get(bp.brandId) ?? []), bp]);
  }

  const report: BrandRiskReportItem[] = [];

  for (const [brandId, bps] of byBrand.entries()) {
    const primaryIds = new Set<string>();
    let processesWithoutBackup = 0;
    const exposedLeaves = new Set<string>();

    for (const bp of bps) {
      for (const a of bp.assignments) {
        if (a.assignmentType === "PRIMARY") {
          primaryIds.add(a.employeeId);
        }
      }
      const qualifiedBackups = bp.assignments.filter((a) => {
        if (a.assignmentType !== "BACKUP") return false;
        const emp = empById.get(a.employeeId);
        return Boolean(emp && emp.isActive && emp.skillProcessIds.includes(bp.processId));
      });
      if (qualifiedBackups.length === 0) {
        processesWithoutBackup++;
      }
    }

    for (const lv of leaves) {
      if (
        (lv.status === "APPROVED" || lv.status === "PENDING") &&
        primaryIds.has(lv.employeeId)
      ) {
        exposedLeaves.add(lv.id);
      }
    }

    const isSingleOperator = primaryIds.size <= 1;
    let riskScore = 0;
    const reasons: string[] = [];

    if (processesWithoutBackup > 0) {
      riskScore += processesWithoutBackup * 20;
      reasons.push(
        `${processesWithoutBackup} of ${bps.length} process(es) have no qualified named backup.`
      );
    }
    if (isSingleOperator) {
      riskScore += 20;
      const soleName = primaryIds.size === 1
        ? empById.get(Array.from(primaryIds)[0])?.name ?? "1 operator"
        : "No primary assigned";
      reasons.push(`Single-person dependency (${soleName} covers all processes).`);
    }
    if (exposedLeaves.size > 0) {
      riskScore += exposedLeaves.size * 15;
      reasons.push(
        `${exposedLeaves.size} upcoming/pending leave request(s) affect primary coverage.`
      );
    }
    if (reasons.length === 0) {
      reasons.push("Multi-operator or backed up on every process.");
    }

    const riskLevel: RiskLevel =
      processesWithoutBackup > 0 && (isSingleOperator || exposedLeaves.size > 0)
        ? "HIGH"
        : processesWithoutBackup > 0 || (isSingleOperator && exposedLeaves.size > 0)
          ? "MEDIUM"
          : "LOW";

    report.push({
      brandId,
      brandName: bps[0].brandName,
      podId: bps[0].brandPodId,
      riskLevel,
      riskScore,
      primaryCount: primaryIds.size,
      processesTotal: bps.length,
      processesWithoutBackup,
      upcomingLeaveExposure: exposedLeaves.size,
      reasons,
    });
  }

  return report.sort(
    (a, b) => b.riskScore - a.riskScore || a.brandName.localeCompare(b.brandName)
  );
}

// ------------------------------------------------------------------
// 2. Employee Fairness Score (Weekly Offs & Extra Work)
// ------------------------------------------------------------------

export interface FairnessScoreItem {
  employeeId: string;
  employeeName: string;
  podId: string | null;
  score: number; // 0..100
  workingDays: number;
  weeklyOffs: number;
  holidaysOff: number;
  leaveDays: number;
  replacementShifts: number;
  holidaysWorked: number;
  preferencesBroken: number;
  avgDailyLoad: number;
  dailyWorkloadLimit: number;
  summary: string;
}

export function computeFairnessScores(params: {
  dates: string[];
  employees: SchedulerEmployee[];
  dayStatuses: PlannedDayStatus[];
  brandAssignments: PlannedBrandAssignment[];
  brandProcesses: SchedulerBrandProcess[];
  holidays: SchedulerHoliday[];
}): FairnessScoreItem[] {
  const {
    dates,
    employees,
    dayStatuses,
    brandAssignments,
    brandProcesses,
    holidays,
  } = params;

  const activeEmployees = employees.filter((e) => e.isActive);
  const bpWeight = new Map(brandProcesses.map((bp) => [bp.id, bp.workloadWeight]));
  const holidaySet = new Set(holidays.filter((h) => !h.isOptional).map((h) => h.date));
  const weeksCount = Math.max(1, groupDatesIntoWeeks(dates).filter((w) => w.length >= 6).length);

  const rawMetrics = activeEmployees.map((emp) => {
    const statuses = dayStatuses.filter((s) => s.employeeId === emp.id);
    const assigns = brandAssignments.filter((a) => a.employeeId === emp.id);

    const workingDays = statuses.filter((s) => s.statusCode === "W").length;
    const weeklyOffs = statuses.filter((s) => s.statusCode === "WO").length;
    const holidaysOff = statuses.filter((s) => s.statusCode === "H").length;
    const leaveDays = statuses.filter(
      (s) => s.statusCode === "L" || s.statusCode === "CO"
    ).length;

    const replacementDates = new Set(
      assigns.filter((a) => a.isReplacement).map((a) => a.date)
    );
    const replacementShifts = replacementDates.size;

    const holidaysWorked = statuses.filter(
      (s) => s.statusCode === "W" && holidaySet.has(s.date)
    ).length;

    const preferencesBroken = statuses.filter(
      (s) =>
        s.statusCode === "W" &&
        (emp.weeklyOffMode === "FIXED" || emp.weeklyOffMode === "PREFERRED") &&
        emp.preferredOffDays.includes(getDayOfWeek(s.date))
    ).length;

    const totalLoad = assigns.reduce(
      (sum, a) => sum + (bpWeight.get(a.brandProcessId) ?? 1),
      0
    );
    const avgDailyLoad =
      workingDays > 0 ? Number((totalLoad / workingDays).toFixed(2)) : 0;

    return {
      emp,
      workingDays,
      weeklyOffs,
      holidaysOff,
      leaveDays,
      replacementShifts,
      holidaysWorked,
      preferencesBroken,
      avgDailyLoad,
    };
  });

  const avgReplacements =
    rawMetrics.reduce((s, m) => s + m.replacementShifts, 0) /
    Math.max(1, rawMetrics.length);

  return rawMetrics
    .map((m) => {
      let score = 100;
      const notes: string[] = [];

      const expectedMinOffs = weeksCount * m.emp.weeklyOffCount;
      if (m.weeklyOffs < expectedMinOffs) {
        const deficit = expectedMinOffs - m.weeklyOffs;
        score -= deficit * 15;
        notes.push(`${m.weeklyOffs}/${expectedMinOffs} target weekly offs`);
      } else {
        notes.push(`${m.weeklyOffs} weekly offs`);
      }

      const extraCoverDelta = Math.max(0, m.replacementShifts - avgReplacements);
      if (extraCoverDelta >= 1) {
        score -= Math.min(20, Math.round(extraCoverDelta * 4));
        notes.push(`${m.replacementShifts} cover shift(s) above team avg`);
      }

      if (m.holidaysWorked > 0) {
        score -= m.holidaysWorked * 5;
        notes.push(`worked ${m.holidaysWorked} holiday(s)`);
      }

      if (m.preferencesBroken > 0) {
        score -= Math.min(20, m.preferencesBroken * 5);
        notes.push(`${m.preferencesBroken} preferred off(s) overridden`);
      }

      const loadRatio =
        m.emp.dailyWorkloadLimit > 0
          ? m.avgDailyLoad / m.emp.dailyWorkloadLimit
          : 0;
      if (loadRatio > 0.9) {
        score -= 10;
        notes.push("near max daily workload");
      }

      return {
        employeeId: m.emp.id,
        employeeName: m.emp.name,
        podId: m.emp.podId,
        score: Math.max(0, Math.min(100, Math.round(score))),
        workingDays: m.workingDays,
        weeklyOffs: m.weeklyOffs,
        holidaysOff: m.holidaysOff,
        leaveDays: m.leaveDays,
        replacementShifts: m.replacementShifts,
        holidaysWorked: m.holidaysWorked,
        preferencesBroken: m.preferencesBroken,
        avgDailyLoad: m.avgDailyLoad,
        dailyWorkloadLimit: m.emp.dailyWorkloadLimit,
        summary: notes.join(" · "),
      };
    })
    .sort((a, b) => a.score - b.score || a.employeeName.localeCompare(b.employeeName));
}

// ------------------------------------------------------------------
// 3. Ranked Backup / Replacement Recommendations
// ------------------------------------------------------------------

export interface ReplacementCandidate {
  employeeId: string;
  employeeName: string;
  podId: string | null;
  score: number;
  currentLoad: number;
  projectedLoad: number;
  dailyWorkloadLimit: number;
  currentStatus: string;
  requiresWoSwap: boolean;
  reasons: string[];
}

export function rankReplacementCandidates(params: {
  brandProcess: SchedulerBrandProcess;
  dateStr: string;
  dates: string[];
  employees: SchedulerEmployee[];
  brandProcesses: SchedulerBrandProcess[];
  dayStatuses: PlannedDayStatus[];
  brandAssignments: PlannedBrandAssignment[];
  leaves: SchedulerLeave[];
  holidays: SchedulerHoliday[];
}): ReplacementCandidate[] {
  const {
    brandProcess,
    dateStr,
    dates,
    employees,
    brandProcesses,
    dayStatuses,
    brandAssignments,
    leaves,
    holidays,
  } = params;

  const bpWeightMap = new Map(brandProcesses.map((b) => [b.id, b.workloadWeight]));
  const statusMap = new Map(
    dayStatuses.map((s) => [`${s.employeeId}::${s.date}`, s.statusCode])
  );
  const weeks = groupDatesIntoWeeks(dates);
  const targetWeek = weeks.find((w) => w.includes(dateStr)) ?? [dateStr];

  const fairness = computeFairnessScores({
    dates,
    employees,
    dayStatuses,
    brandAssignments,
    brandProcesses,
    holidays,
  });
  const fairnessByEmp = new Map(fairness.map((f) => [f.employeeId, f.score]));

  const backupPriority = new Map<string, number>();
  for (const a of brandProcess.assignments) {
    if (a.assignmentType === "BACKUP") {
      backupPriority.set(a.employeeId, a.priority);
    }
  }

  const alreadyAssignedOnDate = new Set(
    brandAssignments
      .filter((a) => a.brandProcessId === brandProcess.id && a.date === dateStr)
      .map((a) => a.employeeId)
  );

  const onApprovedLeaveOnDate = new Set(
    leaves
      .filter(
        (lv) =>
          lv.status === "APPROVED" &&
          dateStr >= lv.startDate &&
          dateStr <= lv.endDate
      )
      .map((lv) => lv.employeeId)
  );

  const candidates: ReplacementCandidate[] = [];

  for (const emp of employees) {
    if (!emp.isActive) continue;
    if (!emp.skillProcessIds.includes(brandProcess.processId)) continue;
    if (alreadyAssignedOnDate.has(emp.id)) continue;
    if (onApprovedLeaveOnDate.has(emp.id)) continue;

    const currentStatus = statusMap.get(`${emp.id}::${dateStr}`) ?? "W";
    if (currentStatus === "L" || currentStatus === "CO") continue;

    // Cross-brand daily workload limit hard check
    const currentLoad = brandAssignments
      .filter((a) => a.employeeId === emp.id && a.date === dateStr)
      .reduce((sum, a) => sum + (bpWeightMap.get(a.brandProcessId) ?? 1), 0);
    const projectedLoad = currentLoad + brandProcess.workloadWeight;
    if (projectedLoad > emp.dailyWorkloadLimit) continue;

    // Weekly-off hard check: if employee is WO on dateStr, only eligible if they still keep >= 1 WO in that week
    let requiresWoSwap = false;
    if (currentStatus === "WO") {
      const woInWeek = targetWeek.filter(
        (d) => statusMap.get(`${emp.id}::${d}`) === "WO"
      ).length;
      const idleWorkingDaysInWeek = targetWeek.filter((d) => {
        if (d === dateStr) return false;
        if (statusMap.get(`${emp.id}::${d}`) !== "W") return false;
        return !brandAssignments.some((a) => a.employeeId === emp.id && a.date === d);
      }).length;
      if (woInWeek < 2 && idleWorkingDaysInWeek === 0) {
        continue; // Would violate >= 1 WO/week hard rule
      }
      requiresWoSwap = true;
    }

    let score = 0;
    const reasons: string[] = [];

    const bPriority = backupPriority.get(emp.id);
    if (bPriority !== undefined) {
      const pts = Math.max(25, 45 - (bPriority - 1) * 5);
      score += pts;
      reasons.push(`Named Backup #${bPriority} (+${pts})`);
    }

    if (emp.podId && emp.podId === brandProcess.brandPodId) {
      score += 25;
      reasons.push("Same Pod (+25)");
    }

    const spareCapacity = emp.dailyWorkloadLimit - projectedLoad;
    const capPts = Math.min(20, spareCapacity * 5);
    score += capPts;
    reasons.push(
      `Workload ${projectedLoad}/${emp.dailyWorkloadLimit} after cover (+${capPts})`
    );

    if (currentStatus === "W" || currentStatus === "H") {
      score += 15;
      reasons.push(
        currentStatus === "H" ? "Holiday standby (+15)" : "Already scheduled W (+15)"
      );
    } else if (requiresWoSwap) {
      score -= 10;
      reasons.push("On Weekly Off — requires WO swap (-10)");
    }

    const fScore = fairnessByEmp.get(emp.id) ?? 80;
    const fPts = Math.round(fScore / 10);
    score += fPts;
    reasons.push(`Fairness ${fScore}/100 (+${fPts})`);

    candidates.push({
      employeeId: emp.id,
      employeeName: emp.name,
      podId: emp.podId,
      score,
      currentLoad,
      projectedLoad,
      dailyWorkloadLimit: emp.dailyWorkloadLimit,
      currentStatus,
      requiresWoSwap,
      reasons,
    });
  }

  return candidates.sort(
    (a, b) => b.score - a.score || a.employeeName.localeCompare(b.employeeName)
  );
}

// ------------------------------------------------------------------
// 4. Read-Only "What-If" Leave Simulator
// ------------------------------------------------------------------

export interface WhatIfSimulationResult {
  impactLevel: "SAFE" | "RISKY" | "BLOCKED";
  affectedDates: string[];
  newGapsCount: number;
  newGaps: Array<{ date: string; title: string; explanation: string }>;
  coveredChanges: Array<{
    date: string;
    brandName: string;
    processCode: string;
    coveredBy: string;
  }>;
  summary: string;
}

export function simulateLeaveImpact(
  input: SchedulerInput,
  existingSnapshot: ExistingRosterSnapshot,
  hypotheticalLeave: {
    employeeId: string;
    startDate: string;
    endDate: string;
    leaveType: SchedulerLeave["leaveType"];
  }
): WhatIfSimulationResult {
  const datesInMonth = input.employees.length > 0
    ? Array.from(new Set(existingSnapshot.dayStatuses.map((s) => s.date))).sort()
    : [];
  const affectedDates = datesInMonth.filter(
    (d) => d >= hypotheticalLeave.startDate && d <= hypotheticalLeave.endDate
  );

  if (affectedDates.length === 0) {
    return {
      impactLevel: "SAFE",
      affectedDates: [],
      newGapsCount: 0,
      newGaps: [],
      coveredChanges: [],
      summary: "No roster dates in this month overlap the requested leave.",
    };
  }

  // Baseline conflicts on affected dates
  const baselineConflicts = validateRosterPlan({
    dates: datesInMonth,
    employees: input.employees,
    brandProcesses: input.brandProcesses,
    leaves: input.leaves,
    holidays: input.holidays,
    dayStatuses: existingSnapshot.dayStatuses,
    brandAssignments: existingSnapshot.brandAssignments,
  });
  const baselineGapKeys = new Set(
    baselineConflicts
      .filter((c) => c.severity === "GAP")
      .map((c) => `${c.date}::${c.conflictType}::${c.brandProcessId ?? ""}`)
  );

  // Clone input & snapshot and run read-only repair in memory
  const simulatedInput: SchedulerInput = {
    ...input,
    leaves: [
      ...input.leaves,
      {
        id: "__sim__",
        employeeId: hypotheticalLeave.employeeId,
        startDate: hypotheticalLeave.startDate,
        endDate: hypotheticalLeave.endDate,
        leaveType: hypotheticalLeave.leaveType,
        status: "APPROVED",
        reason: "What-if simulation",
      },
    ],
  };

  // Clear manual override on the simulating employee's dates so repair evaluates true absence
  const clonedSnapshot: ExistingRosterSnapshot = {
    dayStatuses: existingSnapshot.dayStatuses.map((ds) =>
      ds.employeeId === hypotheticalLeave.employeeId && affectedDates.includes(ds.date)
        ? { ...ds, isManualOverride: false }
        : { ...ds }
    ),
    brandAssignments: existingSnapshot.brandAssignments.filter(
      (a) =>
        !(
          a.employeeId === hypotheticalLeave.employeeId &&
          affectedDates.includes(a.date)
        )
    ),
  };

  const simulated = repairAffectedDaysPlan(
    simulatedInput,
    clonedSnapshot,
    affectedDates
  );

  const newGaps = simulated.conflicts
    .filter(
      (c) =>
        c.severity === "GAP" &&
        affectedDates.includes(c.date) &&
        !baselineGapKeys.has(
          `${c.date}::${c.conflictType}::${c.brandProcessId ?? ""}`
        )
    )
    .map((c) => ({
      date: c.date,
      title: c.title,
      explanation: c.explanation,
    }));

  const empNameById = new Map(input.employees.map((e) => [e.id, e.name]));
  const bpById = new Map(input.brandProcesses.map((b) => [b.id, b]));
  const prevAssignedSet = new Set(
    existingSnapshot.brandAssignments.map(
      (a) => `${a.brandProcessId}::${a.employeeId}::${a.date}`
    )
  );

  const coveredChanges = simulated.brandAssignments
    .filter(
      (a) =>
        affectedDates.includes(a.date) &&
        !prevAssignedSet.has(`${a.brandProcessId}::${a.employeeId}::${a.date}`)
    )
    .map((a) => {
      const bp = bpById.get(a.brandProcessId);
      return {
        date: a.date,
        brandName: bp?.brandName ?? "Brand",
        processCode: bp?.processCode ?? "",
        coveredBy: empNameById.get(a.employeeId) ?? a.employeeId,
      };
    });

  const impactLevel =
    newGaps.length > 0
      ? "BLOCKED"
      : coveredChanges.length > 0
        ? "RISKY"
        : "SAFE";

  const summary =
    newGaps.length > 0
      ? `Creates ${newGaps.length} new coverage gap(s) across ${affectedDates.length} day(s).`
      : coveredChanges.length > 0
        ? `Coverable with ${coveredChanges.length} replacement assignment(s) across ${affectedDates.length} day(s).`
        : `Safe: no brand-process coverage is impacted on ${affectedDates.length} day(s).`;

  return {
    impactLevel,
    affectedDates,
    newGapsCount: newGaps.length,
    newGaps,
    coveredChanges,
    summary,
  };
}

// ------------------------------------------------------------------
// 5. Leave-Friendly Calendar (Safe / Risky / Blocked per Day)
// ------------------------------------------------------------------

export interface LeaveCalendarDay {
  date: string;
  status: "SAFE" | "RISKY" | "BLOCKED";
  reason: string;
}

export function computeLeaveFriendlyCalendar(
  input: SchedulerInput,
  existingSnapshot: ExistingRosterSnapshot,
  employeeId: string
): LeaveCalendarDay[] {
  const dates = Array.from(
    new Set(existingSnapshot.dayStatuses.map((s) => s.date))
  ).sort();
  const holidayByDate = new Map(input.holidays.map((h) => [h.date, h]));
  const bpById = new Map(input.brandProcesses.map((b) => [b.id, b]));
  const statusByDate = new Map(
    existingSnapshot.dayStatuses
      .filter((s) => s.employeeId === employeeId)
      .map((s) => [s.date, s.statusCode])
  );

  const result: LeaveCalendarDay[] = [];

  for (const dateStr of dates) {
    const code = statusByDate.get(dateStr) ?? "W";

    if (code === "L" || code === "CO") {
      result.push({
        date: dateStr,
        status: "BLOCKED",
        reason: "Already on approved leave / comp-off.",
      });
      continue;
    }

    if (code === "WO" || code === "H") {
      result.push({
        date: dateStr,
        status: "SAFE",
        reason:
          code === "WO"
            ? "Already scheduled as Weekly Off (WO)."
            : "Public Holiday off (H) — no open brand duties.",
      });
      continue;
    }

    const empAssignments = existingSnapshot.brandAssignments.filter(
      (a) => a.employeeId === employeeId && a.date === dateStr
    );

    if (empAssignments.length === 0) {
      result.push({
        date: dateStr,
        status: "SAFE",
        reason: "No brand-process duties assigned on this date.",
      });
      continue;
    }

    // Check if every assigned open brand-process has a valid replacement candidate
    let blockedReason: string | null = null;
    let riskyReason: string | null = null;

    for (const a of empAssignments) {
      const bp = bpById.get(a.brandProcessId);
      if (!bp) continue;
      const req = resolveBrandProcessDayRequirement(bp, dateStr, holidayByDate);
      if (!req.isOpen) continue;

      const candidates = rankReplacementCandidates({
        brandProcess: bp,
        dateStr,
        dates,
        employees: input.employees,
        brandProcesses: input.brandProcesses,
        dayStatuses: existingSnapshot.dayStatuses,
        brandAssignments: existingSnapshot.brandAssignments,
        leaves: input.leaves,
        holidays: input.holidays,
      });

      if (candidates.length === 0) {
        blockedReason = `No qualified replacement with capacity for ${bp.brandName} (${bp.processCode}).`;
        break;
      }

      const best = candidates[0];
      const isNamedBackup = bp.assignments.some(
        (rule) =>
          rule.employeeId === best.employeeId && rule.assignmentType === "BACKUP"
      );
      if (!isNamedBackup || best.requiresWoSwap) {
        riskyReason = `Cover for ${bp.brandName} (${bp.processCode}) relies on ${best.employeeName} (${
          best.requiresWoSwap ? "requires WO swap" : "ad-hoc cover, not named backup"
        }).`;
      }
    }

    if (blockedReason) {
      result.push({ date: dateStr, status: "BLOCKED", reason: blockedReason });
    } else if (riskyReason) {
      result.push({ date: dateStr, status: "RISKY", reason: riskyReason });
    } else {
      result.push({
        date: dateStr,
        status: "SAFE",
        reason: "Named qualified backup(s) available with spare capacity.",
      });
    }
  }

  return result;
}
