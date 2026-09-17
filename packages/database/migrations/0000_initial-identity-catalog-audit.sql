CREATE SCHEMA IF NOT EXISTS "audit";
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS "catalog";
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS "identity";
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "audit"."audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit"."audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"actor_user_id" bigint,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" bigint,
	"entity_public_id" uuid,
	"request_id" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"ip_address" "inet",
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_log_action_not_blank_chk" CHECK (btrim("audit"."audit_log"."action") <> ''),
	CONSTRAINT "audit_log_entity_type_not_blank_chk" CHECK (btrim("audit"."audit_log"."entity_type") <> ''),
	CONSTRAINT "audit_log_request_id_not_blank_chk" CHECK (btrim("audit"."audit_log"."request_id") <> '')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "catalog"."bank" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "catalog"."bank_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"short_name" text,
	"legal_name" text,
	"license_number" text,
	"bic" text,
	"inn" text,
	"website_url" text,
	"logo_file_id" bigint,
	"description" text,
	"is_deposit_insurance_member" boolean,
	"status" text DEFAULT 'draft' NOT NULL,
	"checked_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by" bigint,
	"updated_by" bigint,
	CONSTRAINT "bank_slug_format_chk" CHECK ("catalog"."bank"."slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
	CONSTRAINT "bank_name_not_blank_chk" CHECK (btrim("catalog"."bank"."name") <> ''),
	CONSTRAINT "bank_status_chk" CHECK ("catalog"."bank"."status" in ('draft', 'active', 'archived')),
	CONSTRAINT "bank_revision_positive_chk" CHECK ("catalog"."bank"."revision" > 0),
	CONSTRAINT "bank_bic_format_chk" CHECK ("catalog"."bank"."bic" is null or "catalog"."bank"."bic" ~ '^[0-9]{9}$'),
	CONSTRAINT "bank_inn_format_chk" CHECK ("catalog"."bank"."inn" is null or "catalog"."bank"."inn" ~ '^(?:[0-9]{10}|[0-9]{12})$')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "catalog"."deposit_offer_version" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "catalog"."deposit_offer_version_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"deposit_offer_id" bigint NOT NULL,
	"version_number" integer NOT NULL,
	"publication_status" text DEFAULT 'draft' NOT NULL,
	"currency_code" char(3) NOT NULL,
	"opening_channel" text NOT NULL,
	"resident_only" boolean DEFAULT true NOT NULL,
	"all_regions" boolean DEFAULT true NOT NULL,
	"min_term_days" integer NOT NULL,
	"max_term_days" integer NOT NULL,
	"min_amount" numeric(18, 2) NOT NULL,
	"max_amount" numeric(18, 2),
	"interest_payment_frequency" text NOT NULL,
	"capitalization_available" boolean DEFAULT false NOT NULL,
	"replenishment_available" boolean DEFAULT false NOT NULL,
	"partial_withdrawal_available" boolean DEFAULT false NOT NULL,
	"auto_renewal_available" boolean DEFAULT false NOT NULL,
	"early_termination_rule" text NOT NULL,
	"early_termination_rate" numeric(7, 4),
	"special_conditions" text,
	"extra_conditions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"source_url" text,
	"source_checked_at" timestamp with time zone,
	"source_hash" text,
	"valid_from" timestamp with time zone,
	"valid_to" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"submitted_by" bigint,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" bigint,
	"review_comment" text,
	"published_at" timestamp with time zone,
	"published_by" bigint,
	"revision" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" bigint,
	"updated_by" bigint,
	CONSTRAINT "deposit_offer_version_number_positive_chk" CHECK ("catalog"."deposit_offer_version"."version_number" > 0),
	CONSTRAINT "deposit_offer_version_publication_status_chk" CHECK ("catalog"."deposit_offer_version"."publication_status" in ('draft', 'in_review', 'approved', 'published', 'rejected', 'archived')),
	CONSTRAINT "deposit_offer_version_currency_code_chk" CHECK ("catalog"."deposit_offer_version"."currency_code" ~ '^[A-Z]{3}$'),
	CONSTRAINT "deposit_offer_version_opening_channel_chk" CHECK ("catalog"."deposit_offer_version"."opening_channel" in ('online', 'branch', 'mobile', 'any')),
	CONSTRAINT "deposit_offer_version_term_range_chk" CHECK ("catalog"."deposit_offer_version"."min_term_days" > 0 and "catalog"."deposit_offer_version"."max_term_days" >= "catalog"."deposit_offer_version"."min_term_days"),
	CONSTRAINT "deposit_offer_version_amount_range_chk" CHECK ("catalog"."deposit_offer_version"."min_amount" >= 0 and ("catalog"."deposit_offer_version"."max_amount" is null or "catalog"."deposit_offer_version"."max_amount" >= "catalog"."deposit_offer_version"."min_amount")),
	CONSTRAINT "deposit_offer_version_payment_frequency_chk" CHECK ("catalog"."deposit_offer_version"."interest_payment_frequency" in ('monthly', 'quarterly', 'annually', 'at_maturity', 'upfront')),
	CONSTRAINT "deposit_offer_version_early_termination_rule_chk" CHECK ("catalog"."deposit_offer_version"."early_termination_rule" in ('demand_rate', 'preferential', 'custom')),
	CONSTRAINT "deposit_offer_version_early_termination_rate_chk" CHECK ("catalog"."deposit_offer_version"."early_termination_rate" is null or ("catalog"."deposit_offer_version"."early_termination_rate" >= 0 and "catalog"."deposit_offer_version"."early_termination_rate" <= 100)),
	CONSTRAINT "deposit_offer_version_validity_chk" CHECK ("catalog"."deposit_offer_version"."valid_to" is null or ("catalog"."deposit_offer_version"."valid_from" is not null and "catalog"."deposit_offer_version"."valid_to" > "catalog"."deposit_offer_version"."valid_from")),
	CONSTRAINT "deposit_offer_version_revision_positive_chk" CHECK ("catalog"."deposit_offer_version"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "catalog"."deposit_offer" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "catalog"."deposit_offer_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"deposit_product_id" bigint NOT NULL,
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"external_code" text,
	"current_published_version_id" bigint,
	"status" text DEFAULT 'draft' NOT NULL,
	"popularity_score" numeric(12, 4) DEFAULT '0' NOT NULL,
	"revision" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by" bigint,
	"updated_by" bigint,
	CONSTRAINT "deposit_offer_slug_format_chk" CHECK ("catalog"."deposit_offer"."slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
	CONSTRAINT "deposit_offer_status_chk" CHECK ("catalog"."deposit_offer"."status" in ('draft', 'active', 'archived')),
	CONSTRAINT "deposit_offer_popularity_nonnegative_chk" CHECK ("catalog"."deposit_offer"."popularity_score" >= 0),
	CONSTRAINT "deposit_offer_revision_positive_chk" CHECK ("catalog"."deposit_offer"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "catalog"."deposit_product" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "catalog"."deposit_product_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"bank_id" bigint NOT NULL,
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"external_code" text,
	"name" text NOT NULL,
	"summary" text,
	"description" text,
	"audience" text DEFAULT 'individual' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"seo_title" text,
	"seo_description" text,
	"revision" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by" bigint,
	"updated_by" bigint,
	CONSTRAINT "deposit_product_slug_format_chk" CHECK ("catalog"."deposit_product"."slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
	CONSTRAINT "deposit_product_name_not_blank_chk" CHECK (btrim("catalog"."deposit_product"."name") <> ''),
	CONSTRAINT "deposit_product_audience_chk" CHECK ("catalog"."deposit_product"."audience" = 'individual'),
	CONSTRAINT "deposit_product_status_chk" CHECK ("catalog"."deposit_product"."status" in ('draft', 'active', 'archived')),
	CONSTRAINT "deposit_product_revision_positive_chk" CHECK ("catalog"."deposit_product"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "catalog"."interest_rate_band" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "catalog"."interest_rate_band_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"offer_version_id" bigint NOT NULL,
	"currency_code" char(3) NOT NULL,
	"amount_from" numeric(18, 2) NOT NULL,
	"amount_to" numeric(18, 2),
	"term_from_days" integer NOT NULL,
	"term_to_days" integer NOT NULL,
	"nominal_rate" numeric(7, 4) NOT NULL,
	"effective_rate" numeric(7, 4),
	"rate_kind" text DEFAULT 'base' NOT NULL,
	"condition_group" text,
	"display_priority" integer DEFAULT 0 NOT NULL,
	"revision" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interest_rate_band_currency_code_chk" CHECK ("catalog"."interest_rate_band"."currency_code" ~ '^[A-Z]{3}$'),
	CONSTRAINT "interest_rate_band_amount_range_chk" CHECK ("catalog"."interest_rate_band"."amount_from" >= 0 and ("catalog"."interest_rate_band"."amount_to" is null or "catalog"."interest_rate_band"."amount_to" >= "catalog"."interest_rate_band"."amount_from")),
	CONSTRAINT "interest_rate_band_term_range_chk" CHECK ("catalog"."interest_rate_band"."term_from_days" > 0 and "catalog"."interest_rate_band"."term_to_days" >= "catalog"."interest_rate_band"."term_from_days"),
	CONSTRAINT "interest_rate_band_nominal_rate_chk" CHECK ("catalog"."interest_rate_band"."nominal_rate" >= 0 and "catalog"."interest_rate_band"."nominal_rate" <= 100),
	CONSTRAINT "interest_rate_band_effective_rate_chk" CHECK ("catalog"."interest_rate_band"."effective_rate" is null or ("catalog"."interest_rate_band"."effective_rate" >= 0 and "catalog"."interest_rate_band"."effective_rate" <= 100)),
	CONSTRAINT "interest_rate_band_rate_kind_chk" CHECK ("catalog"."interest_rate_band"."rate_kind" in ('base', 'conditional', 'promotional')),
	CONSTRAINT "interest_rate_band_display_priority_nonnegative_chk" CHECK ("catalog"."interest_rate_band"."display_priority" >= 0),
	CONSTRAINT "interest_rate_band_revision_positive_chk" CHECK ("catalog"."interest_rate_band"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "identity"."crm_user_role" (
	"user_id" bigint NOT NULL,
	"role_id" bigint NOT NULL,
	"granted_by" bigint,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crm_user_role_pk" PRIMARY KEY("user_id","role_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "identity"."crm_user" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "identity"."crm_user_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"display_name" text NOT NULL,
	"password_hash" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"last_login_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by" bigint,
	"updated_by" bigint,
	CONSTRAINT "crm_user_email_not_blank_chk" CHECK (btrim("identity"."crm_user"."email") <> ''),
	CONSTRAINT "crm_user_display_name_not_blank_chk" CHECK (btrim("identity"."crm_user"."display_name") <> ''),
	CONSTRAINT "crm_user_status_chk" CHECK ("identity"."crm_user"."status" in ('active', 'blocked', 'archived')),
	CONSTRAINT "crm_user_revision_positive_chk" CHECK ("identity"."crm_user"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "identity"."permission" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "identity"."permission_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "permission_code_format_chk" CHECK ("identity"."permission"."code" ~ '^[a-z][a-z0-9_.]*$'),
	CONSTRAINT "permission_name_not_blank_chk" CHECK (btrim("identity"."permission"."name") <> '')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "identity"."role_permission" (
	"role_id" bigint NOT NULL,
	"permission_id" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "role_permission_pk" PRIMARY KEY("role_id","permission_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "identity"."role" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "identity"."role_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"is_system" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "role_code_format_chk" CHECK ("identity"."role"."code" ~ '^[a-z][a-z0-9_]*$'),
	CONSTRAINT "role_name_not_blank_chk" CHECK (btrim("identity"."role"."name") <> '')
);
--> statement-breakpoint
ALTER TABLE "audit"."audit_log" ADD CONSTRAINT "audit_log_actor_user_id_crm_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "identity"."crm_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."bank" ADD CONSTRAINT "bank_created_by_crm_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."bank" ADD CONSTRAINT "bank_updated_by_crm_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD CONSTRAINT "deposit_offer_version_deposit_offer_id_deposit_offer_id_fk" FOREIGN KEY ("deposit_offer_id") REFERENCES "catalog"."deposit_offer"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD CONSTRAINT "deposit_offer_version_submitted_by_crm_user_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD CONSTRAINT "deposit_offer_version_reviewed_by_crm_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD CONSTRAINT "deposit_offer_version_published_by_crm_user_id_fk" FOREIGN KEY ("published_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD CONSTRAINT "deposit_offer_version_created_by_crm_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_version" ADD CONSTRAINT "deposit_offer_version_updated_by_crm_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer" ADD CONSTRAINT "deposit_offer_deposit_product_id_deposit_product_id_fk" FOREIGN KEY ("deposit_product_id") REFERENCES "catalog"."deposit_product"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer" ADD CONSTRAINT "deposit_offer_created_by_crm_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer" ADD CONSTRAINT "deposit_offer_updated_by_crm_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_product" ADD CONSTRAINT "deposit_product_bank_id_bank_id_fk" FOREIGN KEY ("bank_id") REFERENCES "catalog"."bank"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_product" ADD CONSTRAINT "deposit_product_created_by_crm_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."deposit_product" ADD CONSTRAINT "deposit_product_updated_by_crm_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."interest_rate_band" ADD CONSTRAINT "interest_rate_band_offer_version_id_deposit_offer_version_id_fk" FOREIGN KEY ("offer_version_id") REFERENCES "catalog"."deposit_offer_version"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."crm_user_role" ADD CONSTRAINT "crm_user_role_user_id_crm_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "identity"."crm_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."crm_user_role" ADD CONSTRAINT "crm_user_role_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "identity"."role"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."crm_user_role" ADD CONSTRAINT "crm_user_role_granted_by_crm_user_id_fk" FOREIGN KEY ("granted_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."crm_user" ADD CONSTRAINT "crm_user_created_by_crm_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."crm_user" ADD CONSTRAINT "crm_user_updated_by_crm_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."role_permission" ADD CONSTRAINT "role_permission_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "identity"."role"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."role_permission" ADD CONSTRAINT "role_permission_permission_id_permission_id_fk" FOREIGN KEY ("permission_id") REFERENCES "identity"."permission"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_actor_user_created_at_idx" ON "audit"."audit_log" USING btree ("actor_user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_entity_created_at_idx" ON "audit"."audit_log" USING btree ("entity_type","entity_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_request_id_idx" ON "audit"."audit_log" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_created_at_idx" ON "audit"."audit_log" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bank_public_id_uidx" ON "catalog"."bank" USING btree ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bank_active_slug_uidx" ON "catalog"."bank" USING btree ("slug") WHERE "catalog"."bank"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bank_active_license_number_uidx" ON "catalog"."bank" USING btree ("license_number") WHERE "catalog"."bank"."license_number" is not null and "catalog"."bank"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bank_active_bic_uidx" ON "catalog"."bank" USING btree ("bic") WHERE "catalog"."bank"."bic" is not null and "catalog"."bank"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bank_active_inn_uidx" ON "catalog"."bank" USING btree ("inn") WHERE "catalog"."bank"."inn" is not null and "catalog"."bank"."archived_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_status_updated_at_idx" ON "catalog"."bank" USING btree ("status","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_created_by_idx" ON "catalog"."bank" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_updated_by_idx" ON "catalog"."bank" USING btree ("updated_by");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deposit_offer_version_offer_number_uidx" ON "catalog"."deposit_offer_version" USING btree ("deposit_offer_id","version_number");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deposit_offer_version_id_offer_uidx" ON "catalog"."deposit_offer_version" USING btree ("id","deposit_offer_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_offer_version_status_updated_at_idx" ON "catalog"."deposit_offer_version" USING btree ("publication_status","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deposit_offer_version_current_published_uidx" ON "catalog"."deposit_offer_version" USING btree ("deposit_offer_id","valid_from" DESC NULLS LAST) WHERE "catalog"."deposit_offer_version"."publication_status" = 'published' and "catalog"."deposit_offer_version"."valid_to" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deposit_offer_version_id_currency_uidx" ON "catalog"."deposit_offer_version" USING btree ("id","currency_code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_offer_version_submitted_by_idx" ON "catalog"."deposit_offer_version" USING btree ("submitted_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_offer_version_reviewed_by_idx" ON "catalog"."deposit_offer_version" USING btree ("reviewed_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_offer_version_published_by_idx" ON "catalog"."deposit_offer_version" USING btree ("published_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_offer_version_created_by_idx" ON "catalog"."deposit_offer_version" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_offer_version_updated_by_idx" ON "catalog"."deposit_offer_version" USING btree ("updated_by");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deposit_offer_public_id_uidx" ON "catalog"."deposit_offer" USING btree ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deposit_offer_active_product_slug_uidx" ON "catalog"."deposit_offer" USING btree ("deposit_product_id","slug") WHERE "catalog"."deposit_offer"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deposit_offer_product_external_code_uidx" ON "catalog"."deposit_offer" USING btree ("deposit_product_id","external_code") WHERE "catalog"."deposit_offer"."external_code" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_offer_deposit_product_id_idx" ON "catalog"."deposit_offer" USING btree ("deposit_product_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_offer_current_published_version_id_idx" ON "catalog"."deposit_offer" USING btree ("current_published_version_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_offer_status_updated_at_idx" ON "catalog"."deposit_offer" USING btree ("status","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_offer_created_by_idx" ON "catalog"."deposit_offer" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_offer_updated_by_idx" ON "catalog"."deposit_offer" USING btree ("updated_by");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deposit_product_public_id_uidx" ON "catalog"."deposit_product" USING btree ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deposit_product_active_bank_slug_uidx" ON "catalog"."deposit_product" USING btree ("bank_id","slug") WHERE "catalog"."deposit_product"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deposit_product_bank_external_code_uidx" ON "catalog"."deposit_product" USING btree ("bank_id","external_code") WHERE "catalog"."deposit_product"."external_code" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_product_bank_id_idx" ON "catalog"."deposit_product" USING btree ("bank_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_product_status_updated_at_idx" ON "catalog"."deposit_product" USING btree ("status","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_product_created_by_idx" ON "catalog"."deposit_product" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_product_updated_by_idx" ON "catalog"."deposit_product" USING btree ("updated_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "interest_rate_band_offer_version_id_idx" ON "catalog"."interest_rate_band" USING btree ("offer_version_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "interest_rate_band_currency_nominal_rate_idx" ON "catalog"."interest_rate_band" USING btree ("currency_code","nominal_rate" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "interest_rate_band_currency_term_idx" ON "catalog"."interest_rate_band" USING btree ("currency_code","term_from_days","term_to_days");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "interest_rate_band_currency_amount_idx" ON "catalog"."interest_rate_band" USING btree ("currency_code","amount_from","amount_to");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "interest_rate_band_exact_range_uidx" ON "catalog"."interest_rate_band" USING btree ("offer_version_id","currency_code","amount_from","amount_to","term_from_days","term_to_days","rate_kind","condition_group") NULLS NOT DISTINCT;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_user_role_role_id_idx" ON "identity"."crm_user_role" USING btree ("role_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_user_role_granted_by_idx" ON "identity"."crm_user_role" USING btree ("granted_by");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "crm_user_public_id_uidx" ON "identity"."crm_user" USING btree ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "crm_user_active_email_uidx" ON "identity"."crm_user" USING btree (lower("email")) WHERE "identity"."crm_user"."archived_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_user_status_updated_at_idx" ON "identity"."crm_user" USING btree ("status","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_user_created_by_idx" ON "identity"."crm_user" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_user_updated_by_idx" ON "identity"."crm_user" USING btree ("updated_by");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "permission_code_uidx" ON "identity"."permission" USING btree ("code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "role_permission_permission_id_idx" ON "identity"."role_permission" USING btree ("permission_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "role_code_uidx" ON "identity"."role" USING btree ("code");
--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer"
ADD CONSTRAINT "deposit_offer_current_version_same_offer_fk"
FOREIGN KEY ("current_published_version_id", "id")
REFERENCES "catalog"."deposit_offer_version" ("id", "deposit_offer_id")
ON DELETE RESTRICT
DEFERRABLE INITIALLY IMMEDIATE;
--> statement-breakpoint
ALTER TABLE "catalog"."interest_rate_band"
ADD CONSTRAINT "interest_rate_band_version_currency_fk"
FOREIGN KEY ("offer_version_id", "currency_code")
REFERENCES "catalog"."deposit_offer_version" ("id", "currency_code")
ON DELETE NO ACTION
DEFERRABLE INITIALLY IMMEDIATE;
--> statement-breakpoint
CREATE FUNCTION "catalog"."validate_current_published_version"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, catalog
AS $$
DECLARE
  selected_status text;
  selected_valid_to timestamptz;
BEGIN
  IF NEW.current_published_version_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT publication_status, valid_to
    INTO selected_status, selected_valid_to
  FROM catalog.deposit_offer_version
  WHERE id = NEW.current_published_version_id
    AND deposit_offer_id = NEW.id;

  IF NOT FOUND
    OR selected_status <> 'published'
    OR selected_valid_to IS NOT NULL
  THEN
    RAISE EXCEPTION
      'current_published_version_id must reference a current published version of the same offer'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "deposit_offer_validate_current_published_version_trg"
BEFORE INSERT OR UPDATE OF "current_published_version_id"
ON "catalog"."deposit_offer"
FOR EACH ROW
EXECUTE FUNCTION "catalog"."validate_current_published_version"();
--> statement-breakpoint
CREATE FUNCTION "catalog"."protect_deposit_offer_version"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.publication_status IN ('published', 'archived') THEN
      RAISE EXCEPTION 'published or archived offer versions are immutable'
        USING ERRCODE = '55000';
    END IF;

    RETURN OLD;
  END IF;

  IF OLD.publication_status IN ('published', 'archived') THEN
    IF NEW.publication_status NOT IN ('published', 'archived')
      OR (
        to_jsonb(NEW)
          - ARRAY[
              'publication_status',
              'valid_to',
              'updated_at',
              'updated_by',
              'revision'
            ]
        <>
        to_jsonb(OLD)
          - ARRAY[
              'publication_status',
              'valid_to',
              'updated_at',
              'updated_by',
              'revision'
            ]
      )
    THEN
      RAISE EXCEPTION 'published or archived offer versions are immutable'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  IF NEW.publication_status = 'published'
    AND OLD.publication_status <> 'published'
  THEN
    IF NEW.source_url IS NULL
      OR NEW.source_checked_at IS NULL
      OR NEW.valid_from IS NULL
      OR NEW.published_at IS NULL
      OR NEW.published_by IS NULL
    THEN
      RAISE EXCEPTION
        'publishing requires source, check time, validity, publication time and publisher'
        USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM catalog.interest_rate_band
      WHERE offer_version_id = NEW.id
    )
    THEN
      RAISE EXCEPTION 'publishing requires at least one interest rate band'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "deposit_offer_version_protect_trg"
BEFORE UPDATE OR DELETE
ON "catalog"."deposit_offer_version"
FOR EACH ROW
EXECUTE FUNCTION "catalog"."protect_deposit_offer_version"();
--> statement-breakpoint
CREATE FUNCTION "catalog"."protect_interest_rate_band"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, catalog
AS $$
DECLARE
  parent_status text;
  target_offer_version_id bigint;
BEGIN
  IF TG_OP = 'DELETE' THEN
    target_offer_version_id := OLD.offer_version_id;
  ELSE
    target_offer_version_id := NEW.offer_version_id;
  END IF;

  SELECT publication_status
    INTO parent_status
  FROM catalog.deposit_offer_version
  WHERE id = target_offer_version_id;

  IF parent_status IN ('published', 'archived') THEN
    RAISE EXCEPTION 'rate bands of published or archived versions are immutable'
      USING ERRCODE = '55000';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "interest_rate_band_protect_trg"
BEFORE INSERT OR UPDATE OR DELETE
ON "catalog"."interest_rate_band"
FOR EACH ROW
EXECUTE FUNCTION "catalog"."protect_interest_rate_band"();
--> statement-breakpoint
CREATE FUNCTION "audit"."reject_audit_log_mutation"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, audit
AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only'
    USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "audit_log_append_only_trg"
BEFORE UPDATE OR DELETE
ON "audit"."audit_log"
FOR EACH ROW
EXECUTE FUNCTION "audit"."reject_audit_log_mutation"();
--> statement-breakpoint
REVOKE ALL ON FUNCTION "catalog"."validate_current_published_version"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "catalog"."protect_deposit_offer_version"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "catalog"."protect_interest_rate_band"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "audit"."reject_audit_log_mutation"() FROM PUBLIC;
--> statement-breakpoint
INSERT INTO "identity"."role" ("code", "name", "description", "is_system")
VALUES
  ('administrator', 'Администратор', 'Управление системой и всеми модулями', true),
  ('catalog_editor', 'Редактор каталога', 'Создание и редактирование каталога', true),
  ('verifier', 'Верификатор', 'Проверка и публикация условий', true),
  ('financial_consultant', 'Финансовый консультант', 'Работа с заявками и консультациями', true),
  ('investment_advisor', 'Инвестиционный советник', 'Подготовка индивидуальных рекомендаций после допуска', true),
  ('compliance', 'Комплаенс', 'Независимая проверка регулируемого контура', true),
  ('analyst', 'Аналитик', 'Чтение каталога и обезличенной аналитики', true),
  ('auditor', 'Аудитор', 'Чтение каталога, версий и аудита', true)
ON CONFLICT ("code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "identity"."permission" ("code", "name")
VALUES
  ('identity.users.manage', 'Управление сотрудниками'),
  ('identity.roles.manage', 'Управление ролями'),
  ('catalog.read', 'Чтение каталога'),
  ('catalog.bank.write', 'Изменение банков'),
  ('catalog.product.write', 'Изменение продуктов'),
  ('catalog.offer.write', 'Изменение предложений'),
  ('catalog.version.create', 'Создание версий условий'),
  ('catalog.version.submit', 'Отправка версии на проверку'),
  ('catalog.version.approve', 'Одобрение версии'),
  ('catalog.version.publish', 'Публикация версии'),
  ('catalog.version.archive', 'Архивирование версии'),
  ('consultations.read', 'Чтение заявок на консультацию'),
  ('consultations.manage', 'Работа с заявками и консультациями'),
  ('consultations.contact.reveal', 'Просмотр полного контакта заявителя'),
  ('advisory.read', 'Чтение регулируемого контура'),
  ('advisory.recommendation.author', 'Подготовка индивидуальной рекомендации'),
  ('advisory.recommendation.approve', 'Одобрение индивидуальной рекомендации'),
  ('advisory.release_gate.manage', 'Управление release gate'),
  ('analytics.read', 'Чтение аналитики'),
  ('audit.read', 'Чтение журнала аудита')
ON CONFLICT ("code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "identity"."role_permission" ("role_id", "permission_id")
SELECT role.id, permission.id
FROM "identity"."role" AS role
CROSS JOIN "identity"."permission" AS permission
WHERE role.code = 'administrator'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
WITH assignments(role_code, permission_code) AS (
  VALUES
    ('catalog_editor', 'catalog.read'),
    ('catalog_editor', 'catalog.bank.write'),
    ('catalog_editor', 'catalog.product.write'),
    ('catalog_editor', 'catalog.offer.write'),
    ('catalog_editor', 'catalog.version.create'),
    ('catalog_editor', 'catalog.version.submit'),
    ('verifier', 'catalog.read'),
    ('verifier', 'catalog.version.approve'),
    ('verifier', 'catalog.version.publish'),
    ('verifier', 'catalog.version.archive'),
    ('financial_consultant', 'consultations.read'),
    ('financial_consultant', 'consultations.manage'),
    ('financial_consultant', 'consultations.contact.reveal'),
    ('investment_advisor', 'consultations.read'),
    ('investment_advisor', 'consultations.manage'),
    ('investment_advisor', 'consultations.contact.reveal'),
    ('investment_advisor', 'advisory.read'),
    ('investment_advisor', 'advisory.recommendation.author'),
    ('compliance', 'consultations.read'),
    ('compliance', 'advisory.read'),
    ('compliance', 'advisory.recommendation.approve'),
    ('compliance', 'advisory.release_gate.manage'),
    ('compliance', 'audit.read'),
    ('analyst', 'catalog.read'),
    ('analyst', 'analytics.read'),
    ('auditor', 'catalog.read'),
    ('auditor', 'audit.read')
)
INSERT INTO "identity"."role_permission" ("role_id", "permission_id")
SELECT role.id, permission.id
FROM assignments
JOIN "identity"."role" AS role ON role.code = assignments.role_code
JOIN "identity"."permission" AS permission
  ON permission.code = assignments.permission_code
ON CONFLICT DO NOTHING;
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
    RAISE EXCEPTION
      'Bank Scanner application role is not marked by the bootstrap script';
  END IF;

  EXECUTE format(
    'GRANT SELECT, INSERT, UPDATE ON identity.crm_user, identity.role, identity.permission TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT SELECT, INSERT, DELETE ON identity.crm_user_role, identity.role_permission TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT SELECT, INSERT, UPDATE ON catalog.bank, catalog.deposit_product, catalog.deposit_offer, catalog.deposit_offer_version TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT SELECT, INSERT, UPDATE, DELETE ON catalog.interest_rate_band TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT SELECT, INSERT ON audit.audit_log TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA identity, catalog, audit TO %I',
    application_role
  );
END;
$$;
--> statement-breakpoint
COMMENT ON TABLE "audit"."audit_log" IS
  'Append-only security and business audit log; update and delete are forbidden.';
COMMENT ON COLUMN "catalog"."deposit_offer"."current_published_version_id" IS
  'Current published, open-ended version of this exact offer.';
