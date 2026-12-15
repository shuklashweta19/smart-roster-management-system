import type {
  SchedulerBrandProcess,
  SchedulerHoliday,
} from "./types";

/**
 * Formats year + month (1-12) into "YYYY-MM".
 */
export function toMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * Returns all calendar dates in a given month as sorted "YYYY-MM-DD" strings (UTC).
 */
export function getMonthDates(year: number, month: number): string[] {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dates: string[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    dates.push(
      `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
    );
  }
  return dates;
}

/**
 * Returns weekday index (0 = Sunday .. 6 = Saturday) for an ISO "YYYY-MM-DD" date.
 */
export function getDayOfWeek(dateStr: string): number {
  return new Date(`${dateStr}T00:00:00.000Z`).getUTCDay();
}

/**
 * Adds N days to an ISO "YYYY-MM-DD" date and returns "YYYY-MM-DD".
 */
export function addDaysISO(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Expands an inclusive [startDate, endDate] range into YYYY-MM-DD strings grouped by YYYY-MM.
 */
export function groupDateRangeByMonth(
  startDate: Date,
  endDate: Date
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const cursor = new Date(startDate);
  cursor.setUTCHours(0, 0, 0, 0);
  const end = new Date(endDate);
  end.setUTCHours(0, 0, 0, 0);

  while (cursor <= end) {
    const iso = cursor.toISOString().slice(0, 10);
    const monthKey = iso.slice(0, 7);
    map.set(monthKey, [...(map.get(monthKey) ?? []), iso]);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return map;
}

/**
 * Groups a sorted list of month dates into Sunday-to-Saturday week buckets.
 */
export function groupDatesIntoWeeks(dates: string[]): string[][] {
  const weeks: string[][] = [];
  let current: string[] = [];

  for (const dateStr of dates) {
    const dow = getDayOfWeek(dateStr);
    if (dow === 0 && current.length > 0) {
      weeks.push(current);
      current = [];
    }
    current.push(dateStr);
  }
  if (current.length > 0) {
    weeks.push(current);
  }
  return weeks;
}

export interface DayCoverageRequirement {
  isOpen: boolean;
  requiredStaff: number;
  reason: string;
  isPublicHoliday: boolean;
}

/**
 * Resolves whether a brand-process operates on a specific date and how many
 * staff are required, factoring in:
 * 1. Date-specific overrides (highest priority)
 * 2. Brand-process operating calendar (365 / Daily except Holidays / Off Sundays & Holidays)
 * 3. Non-optional public holidays
 */
export function resolveBrandProcessDayRequirement(
  bp: SchedulerBrandProcess,
  dateStr: string,
  holidayByDate: Map<string, SchedulerHoliday>
): DayCoverageRequirement {
  if (!bp.isActive) {
    return {
      isOpen: false,
      requiredStaff: 0,
      reason: "Brand-process is inactive.",
      isPublicHoliday: false,
    };
  }

  const holiday = holidayByDate.get(dateStr);
  const isMandatoryHoliday = Boolean(holiday && !holiday.isOptional);
  const override = bp.overrides.find((ov) => ov.date === dateStr);

  // 1. Date-specific override takes precedence over standard calendar
  if (override) {
    if (!override.isOpen) {
      return {
        isOpen: false,
        requiredStaff: 0,
        reason: override.reason
          ? `Closed by override: ${override.reason}`
          : "Closed by date-specific override.",
        isPublicHoliday: isMandatoryHoliday,
      };
    }
    const staff = override.minStaffOverride ?? bp.minStaff;
    return {
      isOpen: staff > 0,
      requiredStaff: Math.max(0, staff),
      reason: override.reason
        ? `Override (${staff} staff): ${override.reason}`
        : `Open by override (${staff} staff required).`,
      isPublicHoliday: isMandatoryHoliday,
    };
  }

  // 2. Standard brand-process calendar rules
  const dow = getDayOfWeek(dateStr);
  if (bp.calendarType === "DAYS_365") {
    return {
      isOpen: true,
      requiredStaff: bp.minStaff,
      reason: "365-day operating calendar.",
      isPublicHoliday: isMandatoryHoliday,
    };
  }

  if (bp.calendarType === "DAILY_EXCEPT_HOLIDAYS") {
    if (isMandatoryHoliday && holiday) {
      return {
        isOpen: false,
        requiredStaff: 0,
        reason: `Closed for public holiday (${holiday.name}).`,
        isPublicHoliday: true,
      };
    }
    return {
      isOpen: true,
      requiredStaff: bp.minStaff,
      reason: "Daily except public holidays.",
      isPublicHoliday: isMandatoryHoliday,
    };
  }

  // OFF_SUNDAYS_AND_HOLIDAYS
  if (dow === 0) {
    return {
      isOpen: false,
      requiredStaff: 0,
      reason: "Closed on Sunday.",
      isPublicHoliday: isMandatoryHoliday,
    };
  }
  if (isMandatoryHoliday && holiday) {
    return {
      isOpen: false,
      requiredStaff: 0,
      reason: `Closed for public holiday (${holiday.name}).`,
      isPublicHoliday: true,
    };
  }

  return {
    isOpen: true,
    requiredStaff: bp.minStaff,
    reason: "Open (non-Sunday, non-holiday).",
    isPublicHoliday: isMandatoryHoliday,
  };
}
