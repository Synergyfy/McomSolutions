-- CreateEnum
CREATE TYPE "AffiliateRedemptionFulfillment" AS ENUM ('EXTERNAL_LINK', 'COUPON_CODE', 'ACCESS_PASS_CODE', 'DISCOUNT_LINK');

-- CreateEnum
CREATE TYPE "AffiliateRedemptionProduct" AS ENUM ('MEMBERSHIP', 'ACCESS_PASS');

-- CreateTable
CREATE TABLE "affiliate_redemption_offers" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "description" TEXT,
    "image_url" TEXT,
    "points_cost" INTEGER NOT NULL,
    "fulfillment_type" "AffiliateRedemptionFulfillment" NOT NULL,
    "destination_url" TEXT,
    "instructions" TEXT,
    "product_type" "AffiliateRedemptionProduct",
    "membership_plan_id" TEXT,
    "access_plan_id" TEXT,
    "discount_percent" INTEGER,
    "code_prefix" TEXT,
    "per_affiliate_limit" INTEGER,
    "total_redemption_limit" INTEGER,
    "redemption_count" INTEGER NOT NULL DEFAULT 0,
    "status" "AffiliateOfferStatus" NOT NULL DEFAULT 'DRAFT',
    "starts_at" TIMESTAMP(3),
    "ends_at" TIMESTAMP(3),
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "affiliate_redemption_offers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "affiliate_redemption_offers_slug_key" ON "affiliate_redemption_offers"("slug");

-- CreateIndex
CREATE INDEX "affiliate_redemption_offers_status_starts_at_ends_at_idx" ON "affiliate_redemption_offers"("status", "starts_at", "ends_at");

-- CreateIndex
CREATE INDEX "affiliate_redemption_offers_fulfillment_type_idx" ON "affiliate_redemption_offers"("fulfillment_type");

-- AlterTable
ALTER TABLE "affiliate_reward_redemptions"
    ADD COLUMN "offer_id" TEXT,
    ADD COLUMN "code" TEXT,
    ADD COLUMN "redemption_url" TEXT,
    ADD COLUMN "instructions" TEXT;

-- CreateIndex
CREATE INDEX "affiliate_reward_redemptions_offer_id_created_at_idx" ON "affiliate_reward_redemptions"("offer_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "affiliate_reward_redemptions" ADD CONSTRAINT "affiliate_reward_redemptions_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "affiliate_redemption_offers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
