// Pure domain helpers for bandwidth calculation, brand work status, and task duration metrics.

export type AvailabilityStatus =
  | "AVAILABLE"
  | "PARTIALLY_AVAILABLE"
  | "FULLY_OCCUPIED"
  | "ON_LEAVE"
  | "INACTIVE";

export interface BandwidthResult {
  activeWorkload: number;
  dailyWorkloadLimit: number;
  remainingBandwidth: number;
  occupiedPercent: number;
  availablePercent: number;
  isFreeToAssign: boolean;
  availabilityStatus: AvailabilityStatus;
}

export const PRIORITY_HUMAN_LABELS: Record<
  "URGENT" | "HIGH" | "MEDIUM" | "LOW",
  string
> = {
  URGENT: "Urgent",
  HIGH: "High",
  MEDIUM: "Normal",
  LOW: "Low",
};

export const BRAND_STATUS_HUMAN_LABELS: Record<BrandComputedStatus, string> = {
  ONGOING: "Work in progress",
  NOT_STARTED: "Not started",
  ON_HOLD: "On hold",
  COMPLETED: "Completed",
  INACTIVE: "Inactive",
};

export function computeEmployeeBandwidth(params: {
  isActive: boolean;
  onApprovedLeave: boolean;
  activeWorkload: number;
  dailyWorkloadLimit: number;
}): BandwidthResult {
  const { isActive, onApprovedLeave, activeWorkload, dailyWorkloadLimit } = params;
  const safeLimit = Math.max(1, dailyWorkloadLimit);
  const rawRemaining = Math.max(0, safeLimit - activeWorkload);
  const occupiedPercent = Math.min(100, Math.round((activeWorkload / safeLimit) * 100));

  let availabilityStatus: AvailabilityStatus;
  let remainingBandwidth = rawRemaining;
  let availablePercent = Math.max(0, 100 - occupiedPercent);

  if (!isActive) {
    availabilityStatus = "INACTIVE";
    remainingBandwidth = 0;
    availablePercent = 0;
  } else if (onApprovedLeave) {
    availabilityStatus = "ON_LEAVE";
    remainingBandwidth = 0;
    availablePercent = 0;
  } else if (rawRemaining === 0) {
    availabilityStatus = "FULLY_OCCUPIED";
  } else if (occupiedPercent <= 50) {
    availabilityStatus = "AVAILABLE";
  } else {
    availabilityStatus = "PARTIALLY_AVAILABLE";
  }

  const isFreeToAssign = isActive && !onApprovedLeave && occupiedPercent < 70 && rawRemaining > 0;

  return {
    activeWorkload,
    dailyWorkloadLimit: safeLimit,
    remainingBandwidth,
    occupiedPercent,
    availablePercent,
    isFreeToAssign,
    availabilityStatus,
  };
}

export type BrandComputedStatus =
  | "NOT_STARTED"
  | "ONGOING"
  | "ON_HOLD"
  | "COMPLETED"
  | "INACTIVE";

export function computeBrandWorkStatus(params: {
  isActive: boolean;
  manualStatus: BrandComputedStatus | null;
  tasks: Array<{ status: string }>;
}): BrandComputedStatus {
  if (!params.isActive || params.manualStatus === "INACTIVE") {
    return "INACTIVE";
  }
  if (params.manualStatus === "ON_HOLD") {
    return "ON_HOLD";
  }
  if (params.manualStatus === "COMPLETED") {
    return "COMPLETED";
  }
  if (params.manualStatus === "ONGOING") {
    return "ONGOING";
  }

  const tasks = params.tasks;
  if (tasks.length === 0) {
    return "NOT_STARTED";
  }

  const hasActiveWork = tasks.some(
    (t) =>
      t.status === "IN_PROGRESS" ||
      t.status === "BLOCKED" ||
      t.status === "UNDER_REVIEW"
  );
  if (hasActiveWork) {
    return "ONGOING";
  }

  const allCompleted = tasks.every((t) => t.status === "COMPLETED");
  if (allCompleted) {
    return "COMPLETED";
  }

  return "NOT_STARTED";
}

export interface TaskDurationMetrics {
  estimatedMinutes: number;
  actualMinutes: number;
  remainingMinutes: number;
  plannedMinutesCovered: number;
  additionalMinutes: number;
  isNotStarted: boolean;
  missedStartDate: boolean;
  isOverrun: boolean;
  isOverdue: boolean;
  plannedBarPercent: number;
  overrunBarPercent: number;
  startDateIso: string | null;
  deadlineIso: string | null;
}

