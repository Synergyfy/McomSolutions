-- Admin-curated external products, visible to selected membership variants.

CREATE TYPE "ExternalProductStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

CREATE TABLE "external_products" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "description" TEXT,
    "logo_url" TEXT,
    "website_url" TEXT,
    "button_label" TEXT,
    "how_to_use" JSONB,
    "status" "ExternalProductStatus" NOT NULL DEFAULT 'DRAFT',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "external_products_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "external_product_audiences" (
    "id" TEXT NOT NULL,
    "external_product_id" TEXT NOT NULL,
    "membership_plan_id" TEXT NOT NULL,
    "tier" "PlanTier" NOT NULL,

    CONSTRAINT "external_product_audiences_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "external_products_status_idx" ON "external_products"("status");

CREATE UNIQUE INDEX "external_product_audiences_external_product_id_membership_plan_id_tier_key" ON "external_product_audiences"("external_product_id", "membership_plan_id", "tier");

CREATE INDEX "external_product_audiences_membership_plan_id_tier_idx" ON "external_product_audiences"("membership_plan_id", "tier");

ALTER TABLE "external_product_audiences" ADD CONSTRAINT "external_product_audiences_external_product_id_fkey" FOREIGN KEY ("external_product_id") REFERENCES "external_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "external_product_audiences" ADD CONSTRAINT "external_product_audiences_membership_plan_id_fkey" FOREIGN KEY ("membership_plan_id") REFERENCES "membership_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
