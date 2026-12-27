-- Replace the removed "Status & Enforcement" setting
-- (`verification_required`) with the explicit "Make it free" trial setting
-- (`trial_free`). The old boolean was inverted: verification not required
-- meant the trial was free.
UPDATE "programme_settings"
SET
  "key" = 'trial_free',
  "value" = CASE WHEN "value" = 'true' THEN 'false' ELSE 'true' END,
  "description" = 'Whether trial access is free (no verification fee required)'
WHERE "key" = 'verification_required'
  AND NOT EXISTS (
    SELECT 1 FROM "programme_settings" WHERE "key" = 'trial_free'
  );

-- Clean up any leftover legacy row if trial_free already existed.
DELETE FROM "programme_settings"
WHERE "key" = 'verification_required';
