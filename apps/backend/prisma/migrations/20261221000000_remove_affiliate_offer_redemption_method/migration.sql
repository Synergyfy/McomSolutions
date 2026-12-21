-- Redemption method is now determined by the redemption offer
-- (affiliate_redemption_offers.fulfillment_type), not by the promoted offer.
ALTER TABLE "affiliate_offers" DROP COLUMN "redemption_method";
