// Pure domain helpers for bandwidth calculation, manager-controlled brand status,
// roster conflict classification, team fairness, and role-scoped brand visibility.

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
  backupCount?: number;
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

export type BrandComputedStatus =
  | "NOT_STARTED"
  | "ONGOING"
  | "ON_HOLD"
  | "COMPLETED"
  | "INACTIVE";

export const BRAND_STATUS_HUMAN_LABELS: Record<BrandComputedStatus, string> = {
  ONGOING: "Ongoing",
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

/**
 * Resolves manager-controlled brand operational status without inferring from
 * staffing or assignments. Supports ONGOING, NOT_STARTED, COMPLETED, ON_HOLD, INACTIVE.
 */
export function computeBrandWorkStatus(params: {
  isActive: boolean;
  manualStatus: BrandComputedStatus | null;
}): BrandComputedStatus {
  if (!params.isActive || params.manualStatus === "INACTIVE") {
    return "INACTIVE";
  }
  return params.manualStatus ?? "NOT_STARTED";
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
 * assignment (PRIMARY/BACKUP) or active roster cover assignment regardless of pod.
 */
export function filterBrandsForViewer<
  T extends {
    brandProcesses: Array<{
      isActive?: boolean;
      assignments: Array<{ employeeId: string }>;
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

    if ((b.rosterEmployeeIds ?? []).includes(viewerEmployeeId)) return true;

    return false;
  });
}
