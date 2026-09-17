ALTER TABLE "catalog"."bank_review" ADD COLUMN IF NOT EXISTS "product_rating" integer NOT NULL DEFAULT 3;
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD COLUMN IF NOT EXISTS "service_rating" integer NOT NULL DEFAULT 3;
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD COLUMN IF NOT EXISTS "pros" text;
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD COLUMN IF NOT EXISTS "cons" text;
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ALTER COLUMN "product_rating" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ALTER COLUMN "service_rating" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_product_rating_chk" CHECK ("catalog"."bank_review"."product_rating" between 1 and 5);
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_service_rating_chk" CHECK ("catalog"."bank_review"."service_rating" between 1 and 5);
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_pros_length_chk" CHECK ("catalog"."bank_review"."pros" is null or char_length(btrim("catalog"."bank_review"."pros")) between 3 and 1000);
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_cons_length_chk" CHECK ("catalog"."bank_review"."cons" is null or char_length(btrim("catalog"."bank_review"."cons")) between 3 and 1000);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "catalog"."bank_complaint" (
  "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY NOT NULL,
  "public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "bank_id" bigint NOT NULL,
  "full_name" text NOT NULL,
  "birth_date" text NOT NULL,
  "phone" text NOT NULL,
  "phone_search_hash" char(64) NOT NULL,
  "body" text NOT NULL,
  "consent_accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
  "status" text DEFAULT 'new' NOT NULL,
  "idempotency_key_hash" char(64) NOT NULL,
  "submission_hash" char(64) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "bank_complaint_full_name_length_chk" CHECK (char_length(btrim("full_name")) between 5 and 200),
  CONSTRAINT "bank_complaint_birth_date_format_chk" CHECK ("birth_date" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  CONSTRAINT "bank_complaint_phone_format_chk" CHECK ("phone" ~ '^\\+7[0-9]{10}$'),
  CONSTRAINT "bank_complaint_phone_hash_chk" CHECK ("phone_search_hash" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "bank_complaint_body_length_chk" CHECK (char_length(btrim("body")) between 30 and 4000),
  CONSTRAINT "bank_complaint_status_chk" CHECK ("status" in ('new', 'sent_to_bank', 'resolved', 'rejected')),
  CONSTRAINT "bank_complaint_idempotency_hash_chk" CHECK ("idempotency_key_hash" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "bank_complaint_submission_hash_chk" CHECK ("submission_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "catalog"."bank_complaint" ADD CONSTRAINT "bank_complaint_bank_id_bank_id_fk" FOREIGN KEY ("bank_id") REFERENCES "catalog"."bank"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bank_complaint_public_id_uidx" ON "catalog"."bank_complaint" USING btree ("public_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bank_complaint_idempotency_key_hash_uidx" ON "catalog"."bank_complaint" USING btree ("idempotency_key_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_complaint_bank_status_created_idx" ON "catalog"."bank_complaint" USING btree ("bank_id", "status", "created_at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_complaint_phone_hash_idx" ON "catalog"."bank_complaint" USING btree ("phone_search_hash", "created_at" DESC NULLS LAST);
--> statement-breakpoint
DO $$
DECLARE
  application_role name;
BEGIN
  SELECT rolname
    INTO application_role
  FROM pg_roles
  WHERE shobj_description(oid, 'pg_authid') = 'bank-scanner:application';

  IF application_role IS NULL THEN
    RAISE EXCEPTION 'Bank Scanner application role is not marked by the bootstrap script';
  END IF;

  EXECUTE format(
    'GRANT SELECT, INSERT, UPDATE ON catalog.bank_complaint TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT USAGE, SELECT ON SEQUENCE catalog.bank_complaint_id_seq TO %I',
    application_role
  );
END;
$$;
