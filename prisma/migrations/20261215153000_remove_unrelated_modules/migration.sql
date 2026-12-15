-- Preserve existing Brand.priority values while decoupling from Task naming
ALTER TYPE "TaskPriority" RENAME TO "BrandPriority";

-- Drop the 7 removed HR / task / attendance / feedback / notification tables
DROP TABLE IF EXISTS "TaskTimeEntry";
DROP TABLE IF EXISTS "TaskProgressUpdate";
DROP TABLE IF EXISTS "TaskAssignment";
DROP TABLE IF EXISTS "EmployeeFeedback";
DROP TABLE IF EXISTS "AttendanceRecord";
DROP TABLE IF EXISTS "Notification";
DROP TABLE IF EXISTS "Task";

-- Drop unused enums
DROP TYPE IF EXISTS "TaskStatus";
DROP TYPE IF EXISTS "FeedbackCategory";
DROP TYPE IF EXISTS "AttendanceStatus";
DROP TYPE IF EXISTS "NotificationType";
