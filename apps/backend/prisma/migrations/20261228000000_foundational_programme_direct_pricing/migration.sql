-- Add direct pricing, duration, and features to foundational_programmes
ALTER TABLE "foundational_programmes"
  ADD COLUMN "price" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'GBP',
  ADD COLUMN "duration_days" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN "features" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Backfill price, currency, and duration_days from the first active (or first) option per programme
UPDATE "foundational_programmes" p
SET
  "price" = o."price",
  "currency" = o."currency",
  "duration_days" = o."duration_days"
FROM (
  SELECT DISTINCT ON ("programme_id")
    "programme_id",
    "price",
    "currency",
    "duration_days"
  FROM "foundational_programme_options"
  ORDER BY "programme_id", "is_active" DESC, "sort_order" ASC, "created_at" ASC
) o
WHERE p."id" = o."programme_id";

-- Drop foreign key and option columns from foundational_enrolments
ALTER TABLE "foundational_enrolments" DROP CONSTRAINT IF EXISTS "foundational_enrolments_option_id_fkey";
ALTER TABLE "foundational_enrolments"
  DROP COLUMN IF EXISTS "option_id",
  DROP COLUMN IF EXISTS "option_name";

-- Drop participation option tables
DROP TABLE IF EXISTS "foundational_activity_options";
DROP TABLE IF EXISTS "foundational_programme_options";
