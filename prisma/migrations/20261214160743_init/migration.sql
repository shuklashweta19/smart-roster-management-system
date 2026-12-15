-- CreateEnum
CREATE TYPE "WeeklyOffMode" AS ENUM ('FIXED', 'PREFERRED', 'ROTATIONAL');

-- CreateEnum
CREATE TYPE "SkillProficiency" AS ENUM ('TRAINED', 'EXPERT', 'LEAD');

-- CreateEnum
CREATE TYPE "CalendarType" AS ENUM ('DAYS_365', 'DAILY_EXCEPT_HOLIDAYS', 'OFF_SUNDAYS_AND_HOLIDAYS');

-- CreateEnum
CREATE TYPE "AssignmentType" AS ENUM ('PRIMARY', 'BACKUP');

-- CreateEnum
CREATE TYPE "LeaveType" AS ENUM ('PLANNED', 'SICK', 'EMERGENCY', 'COMP_OFF');

-- CreateEnum
CREATE TYPE "LeaveStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CompOffStatus" AS ENUM ('AVAILABLE', 'USED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "RosterStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "DayStatusCode" AS ENUM ('W', 'WO', 'L', 'H', 'CO');

-- CreateEnum
CREATE TYPE "ConflictType" AS ENUM ('NO_ONE_AVAILABLE', 'UNDERSTAFFED', 'EXCESS_WORKLOAD', 'LEAVE_CLASH', 'WEEKLY_OFF_VIOLATION', 'PREFERENCE_BROKEN', 'NO_BACKUP_RISK');

-- CreateEnum
CREATE TYPE "ConflictSeverity" AS ENUM ('GAP', 'AT_RISK', 'INFO');

-- CreateTable
CREATE TABLE "Pod" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "leadId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Pod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "roleTitle" TEXT NOT NULL DEFAULT 'Operations Specialist',
    "podId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "weeklyOffMode" "WeeklyOffMode" NOT NULL DEFAULT 'PREFERRED',
    "weeklyOffCount" INTEGER NOT NULL DEFAULT 1,
    "preferredOffDays" INTEGER[] DEFAULT ARRAY[0]::INTEGER[],
    "dailyWorkloadLimit" INTEGER NOT NULL DEFAULT 5,
    "availabilityNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Process" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "defaultWorkloadWeight" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Process_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeProcessSkill" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "processId" TEXT NOT NULL,
    "proficiency" "SkillProficiency" NOT NULL DEFAULT 'TRAINED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmployeeProcessSkill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Brand" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "podId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "contactName" TEXT,
    "contactChannel" TEXT,
    "handoverTasks" TEXT,
    "pendingItems" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Brand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrandProcess" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "processId" TEXT NOT NULL,
    "calendarType" "CalendarType" NOT NULL DEFAULT 'DAYS_365',
    "minStaff" INTEGER NOT NULL DEFAULT 1,
    "workloadWeight" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrandProcess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrandProcessOverride" (
    "id" TEXT NOT NULL,
    "brandProcessId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "isOpen" BOOLEAN NOT NULL DEFAULT true,
    "minStaffOverride" INTEGER,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrandProcessOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrandProcessAssignment" (
    "id" TEXT NOT NULL,
    "brandProcessId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "assignmentType" "AssignmentType" NOT NULL DEFAULT 'PRIMARY',
    "priority" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrandProcessAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicHoliday" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "isOptional" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicHoliday_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeaveRequest" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "leaveType" "LeaveType" NOT NULL DEFAULT 'PLANNED',
    "status" "LeaveStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeaveRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompOff" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "earnedDate" DATE NOT NULL,
    "expiresAt" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "CompOffStatus" NOT NULL DEFAULT 'AVAILABLE',
    "usedDate" DATE,
    "usedLeaveRequestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompOff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RosterMonth" (
    "id" TEXT NOT NULL,
    "monthKey" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "status" "RosterStatus" NOT NULL DEFAULT 'DRAFT',
    "generatedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RosterMonth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RosterDayStatus" (
    "id" TEXT NOT NULL,
    "rosterMonthId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "statusCode" "DayStatusCode" NOT NULL DEFAULT 'W',
    "isManualOverride" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,

    CONSTRAINT "RosterDayStatus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RosterBrandAssignment" (
    "id" TEXT NOT NULL,
    "rosterMonthId" TEXT NOT NULL,
    "brandProcessId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "isReplacement" BOOLEAN NOT NULL DEFAULT false,
    "isManualOverride" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "RosterBrandAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RosterConflict" (
    "id" TEXT NOT NULL,
    "rosterMonthId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "conflictType" "ConflictType" NOT NULL,
    "severity" "ConflictSeverity" NOT NULL,
    "brandProcessId" TEXT,
    "employeeId" TEXT,
    "title" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "isResolved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RosterConflict_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChangeHistory" (
    "id" TEXT NOT NULL,
    "rosterMonthId" TEXT,
    "actorRole" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "entityType" TEXT,
    "summary" TEXT NOT NULL,
    "reason" TEXT,
    "affectedDates" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "beforeSnapshot" JSONB,
    "afterSnapshot" JSONB,
    "isUndone" BOOLEAN NOT NULL DEFAULT false,
    "undoneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChangeHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Pod_name_key" ON "Pod"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Pod_leadId_key" ON "Pod"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_email_key" ON "Employee"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Process_code_key" ON "Process"("code");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeProcessSkill_employeeId_processId_key" ON "EmployeeProcessSkill"("employeeId", "processId");

-- CreateIndex
CREATE UNIQUE INDEX "Brand_name_key" ON "Brand"("name");

-- CreateIndex
CREATE UNIQUE INDEX "BrandProcess_brandId_processId_key" ON "BrandProcess"("brandId", "processId");

-- CreateIndex
CREATE UNIQUE INDEX "BrandProcessOverride_brandProcessId_date_key" ON "BrandProcessOverride"("brandProcessId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "BrandProcessAssignment_brandProcessId_employeeId_key" ON "BrandProcessAssignment"("brandProcessId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "PublicHoliday_date_key" ON "PublicHoliday"("date");

-- CreateIndex
CREATE UNIQUE INDEX "CompOff_usedLeaveRequestId_key" ON "CompOff"("usedLeaveRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "CompOff_employeeId_earnedDate_key" ON "CompOff"("employeeId", "earnedDate");

-- CreateIndex
CREATE UNIQUE INDEX "RosterMonth_monthKey_key" ON "RosterMonth"("monthKey");

-- CreateIndex
CREATE UNIQUE INDEX "RosterDayStatus_rosterMonthId_employeeId_date_key" ON "RosterDayStatus"("rosterMonthId", "employeeId", "date");

-- CreateIndex
CREATE INDEX "RosterBrandAssignment_rosterMonthId_employeeId_date_idx" ON "RosterBrandAssignment"("rosterMonthId", "employeeId", "date");

-- CreateIndex
CREATE INDEX "RosterBrandAssignment_rosterMonthId_brandProcessId_date_idx" ON "RosterBrandAssignment"("rosterMonthId", "brandProcessId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "RosterBrandAssignment_rosterMonthId_brandProcessId_employee_key" ON "RosterBrandAssignment"("rosterMonthId", "brandProcessId", "employeeId", "date");

-- AddForeignKey
ALTER TABLE "Pod" ADD CONSTRAINT "Pod_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_podId_fkey" FOREIGN KEY ("podId") REFERENCES "Pod"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeProcessSkill" ADD CONSTRAINT "EmployeeProcessSkill_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeProcessSkill" ADD CONSTRAINT "EmployeeProcessSkill_processId_fkey" FOREIGN KEY ("processId") REFERENCES "Process"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Brand" ADD CONSTRAINT "Brand_podId_fkey" FOREIGN KEY ("podId") REFERENCES "Pod"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandProcess" ADD CONSTRAINT "BrandProcess_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandProcess" ADD CONSTRAINT "BrandProcess_processId_fkey" FOREIGN KEY ("processId") REFERENCES "Process"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandProcessOverride" ADD CONSTRAINT "BrandProcessOverride_brandProcessId_fkey" FOREIGN KEY ("brandProcessId") REFERENCES "BrandProcess"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandProcessAssignment" ADD CONSTRAINT "BrandProcessAssignment_brandProcessId_fkey" FOREIGN KEY ("brandProcessId") REFERENCES "BrandProcess"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandProcessAssignment" ADD CONSTRAINT "BrandProcessAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompOff" ADD CONSTRAINT "CompOff_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompOff" ADD CONSTRAINT "CompOff_usedLeaveRequestId_fkey" FOREIGN KEY ("usedLeaveRequestId") REFERENCES "LeaveRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterDayStatus" ADD CONSTRAINT "RosterDayStatus_rosterMonthId_fkey" FOREIGN KEY ("rosterMonthId") REFERENCES "RosterMonth"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterDayStatus" ADD CONSTRAINT "RosterDayStatus_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterBrandAssignment" ADD CONSTRAINT "RosterBrandAssignment_rosterMonthId_fkey" FOREIGN KEY ("rosterMonthId") REFERENCES "RosterMonth"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterBrandAssignment" ADD CONSTRAINT "RosterBrandAssignment_brandProcessId_fkey" FOREIGN KEY ("brandProcessId") REFERENCES "BrandProcess"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterBrandAssignment" ADD CONSTRAINT "RosterBrandAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterConflict" ADD CONSTRAINT "RosterConflict_rosterMonthId_fkey" FOREIGN KEY ("rosterMonthId") REFERENCES "RosterMonth"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterConflict" ADD CONSTRAINT "RosterConflict_brandProcessId_fkey" FOREIGN KEY ("brandProcessId") REFERENCES "BrandProcess"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterConflict" ADD CONSTRAINT "RosterConflict_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChangeHistory" ADD CONSTRAINT "ChangeHistory_rosterMonthId_fkey" FOREIGN KEY ("rosterMonthId") REFERENCES "RosterMonth"("id") ON DELETE SET NULL ON UPDATE CASCADE;
