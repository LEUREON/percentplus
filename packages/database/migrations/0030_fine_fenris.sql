CREATE SCHEMA IF NOT EXISTS "content";
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "catalog"."deposit_offer_condition" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "catalog"."deposit_offer_condition_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"offer_version_id" bigint NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"display_priority" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deposit_offer_condition_display_priority_nonnegative_chk" CHECK ("catalog"."deposit_offer_condition"."display_priority" >= 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "content"."bank_logo_file" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "content"."bank_logo_file_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"original_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"byte_size" bigint NOT NULL,
	"width" bigint NOT NULL,
	"height" bigint NOT NULL,
	"content" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" bigint,
	CONSTRAINT "bank_logo_file_mime_type_chk" CHECK ("content"."bank_logo_file"."mime_type" in ('image/png', 'image/webp')),
	CONSTRAINT "bank_logo_file_byte_size_chk" CHECK ("content"."bank_logo_file"."byte_size" between 1 and 524288),
	CONSTRAINT "bank_logo_file_dimensions_chk" CHECK ("content"."bank_logo_file"."width" between 128 and 2048 and "content"."bank_logo_file"."height" between 128 and 2048)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "content"."customer_avatar_file" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "content"."customer_avatar_file_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" bigint NOT NULL,
	"original_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"byte_size" bigint NOT NULL,
	"width" bigint NOT NULL,
	"height" bigint NOT NULL,
	"content" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_avatar_file_mime_type_chk" CHECK ("content"."customer_avatar_file"."mime_type" in ('image/png', 'image/webp')),
	CONSTRAINT "customer_avatar_file_byte_size_chk" CHECK ("content"."customer_avatar_file"."byte_size" between 1 and 524288),
	CONSTRAINT "customer_avatar_file_dimensions_chk" CHECK ("content"."customer_avatar_file"."width" between 128 and 2048 and "content"."customer_avatar_file"."height" between 128 and 2048)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "content"."site_setting" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "content"."site_setting_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"key" text DEFAULT 'primary' NOT NULL,
	"seo" jsonb NOT NULL,
	"ai_access" jsonb NOT NULL,
	"advertising" jsonb NOT NULL,
	"analytics" jsonb NOT NULL,
	"revision" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" bigint,
	CONSTRAINT "site_setting_key_chk" CHECK ("content"."site_setting"."key" = 'primary'),
	CONSTRAINT "site_setting_revision_positive_chk" CHECK ("content"."site_setting"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "catalog"."deposit_offer_data_issue" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "catalog"."deposit_offer_data_issue_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"deposit_offer_id" bigint NOT NULL,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	"page_url" text,
	"status" text DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deposit_offer_data_issue_kind_chk" CHECK ("catalog"."deposit_offer_data_issue"."kind" in ('stale', 'incorrect', 'other')),
	CONSTRAINT "deposit_offer_data_issue_status_chk" CHECK ("catalog"."deposit_offer_data_issue"."status" in ('new', 'in_review', 'resolved')),
	CONSTRAINT "deposit_offer_data_issue_message_length_chk" CHECK (char_length(btrim("catalog"."deposit_offer_data_issue"."message")) between 10 and 2000)
);
--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" DROP CONSTRAINT IF EXISTS "deposit_offer_version_early_termination_rule_chk";--> statement-breakpoint
ALTER TABLE "catalog"."interest_rate_band" DROP CONSTRAINT IF EXISTS "interest_rate_band_rate_kind_chk";--> statement-breakpoint
ALTER TABLE "audit"."audit_log" DROP CONSTRAINT IF EXISTS "audit_log_actor_user_id_crm_user_id_fk";
--> statement-breakpoint
ALTER TABLE "consultations"."consultation_comment" DROP CONSTRAINT IF EXISTS "consultation_comment_author_user_id_crm_user_id_fk";
--> statement-breakpoint
ALTER TABLE "consultations"."consultation_comment" ALTER COLUMN "author_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ALTER COLUMN "rating" SET DATA TYPE numeric(3, 2);--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "early_termination_text" text;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "min_amount_offline" numeric(18, 2);--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "premium" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "premium_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "show_effective_rate" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "replenishment_condition_text" text;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "partial_withdrawal_condition_text" text;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "capitalization_condition_text" text;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "auto_renewal_condition_text" text;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "replenishment_has_addl" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "partial_withdrawal_has_addl" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "capitalization_has_addl" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "auto_renewal_has_addl" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "capitalization_interval" integer DEFAULT 1;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "include_capitalization_in_rate" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "salary_clients_allowed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD COLUMN IF NOT EXISTS "pensioners_allowed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD COLUMN IF NOT EXISTS "opening_rating" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD COLUMN IF NOT EXISTS "product_rating" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD COLUMN IF NOT EXISTS "service_rating" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD COLUMN IF NOT EXISTS "digital_rating" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD COLUMN IF NOT EXISTS "transparency_rating" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD COLUMN IF NOT EXISTS "pros" text;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD COLUMN IF NOT EXISTS "cons" text;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_condition" DROP CONSTRAINT IF EXISTS "deposit_offer_condition_offer_version_id_deposit_offer_version_id_fk";
--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_condition" ADD CONSTRAINT "deposit_offer_condition_offer_version_id_deposit_offer_version_id_fk" FOREIGN KEY ("offer_version_id") REFERENCES "catalog"."deposit_offer_version"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."bank_logo_file" DROP CONSTRAINT IF EXISTS "bank_logo_file_created_by_crm_user_id_fk";
--> statement-breakpoint
ALTER TABLE "content"."bank_logo_file" ADD CONSTRAINT "bank_logo_file_created_by_crm_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."customer_avatar_file" DROP CONSTRAINT IF EXISTS "customer_avatar_file_customer_id_customer_account_id_fk";
--> statement-breakpoint
ALTER TABLE "content"."customer_avatar_file" ADD CONSTRAINT "customer_avatar_file_customer_id_customer_account_id_fk" FOREIGN KEY ("customer_id") REFERENCES "identity"."customer_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."site_setting" DROP CONSTRAINT IF EXISTS "site_setting_updated_by_crm_user_id_fk";
--> statement-breakpoint
ALTER TABLE "content"."site_setting" ADD CONSTRAINT "site_setting_updated_by_crm_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_data_issue" DROP CONSTRAINT IF EXISTS "deposit_offer_data_issue_deposit_offer_id_deposit_offer_id_fk";
--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_data_issue" ADD CONSTRAINT "deposit_offer_data_issue_deposit_offer_id_deposit_offer_id_fk" FOREIGN KEY ("deposit_offer_id") REFERENCES "catalog"."deposit_offer"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deposit_offer_condition_public_id_uidx" ON "catalog"."deposit_offer_condition" USING btree ("public_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_offer_condition_offer_version_id_idx" ON "catalog"."deposit_offer_condition" USING btree ("offer_version_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bank_logo_file_public_id_uidx" ON "content"."bank_logo_file" USING btree ("public_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_logo_file_created_by_idx" ON "content"."bank_logo_file" USING btree ("created_by");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customer_avatar_file_public_id_uidx" ON "content"."customer_avatar_file" USING btree ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customer_avatar_file_customer_id_uidx" ON "content"."customer_avatar_file" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "site_setting_public_id_uidx" ON "content"."site_setting" USING btree ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "site_setting_key_uidx" ON "content"."site_setting" USING btree ("key");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "site_setting_updated_by_idx" ON "content"."site_setting" USING btree ("updated_by");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deposit_offer_data_issue_public_id_uidx" ON "catalog"."deposit_offer_data_issue" USING btree ("public_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_offer_data_issue_offer_status_created_idx" ON "catalog"."deposit_offer_data_issue" USING btree ("deposit_offer_id","status","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "audit"."audit_log" DROP CONSTRAINT IF EXISTS "audit_log_actor_user_id_crm_user_id_fk";
--> statement-breakpoint
ALTER TABLE "audit"."audit_log" ADD CONSTRAINT "audit_log_actor_user_id_crm_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultations"."consultation_comment" DROP CONSTRAINT IF EXISTS "consultation_comment_author_user_id_crm_user_id_fk";
--> statement-breakpoint
ALTER TABLE "consultations"."consultation_comment" ADD CONSTRAINT "consultation_comment_author_user_id_crm_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" DROP CONSTRAINT IF EXISTS "deposit_offer_version_early_termination_rule_chk";
--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD CONSTRAINT "deposit_offer_version_early_termination_rule_chk" CHECK ("catalog"."deposit_offer_version"."early_termination_rule" in ('demand_rate', 'preferential', 'custom', 'special_conditions', 'not_allowed'));--> statement-breakpoint
ALTER TABLE "catalog"."interest_rate_band" DROP CONSTRAINT IF EXISTS "interest_rate_band_rate_kind_chk";
--> statement-breakpoint
ALTER TABLE "catalog"."interest_rate_band" ADD CONSTRAINT "interest_rate_band_rate_kind_chk" CHECK ("catalog"."interest_rate_band"."rate_kind" in ('base', 'conditional', 'promotional', 'salary', 'pensioner'));--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" DROP CONSTRAINT IF EXISTS "bank_review_opening_rating_chk";
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_opening_rating_chk" CHECK ("catalog"."bank_review"."opening_rating" between 1 and 5);--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" DROP CONSTRAINT IF EXISTS "bank_review_product_rating_chk";
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_product_rating_chk" CHECK ("catalog"."bank_review"."product_rating" between 1 and 5);--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" DROP CONSTRAINT IF EXISTS "bank_review_service_rating_chk";
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_service_rating_chk" CHECK ("catalog"."bank_review"."service_rating" between 1 and 5);--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" DROP CONSTRAINT IF EXISTS "bank_review_digital_rating_chk";
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_digital_rating_chk" CHECK ("catalog"."bank_review"."digital_rating" between 1 and 5);--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" DROP CONSTRAINT IF EXISTS "bank_review_transparency_rating_chk";
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_transparency_rating_chk" CHECK ("catalog"."bank_review"."transparency_rating" between 1 and 5);--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" DROP CONSTRAINT IF EXISTS "bank_review_pros_length_chk";
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_pros_length_chk" CHECK ("catalog"."bank_review"."pros" is null or char_length(btrim("catalog"."bank_review"."pros")) between 3 and 1000);--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" DROP CONSTRAINT IF EXISTS "bank_review_cons_length_chk";
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_cons_length_chk" CHECK ("catalog"."bank_review"."cons" is null or char_length(btrim("catalog"."bank_review"."cons")) between 3 and 1000);