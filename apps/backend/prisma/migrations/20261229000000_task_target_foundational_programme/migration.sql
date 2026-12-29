-- AlterEnum
ALTER TYPE "TaskAssignmentTargetKind" ADD VALUE IF NOT EXISTS 'FOUNDATIONAL_PROGRAMME';

-- AlterTable
ALTER TABLE "task_assignment_targets" ADD COLUMN IF NOT EXISTS "foundational_programme_id" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_assignment_targets_foundational_programme_id_idx" ON "task_assignment_targets"("foundational_programme_id");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'task_assignment_targets_foundational_programme_id_fkey'
  ) THEN
    ALTER TABLE "task_assignment_targets"
      ADD CONSTRAINT "task_assignment_targets_foundational_programme_id_fkey"
      FOREIGN KEY ("foundational_programme_id")
      REFERENCES "foundational_programmes"("id")
      ON DELETE RESTRICT
      ON UPDATE CASCADE;
  END IF;
END $$;
