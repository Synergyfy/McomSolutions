-- Broaden external-product targeting from membership variants to:
--   ALL businesses, or a SPECIFIC audience built from memberships and/or
--   access passes.

CREATE TYPE "ExternalProductAudienceScope" AS ENUM ('ALL', 'SPECIFIC');
CREATE TYPE "ExternalProductFilterMode" AS ENUM ('ALL', 'SPECIFIC');

ALTER TABLE "external_products"
    ADD COLUMN "audience_scope" "ExternalProductAudienceScope" NOT NULL DEFAULT 'ALL',
    ADD COLUMN "membership_mode" "ExternalProductFilterMode" NOT NULL DEFAULT 'ALL',
    ADD COLUMN "access_pass_mode" "ExternalProductFilterMode" NOT NULL DEFAULT 'ALL';

CREATE TABLE "external_product_membership_audiences" (
    "id" TEXT NOT NULL,
    "external_product_id" TEXT NOT NULL,
    "membership_plan_id" TEXT NOT NULL,
    "tier" "PlanTier" NOT NULL,

    CONSTRAINT "external_product_membership_audiences_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "external_product_membership_audiences_external_product_id_membership_plan_id_tier_key" ON "external_product_membership_audiences"("external_product_id", "membership_plan_id", "tier");

CREATE INDEX "external_product_membership_audiences_membership_plan_id_tier_idx" ON "external_product_membership_audiences"("membership_plan_id", "tier");

ALTER TABLE "external_product_membership_audiences" ADD CONSTRAINT "external_product_membership_audiences_external_product_id_fkey" FOREIGN KEY ("external_product_id") REFERENCES "external_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "external_product_membership_audiences" ADD CONSTRAINT "external_product_membership_audiences_membership_plan_id_fkey" FOREIGN KEY ("membership_plan_id") REFERENCES "membership_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Carry existing audience rows over and mark those products as membership-targeted.
INSERT INTO "external_product_membership_audiences" ("id", "external_product_id", "membership_plan_id", "tier")
SELECT "id", "external_product_id", "membership_plan_id", "tier"
FROM "external_product_audiences";

UPDATE "external_products"
SET "audience_scope" = 'SPECIFIC', "membership_mode" = 'SPECIFIC'
WHERE "id" IN (SELECT DISTINCT "external_product_id" FROM "external_product_membership_audiences");

DROP TABLE "external_product_audiences";

CREATE TABLE "external_product_access_pass_audiences" (
    "id" TEXT NOT NULL,
    "external_product_id" TEXT NOT NULL,
    "access_plan_id" TEXT NOT NULL,

    CONSTRAINT "external_product_access_pass_audiences_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "external_product_access_pass_audiences_external_product_id_access_plan_id_key" ON "external_product_access_pass_audiences"("external_product_id", "access_plan_id");

CREATE INDEX "external_product_access_pass_audiences_access_plan_id_idx" ON "external_product_access_pass_audiences"("access_plan_id");

ALTER TABLE "external_product_access_pass_audiences" ADD CONSTRAINT "external_product_access_pass_audiences_external_product_id_fkey" FOREIGN KEY ("external_product_id") REFERENCES "external_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "external_product_access_pass_audiences" ADD CONSTRAINT "external_product_access_pass_audiences_access_plan_id_fkey" FOREIGN KEY ("access_plan_id") REFERENCES "access_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
