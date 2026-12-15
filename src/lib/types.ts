export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const FULL_DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export const CALENDAR_TYPE_LABELS = {
  DAYS_365: "365 Days (All Days)",
  DAILY_EXCEPT_HOLIDAYS: "Daily Except Public Holidays",
  OFF_SUNDAYS_AND_HOLIDAYS: "Off Sundays & Holidays",
} as const;

export const WEEKLY_OFF_MODE_LABELS = {
  FIXED: "Fixed Off Day(s)",
  PREFERRED: "Preferred Off Day(s)",
  ROTATIONAL: "Rotational Offs",
} as const;

export const LEAVE_TYPE_LABELS = {
  PLANNED: "Planned Leave",
  SICK: "Sick Leave",
  EMERGENCY: "Emergency Leave",
  COMP_OFF: "Comp-Off Leave",
} as const;

export const LEAVE_STATUS_LABELS = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
} as const;

export const SKILL_PROFICIENCY_LABELS = {
  TRAINED: "Trained",
  EXPERT: "Expert",
  LEAD: "Lead",
} as const;
