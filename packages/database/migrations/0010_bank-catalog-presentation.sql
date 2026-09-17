ALTER TABLE "catalog"."bank" ADD COLUMN "logo_url" text;--> statement-breakpoint
ALTER TABLE "catalog"."bank" ADD COLUMN "rating" numeric(2, 1);--> statement-breakpoint
ALTER TABLE "catalog"."bank" ADD CONSTRAINT "bank_rating_range_chk" CHECK ("catalog"."bank"."rating" is null or ("catalog"."bank"."rating" >= 0 and "catalog"."bank"."rating" <= 5));
