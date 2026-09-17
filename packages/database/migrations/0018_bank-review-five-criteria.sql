ALTER TABLE "catalog"."bank_review" ADD COLUMN IF NOT EXISTS "opening_rating" integer NOT NULL DEFAULT 3;
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD COLUMN IF NOT EXISTS "digital_rating" integer NOT NULL DEFAULT 3;
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD COLUMN IF NOT EXISTS "transparency_rating" integer NOT NULL DEFAULT 3;
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ALTER COLUMN "opening_rating" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ALTER COLUMN "digital_rating" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ALTER COLUMN "transparency_rating" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ALTER COLUMN "rating" TYPE numeric(3,2) USING "rating"::numeric(3,2);
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_opening_rating_chk" CHECK ("catalog"."bank_review"."opening_rating" between 1 and 5);
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_digital_rating_chk" CHECK ("catalog"."bank_review"."digital_rating" between 1 and 5);
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_transparency_rating_chk" CHECK ("catalog"."bank_review"."transparency_rating" between 1 and 5);
