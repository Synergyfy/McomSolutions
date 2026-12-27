-- Drop unused registration-flow and business-profile admin config columns.
-- They were only written by the removed admin ConfigPanel and never read by
-- any registration or business-profile code path.
ALTER TABLE "system_settings"
DROP COLUMN "registration_flow",
DROP COLUMN "business_profile_config";
