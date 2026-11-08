ALTER TABLE "catalog"."deposit_offer_version"
  DROP CONSTRAINT "deposit_offer_version_opening_channel_chk",
  ADD CONSTRAINT "deposit_offer_version_opening_channel_chk"
    CHECK ("opening_channel" IN ('online', 'branch', 'mobile', 'atm', 'any'));
