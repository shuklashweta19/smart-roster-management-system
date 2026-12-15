// Pure TypeScript types for the deterministic scheduler and conflict validator.
// Keeping these decoupled from Prisma makes unit testing fast and dependency-free.

export type CalendarType =
  | "DAYS_365"
  | "DAILY_EXCEPT_HOLIDAYS"
  | "OFF_SUNDAYS_AND_HOLIDAYS";

export type WeeklyOffMode = "FIXED" | "PREFERRED" | "ROTATIONAL";
export type AssignmentRole = "PRIMARY" | "BACKUP";
export type DayStatusCode = "W" | "WO" | "L" | "H" | "CO";
export type LeaveType = "PLANNED" | "SICK" | "EMERGENCY" | "COMP_OFF";

export type ConflictType =
  | "NO_ONE_AVAILABLE"
  | "UNDERSTAFFED"
  | "EXCESS_WORKLOAD"
  | "LEAVE_CLASH"
  | "WEEKLY_OFF_VIOLATION"
  | "PREFERENCE_BROKEN"
  | "NO_BACKUP_RISK";

export type ConflictSeverity = "GAP" | "AT_RISK" | "INFO";

export interface SchedulerEmployee {
  id: string;
  name: string;
  podId: string | null;
  isActive: boolean;
  weeklyOffMode: WeeklyOffMode;
  weeklyOffCount: number;
  preferredOffDays: number[]; // 0 = Sun .. 6 = Sat
  dailyWorkloadLimit: number;
  skillProcessIds: string[];
}

export interface SchedulerBrandProcessOverride {
  date: string; // YYYY-MM-DD
  isOpen: boolean;
  minStaffOverride: number | null;
  reason: string | null;
}

export interface SchedulerAssignmentRule {
  employeeId: string;
  assignmentType: AssignmentRole;
  priority: number;
}

export interface SchedulerBrandProcess {
  id: string;
  brandId: string;
  brandName: string;
  brandPodId: string | null;
  processId: string;
  processCode: string;
  processName: string;
  calendarType: CalendarType;
  minStaff: number;
  workloadWeight: number;
  isActive: boolean;
  overrides: SchedulerBrandProcessOverride[];
  assignments: SchedulerAssignmentRule[];
}

export interface SchedulerLeave {
  id: string;
  employeeId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  leaveType: LeaveType;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  reason: string | null;
}

export interface SchedulerHoliday {
  date: string; // YYYY-MM-DD
  name: string;
  isOptional: boolean;
}

export interface SchedulerInput {
  year: number;
  month: number; // 1..12
  employees: SchedulerEmployee[];
  brandProcesses: SchedulerBrandProcess[];
  leaves: SchedulerLeave[];
  holidays: SchedulerHoliday[];
}

export interface PlannedDayStatus {
  employeeId: string;
  date: string; // YYYY-MM-DD
  statusCode: DayStatusCode;
  isManualOverride: boolean;
  notes?: string | null;
}

export interface PlannedBrandAssignment {
  brandProcessId: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  isReplacement: boolean;
  isManualOverride: boolean;
}

export interface EarnedCompOffPlan {
  employeeId: string;
  earnedDate: string; // YYYY-MM-DD
  expiresAt: string; // YYYY-MM-DD
  reason: string;
}

export interface DetectedConflict {
  date: string; // YYYY-MM-DD
  conflictType: ConflictType;
  severity: ConflictSeverity;
  brandProcessId: string | null;
  employeeId: string | null;
  title: string;
  explanation: string;
}

export interface SchedulerResult {
  monthKey: string;
  dates: string[];
  dayStatuses: PlannedDayStatus[];
  brandAssignments: PlannedBrandAssignment[];
  earnedCompOffs: EarnedCompOffPlan[];
  conflicts: DetectedConflict[];
}
