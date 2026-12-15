-- AlterEnum
ALTER TYPE "FeedbackCategory" ADD VALUE 'GENERAL';

-- AlterTable
ALTER TABLE "Brand" ADD COLUMN     "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM';
