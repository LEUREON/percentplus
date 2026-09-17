ALTER TABLE "catalog"."investment_product_version" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "identity"."customer_investment_favorite" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE IF EXISTS "catalog"."investment_product_version" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "catalog"."investment_product" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "identity"."customer_investment_favorite" CASCADE;--> statement-breakpoint
ALTER TABLE "catalog"."bank" DROP CONSTRAINT IF EXISTS "bank_bic_format_chk";--> statement-breakpoint
ALTER TABLE "catalog"."bank" DROP CONSTRAINT IF EXISTS "bank_inn_format_chk";--> statement-breakpoint
DROP INDEX IF EXISTS "catalog"."bank_active_license_number_uidx";--> statement-breakpoint
DROP INDEX IF EXISTS "catalog"."bank_active_bic_uidx";--> statement-breakpoint
DROP INDEX IF EXISTS "catalog"."bank_active_inn_uidx";--> statement-breakpoint
ALTER TABLE "catalog"."bank" DROP COLUMN IF EXISTS "license_number";--> statement-breakpoint
ALTER TABLE "catalog"."bank" DROP COLUMN IF EXISTS "bic";--> statement-breakpoint
ALTER TABLE "catalog"."bank" DROP COLUMN IF EXISTS "inn";