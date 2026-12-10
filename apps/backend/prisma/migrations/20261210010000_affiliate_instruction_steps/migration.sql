-- Structured claim instructions for reward offers and their redemptions.
ALTER TABLE "affiliate_redemption_offers"
    ADD COLUMN "instruction_steps" JSONB;

ALTER TABLE "affiliate_reward_redemptions"
    ADD COLUMN "instruction_steps" JSONB;