export function computeTaskDurationMetrics(params: {
  status: string;
  estimatedMinutes: number;
  actualMinutes: number;
  remainingMinutes?: number | null;
  startDate?: string | null;
  deadline?: string | null;
  todayIso?: string;
}): TaskDurationMetrics {
  const est = Math.max(1, params.estimatedMinutes);
  const act = Math.max(0, params.actualMinutes);
  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);
  const rem =
    params.remainingMinutes !== undefined && params.remainingMinutes !== null
      ? Math.max(0, params.remainingMinutes)
      : params.status === "COMPLETED"
        ? 0
        : Math.max(0, est - act);

  const startDateIso = params.startDate ? params.startDate.slice(0, 10) : null;
  const deadlineIso = params.deadline ? params.deadline.slice(0, 10) : null;

  const isNotStarted = params.status === "NOT_STARTED" && act === 0;
  // Red indicator when not started by its start date (or if unstarted without a future start date)
  const missedStartDate = Boolean(
    isNotStarted && (!startDateIso || startDateIso <= todayIso)
  );
  const additionalMinutes = Math.max(0, act - est);
  const plannedMinutesCovered = isNotStarted ? 0 : Math.min(act, est);
  const isOverrun = additionalMinutes > 0;
  const isOverdue = Boolean(
    params.status !== "COMPLETED" && deadlineIso && deadlineIso < todayIso
  );

  // Scale percentages relative to max(estimated, actual) so green + orange fit cleanly in 100%
  const scaleTotal = Math.max(est, act);
  const plannedBarPercent = isNotStarted
    ? 0
    : Math.round((plannedMinutesCovered / scaleTotal) * 100);
  const overrunBarPercent = isOverrun ? 100 - plannedBarPercent : 0;

  return {
    estimatedMinutes: est,
    actualMinutes: act,
    remainingMinutes: rem,
    plannedMinutesCovered,
    additionalMinutes,
    isNotStarted,
    missedStartDate,
    isOverrun,
    isOverdue,
    plannedBarPercent,
    overrunBarPercent,
    startDateIso,
    deadlineIso,
  };
}

export function formatMinutesAsHours(minutes: number): string {
  const hrs = minutes / 60;
  if (Number.isInteger(hrs)) return `${hrs}h`;
  return `${hrs.toFixed(1)}h`;
}

/**
 * Computes the rounded team fairness score average (0..100).
 * Reads `score` (returned by computeFairnessScores) or `fairnessScore` safely
 * and returns `null` when no valid scores are available so the UI never displays NaN.
 */
export function computeTeamFairnessAverage(
  items: Array<{ score?: number | null; fairnessScore?: number | null }> | null | undefined
): number | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  const validScores = items
    .map((item) => item?.score ?? item?.fairnessScore)
    .filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  if (validScores.length === 0) return null;
  const total = validScores.reduce((sum, val) => sum + val, 0);
  return Math.max(0, Math.min(100, Math.round(total / validScores.length)));
}

function toIsoDate(value: Date | string): string {
  return typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);
}

/**
 * Shared monthly attendance aggregation used by both Employee Dashboard (/api/overview)
 * and the Attendance page (/api/attendance) so Present / Absent / Leave counts never drift.
 */
