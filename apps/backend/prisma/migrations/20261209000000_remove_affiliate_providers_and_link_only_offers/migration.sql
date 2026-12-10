-- Remove the affiliate provider domain (providers, accounts, products, provider
-- events/transactions, sync logs and external businesses) and move offers to
-- pasted external links with a simple INTERNAL/EXTERNAL type.

-- CreateEnum
CREATE TYPE "AffiliateOfferType" AS ENUM ('INTERNAL', 'EXTERNAL');

-- DropForeignKey
ALTER TABLE "affiliate_offers" DROP CONSTRAINT "affiliate_offers_external_business_id_fkey";

-- DropForeignKey
ALTER TABLE "affiliate_offers" DROP CONSTRAINT "affiliate_offers_product_id_fkey";

-- DropForeignKey
ALTER TABLE "affiliate_offers" DROP CONSTRAINT "affiliate_offers_provider_id_fkey";

-- DropForeignKey
ALTER TABLE "affiliate_products" DROP CONSTRAINT "affiliate_products_provider_id_fkey";

-- DropForeignKey
ALTER TABLE "affiliate_provider_accounts" DROP CONSTRAINT "affiliate_provider_accounts_provider_id_fkey";

-- DropForeignKey
ALTER TABLE "affiliate_provider_events" DROP CONSTRAINT "affiliate_provider_events_provider_id_fkey";

-- DropForeignKey
ALTER TABLE "affiliate_provider_transactions" DROP CONSTRAINT "affiliate_provider_transactions_provider_account_id_fkey";

-- DropForeignKey
ALTER TABLE "affiliate_sync_logs" DROP CONSTRAINT "affiliate_sync_logs_provider_account_id_fkey";

-- DropIndex
DROP INDEX "affiliate_conversions_provider_id_provider_transaction_id_e_key";

-- DropIndex
DROP INDEX "affiliate_offers_provider_id_idx";

-- AlterTable
ALTER TABLE "affiliate_conversions" DROP COLUMN "provider_id",
DROP COLUMN "provider_order_ref",
DROP COLUMN "provider_transaction_id",
ADD COLUMN     "external_order_ref" TEXT,
ADD COLUMN     "external_transaction_id" TEXT,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'external';

-- AlterTable
ALTER TABLE "affiliate_offers" DROP COLUMN "external_business_id",
DROP COLUMN "product_id",
DROP COLUMN "provider_id",
ADD COLUMN     "type" "AffiliateOfferType" NOT NULL DEFAULT 'EXTERNAL',
ALTER COLUMN "integration_level" SET DEFAULT 'LINK_ONLY';

-- AlterTable
ALTER TABLE "affiliate_tracking_links" DROP COLUMN "provider_click_ref",
DROP COLUMN "provider_id",
DROP COLUMN "provider_link_url";

-- DropTable
DROP TABLE "affiliate_products";

-- DropTable
DROP TABLE "affiliate_provider_accounts";

-- DropTable
DROP TABLE "affiliate_provider_events";

-- DropTable
DROP TABLE "affiliate_provider_transactions";

-- DropTable
DROP TABLE "affiliate_providers";

-- DropTable
DROP TABLE "affiliate_sync_logs";

-- DropTable
DROP TABLE "external_businesses";

-- DropEnum
DROP TYPE "AffiliateProviderEventStatus";

-- DropEnum
DROP TYPE "AffiliateProviderStatus";

-- DropEnum
DROP TYPE "AffiliateProviderType";

-- DropEnum
DROP TYPE "AffiliateSyncStatus";

-- DropEnum
DROP TYPE "AffiliateTransactionStatus";

-- CreateIndex
CREATE UNIQUE INDEX "affiliate_conversions_source_external_transaction_id_event__key" ON "affiliate_conversions"("source", "external_transaction_id", "event_type");

-- CreateIndex
CREATE INDEX "affiliate_offers_type_idx" ON "affiliate_offers"("type");
