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