export function computeMonthlyAttendanceCounts(params: {
  monthKey: string; // YYYY-MM
  records: Array<{ date: Date | string; status: string }>;
  approvedLeaves?: Array<{ startDate: Date | string; endDate: Date | string }>;
}) {
  const { monthKey, records, approvedLeaves = [] } = params;
  const [yNum, mNum] = monthKey.split("-").map(Number);
  const daysInMonth =
    Number.isFinite(yNum) && Number.isFinite(mNum)
      ? new Date(Date.UTC(yNum, mNum, 0)).getUTCDate()
      : 31;

  const monthRecords = records.filter((r) => toIsoDate(r.date).startsWith(`${monthKey}-`));

  let presentExactCount = 0;
  let lateCount = 0;
  let halfDayCount = 0;
  let absentCount = 0;

  for (const r of monthRecords) {
    if (r.status === "PRESENT") presentExactCount++;
    else if (r.status === "LATE") lateCount++;
    else if (r.status === "HALF_DAY") halfDayCount++;
    else if (r.status === "ABSENT") absentCount++;
  }

  // Present this month matches Employee Dashboard check-ins (Present + Late + Half day)
  const presentCount = presentExactCount + lateCount + halfDayCount;

  const leaveDates: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${monthKey}-${String(d).padStart(2, "0")}`;
    const coveredByLeave = approvedLeaves.some((l) => {
      const s = toIsoDate(l.startDate);
      const e = toIsoDate(l.endDate);
      return iso >= s && iso <= e;
    });
    if (coveredByLeave) {
      leaveDates.push(iso);
    }
  }

  return {
    monthKey,
    daysInMonth,
    presentCount,
    presentExactCount,
    lateCount,
    halfDayCount,
    absentCount,
    leaveCount: leaveDates.length,
    leaveDates,
  };
}

export const COVERAGE_GAP_CONFLICT_TYPES = new Set([
  "NO_ONE_AVAILABLE",
  "UNDERSTAFFED",
]);

export const RULE_WARNING_CONFLICT_TYPES = new Set([
  "WEEKLY_OFF_VIOLATION",
  "EXCESS_WORKLOAD",
  "LEAVE_CLASH",
]);

/**
 * Separates genuine uncovered-process days from rule warnings, standing backup warnings,
 * and soft preference notes so UI counters never equate backup warnings with coverage gaps.
 */
export function classifyRosterConflicts<T extends { conflictType: string }>(conflicts: T[]) {
  const coverageGaps: T[] = [];
  const ruleIssues: T[] = [];
  const backupWarnings: T[] = [];
  const preferenceNotes: T[] = [];

  for (const c of conflicts) {
    if (COVERAGE_GAP_CONFLICT_TYPES.has(c.conflictType)) {
      coverageGaps.push(c);
    } else if (RULE_WARNING_CONFLICT_TYPES.has(c.conflictType)) {
      ruleIssues.push(c);
    } else if (c.conflictType === "NO_BACKUP_RISK") {
      backupWarnings.push(c);
    } else {
      preferenceNotes.push(c);
    }
  }

  return {
    coverageGaps,
    ruleIssues,
    backupWarnings,
    preferenceNotes,
  };
}

/**
 * Filters brands by viewer access rules:
 * Managers see all brands; Employees see brands where they hold an active process
 * assignment (PRIMARY/BACKUP), task assignment, or active roster cover assignment
 * regardless of pod boundaries.
 */
export function filterBrandsForViewer<
  T extends {
    brandProcesses: Array<{
      isActive?: boolean;
      assignments: Array<{ employeeId: string }>;
    }>;
    tasks?: Array<{
      assignments?: Array<{ employeeId: string }>;
    }>;
    rosterEmployeeIds?: string[];
  },
>(params: { brands: T[]; viewerRole: string; viewerEmployeeId?: string | null }): T[] {
  const { brands, viewerRole, viewerEmployeeId } = params;
  if (viewerRole !== "Employee") return brands;
  if (!viewerEmployeeId) return [];

  return brands.filter((b) => {
    const assignedToBp = b.brandProcesses.some(
      (bp) =>
        bp.isActive !== false &&
        bp.assignments.some((a) => a.employeeId === viewerEmployeeId)
    );
    if (assignedToBp) return true;

    const assignedToTask = (b.tasks ?? []).some((t) =>
      (t.assignments ?? []).some((a) => a.employeeId === viewerEmployeeId)
    );
    if (assignedToTask) return true;

    if ((b.rosterEmployeeIds ?? []).includes(viewerEmployeeId)) return true;

    return false;
  });
}

export function isTaskOverdue(
  task: { deadline: Date | string | null; status: string },
  todayIso = new Date().toISOString().slice(0, 10)
): boolean {
  if (!task.deadline || task.status === "COMPLETED") return false;
  return toIsoDate(task.deadline) < todayIso;
}

export function getTaskOverdueDays(
  deadline: Date | string | null,
  todayIso = new Date().toISOString().slice(0, 10)
): number {
  if (!deadline) return 0;
  const dueIso = toIsoDate(deadline);
  if (dueIso >= todayIso) return 0;
  const dueMs = Date.parse(`${dueIso}T00:00:00.000Z`);
  const todayMs = Date.parse(`${todayIso}T00:00:00.000Z`);
  if (!Number.isFinite(dueMs) || !Number.isFinite(todayMs)) return 0;
  return Math.max(0, Math.round((todayMs - dueMs) / 86400000));
}
