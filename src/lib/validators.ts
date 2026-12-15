// Pure validation helpers shared across API routes and unit tests.

export function validateWeeklyOffPattern(
  mode: "FIXED" | "PREFERRED" | "ROTATIONAL",
  weeklyOffCount: number,
  preferredOffDays: number[]
): { valid: boolean; error?: string; normalizedDays: number[] } {
  if (!Number.isInteger(weeklyOffCount) || weeklyOffCount < 1 || weeklyOffCount > 3) {
    return {
      valid: false,
      error: "Weekly off count must be between 1 and 3 days per week.",
      normalizedDays: [],
    };
  }

  const uniqueDays = Array.from(new Set(preferredOffDays));
  for (const day of uniqueDays) {
    if (!Number.isInteger(day) || day < 0 || day > 6) {
      return {
        valid: false,
        error: "Preferred off days must use weekday numbers 0 (Sun) through 6 (Sat).",
        normalizedDays: [],
      };
    }
  }

  if (mode === "FIXED" && uniqueDays.length < weeklyOffCount) {
    return {
      valid: false,
      error: `Fixed weekly-off mode requires at least ${weeklyOffCount} selected off day(s).`,
      normalizedDays: uniqueDays,
    };
  }

  return { valid: true, normalizedDays: uniqueDays.sort((a, b) => a - b) };
}

export function validateDateRange(
  startDateStr: string,
  endDateStr: string
): { valid: boolean; error?: string; start?: Date; end?: Date } {
  const start = new Date(`${startDateStr}T00:00:00.000Z`);
  const end = new Date(`${endDateStr}T00:00:00.000Z`);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { valid: false, error: "Invalid start or end date." };
  }

  if (start > end) {
    return { valid: false, error: "Start date cannot be after end date." };
  }

  return { valid: true, start, end };
}

export function validatePodLeadCandidate(params: {
  employeeActive: boolean;
  employeePodId: string | null;
  targetPodId: string;
  alreadyLeadingPodId: string | null;
}): { valid: boolean; error?: string } {
  if (!params.employeeActive) {
    return {
      valid: false,
      error: "An inactive employee cannot be assigned as a Pod Lead.",
    };
  }
  if (
    params.alreadyLeadingPodId &&
    params.alreadyLeadingPodId !== params.targetPodId
  ) {
    return {
      valid: false,
      error: "This employee already leads another pod. Reassign that pod first.",
    };
  }
  return { valid: true };
}

export function canRedeemCompOff(params: {
  status: "AVAILABLE" | "USED" | "EXPIRED";
  usedLeaveRequestId: string | null;
  expiresAt: Date;
  targetDate: Date;
}): { valid: boolean; error?: string } {
  if (params.status !== "AVAILABLE" || params.usedLeaveRequestId) {
    return {
      valid: false,
      error: "This comp-off has already been used or is no longer available.",
    };
  }
  if (params.targetDate > params.expiresAt) {
    return {
      valid: false,
      error: "This comp-off expires before the requested leave date.",
    };
  }
  return { valid: true };
}

export function formatDateISO(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toISOString().slice(0, 10);
}
