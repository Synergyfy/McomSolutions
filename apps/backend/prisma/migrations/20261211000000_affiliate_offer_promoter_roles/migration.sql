-- Which account types may promote an offer. Empty array = every
-- affiliate-eligible role (ADMIN is never allowed).
ALTER TABLE "affiliate_offers"
    ADD COLUMN "promoter_roles" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
