ALTER TABLE "catalog"."interest_rate_band" DROP CONSTRAINT IF EXISTS "interest_rate_band_rate_kind_chk";--> statement-breakpoint
ALTER TABLE "catalog"."interest_rate_band" DROP CONSTRAINT IF EXISTS "interest_rate_band_rate_kind_chk";
--> statement-breakpoint
ALTER TABLE "catalog"."interest_rate_band" ADD CONSTRAINT "interest_rate_band_rate_kind_chk" CHECK ("catalog"."interest_rate_band"."rate_kind" in ('base', 'conditional', 'promotional', 'salary', 'pensioner', 'premium', 'custom'));