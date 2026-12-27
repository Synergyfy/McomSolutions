-- CreateEnum
CREATE TYPE "BusinessNominationStatus" AS ENUM (
  'AWAITING_OWNER_VERIFICATION',
  'VERIFIED_CLAIMED',
  'REJECTED',
  'EXPIRED',
  'CANCELLED'
);

-- CreateEnum
CREATE TYPE "BusinessNominationVerificationMethod" AS ENUM (
  'INVITE_EMAIL_MATCH',
  'GOOGLE_BUSINESS_CLAIM',
  'OWNER_SELF_ATTESTATION',
  'ADMIN_VERIFIED'
);

-- CreateTable
CREATE TABLE "business_nominations" (
  "id" TEXT NOT NULL,
  "claim_token" TEXT NOT NULL,
  "status" "BusinessNominationStatus" NOT NULL DEFAULT 'AWAITING_OWNER_VERIFICATION',
  "business_name" TEXT NOT NULL,
  "google_place_id" TEXT,
  "address" TEXT,
  "postcode" TEXT,
  "phone" TEXT,
  "website" TEXT,
  "category" TEXT,
  "contact_name" TEXT,
  "contact_email" TEXT,
  "contact_email_permitted" BOOLEAN NOT NULL DEFAULT false,
  "notes" TEXT,
  "nominated_by_user_id" TEXT NOT NULL,
  "nominated_by_role" "Role" NOT NULL,
  "nominated_by_name" TEXT NOT NULL,
  "nominated_by_email" TEXT,
  "source_channel" TEXT NOT NULL DEFAULT 'CHS',
  "invitation_sent_at" TIMESTAMP(3),
  "invitation_sent_count" INTEGER NOT NULL DEFAULT 0,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "claimed_by_user_id" TEXT,
  "claimed_business_id" TEXT,
  "verification_method" "BusinessNominationVerificationMethod",
  "verification_evidence" JSONB,
  "verified_at" TIMESTAMP(3),
  "rejected_reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "business_nominations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "business_nominations_claim_token_key" ON "business_nominations"("claim_token");
CREATE INDEX "business_nominations_status_idx" ON "business_nominations"("status");
CREATE INDEX "business_nominations_google_place_id_idx" ON "business_nominations"("google_place_id");
CREATE INDEX "business_nominations_contact_email_idx" ON "business_nominations"("contact_email");
CREATE INDEX "business_nominations_nominated_by_user_id_idx" ON "business_nominations"("nominated_by_user_id");
CREATE INDEX "business_nominations_claimed_business_id_idx" ON "business_nominations"("claimed_business_id");

-- AddForeignKey
ALTER TABLE "business_nominations"
  ADD CONSTRAINT "business_nominations_nominated_by_user_id_fkey"
  FOREIGN KEY ("nominated_by_user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "business_nominations"
  ADD CONSTRAINT "business_nominations_claimed_by_user_id_fkey"
  FOREIGN KEY ("claimed_by_user_id") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "business_nominations"
  ADD CONSTRAINT "business_nominations_claimed_business_id_fkey"
  FOREIGN KEY ("claimed_business_id") REFERENCES "BusinessProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
