-- Add referral-offer mode to AffiliateOffer, stage-2/3 reward config,
-- ONBOARDING_COMPLETED qualifying event, and the AffiliateReferral attribution
-- table that ties a referred CHS user to the local-affiliate tracking link.

ALTER TYPE "AffiliateQualifyingEvent" ADD VALUE 'ONBOARDING_COMPLETED';

ALTER TYPE "ReferralCommissionStatus" ADD VALUE 'SKIPPED_LOCAL_AFFILIATE';

CREATE TYPE "AffiliatePurchaseRewardSource" AS ENUM ('NONE', 'REFERRAL_CONFIG', 'AFFILIATE_RULE');

ALTER TABLE "affiliate_offers"
ADD COLUMN "is_referral_offer" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "referral_roles" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "onboarding_reward_rule_id" TEXT,
ADD COLUMN "purchase_reward_source" "AffiliatePurchaseRewardSource" NOT NULL DEFAULT 'NONE',
ADD COLUMN "purchase_reward_rule_id" TEXT;

CREATE INDEX "affiliate_offers_is_referral_offer_idx" ON "affiliate_offers"("is_referral_offer");

CREATE TABLE "affiliate_referrals" (
    "id" TEXT NOT NULL,
    "referred_user_id" TEXT NOT NULL,
    "tracking_link_id" TEXT NOT NULL,
    "offer_id" TEXT NOT NULL,
    "local_affiliate_id" TEXT NOT NULL,
    "onboarding_completed_at" TIMESTAMP(3),
    "purchase_completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "affiliate_referrals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "affiliate_referrals_referred_user_id_key" ON "affiliate_referrals"("referred_user_id");
CREATE INDEX "affiliate_referrals_offer_id_idx" ON "affiliate_referrals"("offer_id");
CREATE INDEX "affiliate_referrals_local_affiliate_id_idx" ON "affiliate_referrals"("local_affiliate_id");
CREATE INDEX "affiliate_referrals_tracking_link_id_idx" ON "affiliate_referrals"("tracking_link_id");

ALTER TABLE "affiliate_referrals" ADD CONSTRAINT "affiliate_referrals_referred_user_id_fkey" FOREIGN KEY ("referred_user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "affiliate_referrals" ADD CONSTRAINT "affiliate_referrals_tracking_link_id_fkey" FOREIGN KEY ("tracking_link_id") REFERENCES "affiliate_tracking_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "affiliate_referrals" ADD CONSTRAINT "affiliate_referrals_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "affiliate_offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "affiliate_referrals" ADD CONSTRAINT "affiliate_referrals_local_affiliate_id_fkey" FOREIGN KEY ("local_affiliate_id") REFERENCES "local_affiliate_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
