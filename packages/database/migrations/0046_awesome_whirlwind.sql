-- bank_review_read already created in 0043_review_read_tracking.sql with IF NOT EXISTS
-- Only add FKs if they don't exist yet (idempotent)
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bank_review_read_review_id_bank_review_id_fk'
  ) THEN
    ALTER TABLE "catalog"."bank_review_read" ADD CONSTRAINT "bank_review_read_review_id_bank_review_id_fk" 
      FOREIGN KEY ("review_id") REFERENCES "catalog"."bank_review"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bank_review_read_crm_user_id_crm_user_id_fk'
  ) THEN
    ALTER TABLE "catalog"."bank_review_read" ADD CONSTRAINT "bank_review_read_crm_user_id_crm_user_id_fk" 
      FOREIGN KEY ("crm_user_id") REFERENCES "identity"."crm_user"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review_comment" DROP CONSTRAINT IF EXISTS "bank_review_comment_body_length_chk";
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" DROP CONSTRAINT IF EXISTS "bank_review_title_length_chk";
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" DROP CONSTRAINT IF EXISTS "bank_review_body_length_chk";
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review_comment" ADD CONSTRAINT "bank_review_comment_body_length_chk" CHECK (char_length(btrim("catalog"."bank_review_comment"."body")) between 1 and 2000);
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_title_length_chk" CHECK (char_length(btrim("catalog"."bank_review"."title")) between 1 and 120);
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_body_length_chk" CHECK (char_length(btrim("catalog"."bank_review"."body")) between 1 and 10000);
