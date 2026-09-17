CREATE SCHEMA IF NOT EXISTS "consultations";
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "consultations"."consent_record" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "consultations"."consent_record_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"consultation_request_id" bigint NOT NULL,
	"consent_type" text NOT NULL,
	"document_version" text NOT NULL,
	"document_url" text NOT NULL,
	"document_hash" char(64) NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" "inet" NOT NULL,
	"user_agent" text,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "consent_record_type_chk" CHECK ("consultations"."consent_record"."consent_type" in ('personal_data_processing', 'consultation_contact', 'marketing')),
	CONSTRAINT "consent_record_version_not_blank_chk" CHECK (btrim("consultations"."consent_record"."document_version") <> ''),
	CONSTRAINT "consent_record_url_not_blank_chk" CHECK (btrim("consultations"."consent_record"."document_url") <> ''),
	CONSTRAINT "consent_record_hash_chk" CHECK ("consultations"."consent_record"."document_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "consultations"."consultation_comment" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "consultations"."consultation_comment_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"consultation_request_id" bigint NOT NULL,
	"author_user_id" bigint NOT NULL,
	"body" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"anonymized_at" timestamp with time zone,
	CONSTRAINT "consultation_comment_body_chk" CHECK (("consultations"."consultation_comment"."anonymized_at" is null and "consultations"."consultation_comment"."body" is not null and btrim("consultations"."consultation_comment"."body") <> '') or ("consultations"."consultation_comment"."anonymized_at" is not null and "consultations"."consultation_comment"."body" is null))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "consultations"."consultation_request_topic" (
	"consultation_request_id" bigint NOT NULL,
	"topic_code" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consultation_request_topic_pk" PRIMARY KEY("consultation_request_id","topic_code"),
	CONSTRAINT "consultation_request_topic_code_chk" CHECK ("consultations"."consultation_request_topic"."topic_code" in ('deposit_selection', 'investment_products'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "consultations"."consultation_request" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "consultations"."consultation_request_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"deposit_offer_id" bigint,
	"name" text,
	"phone" text,
	"email" text,
	"preferred_contact_method" text NOT NULL,
	"preferred_contact_time" text,
	"desired_amount" numeric(18, 2),
	"desired_term_days" integer,
	"currency_code" char(3),
	"region_code" text,
	"comment" text,
	"status" text DEFAULT 'new' NOT NULL,
	"assigned_to" bigint,
	"assigned_by" bigint,
	"assigned_at" timestamp with time zone,
	"phone_search_hash" char(64),
	"idempotency_key_hash" char(64) NOT NULL,
	"submission_hash" char(64) NOT NULL,
	"utm_source" text,
	"utm_medium" text,
	"utm_campaign" text,
	"utm_content" text,
	"utm_term" text,
	"retention_until" timestamp with time zone NOT NULL,
	"revision" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"anonymized_at" timestamp with time zone,
	"anonymized_by" bigint,
	CONSTRAINT "consultation_request_contact_method_chk" CHECK ("consultations"."consultation_request"."preferred_contact_method" in ('phone', 'email')),
	CONSTRAINT "consultation_request_status_chk" CHECK ("consultations"."consultation_request"."status" in ('new', 'assigned', 'contacted', 'scheduled', 'completed', 'declined', 'spam')),
	CONSTRAINT "consultation_request_currency_chk" CHECK ("consultations"."consultation_request"."currency_code" is null or "consultations"."consultation_request"."currency_code" ~ '^[A-Z]{3}$'),
	CONSTRAINT "consultation_request_desired_amount_chk" CHECK ("consultations"."consultation_request"."desired_amount" is null or "consultations"."consultation_request"."desired_amount" >= 0),
	CONSTRAINT "consultation_request_desired_term_chk" CHECK ("consultations"."consultation_request"."desired_term_days" is null or "consultations"."consultation_request"."desired_term_days" > 0),
	CONSTRAINT "consultation_request_phone_hash_chk" CHECK ("consultations"."consultation_request"."phone_search_hash" is null or "consultations"."consultation_request"."phone_search_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "consultation_request_idempotency_hash_chk" CHECK ("consultations"."consultation_request"."idempotency_key_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "consultation_request_submission_hash_chk" CHECK ("consultations"."consultation_request"."submission_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "consultation_request_revision_chk" CHECK ("consultations"."consultation_request"."revision" > 0),
	CONSTRAINT "consultation_request_personal_data_chk" CHECK (("consultations"."consultation_request"."anonymized_at" is null and "consultations"."consultation_request"."name" is not null and "consultations"."consultation_request"."phone" is not null and "consultations"."consultation_request"."phone_search_hash" is not null) or ("consultations"."consultation_request"."anonymized_at" is not null and "consultations"."consultation_request"."name" is null and "consultations"."consultation_request"."phone" is null and "consultations"."consultation_request"."email" is null and "consultations"."consultation_request"."phone_search_hash" is null))
);
--> statement-breakpoint
ALTER TABLE "consultations"."consent_record" ADD CONSTRAINT "consent_record_consultation_request_id_consultation_request_id_fk" FOREIGN KEY ("consultation_request_id") REFERENCES "consultations"."consultation_request"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultations"."consultation_comment" ADD CONSTRAINT "consultation_comment_consultation_request_id_consultation_request_id_fk" FOREIGN KEY ("consultation_request_id") REFERENCES "consultations"."consultation_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultations"."consultation_comment" ADD CONSTRAINT "consultation_comment_author_user_id_crm_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "identity"."crm_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultations"."consultation_request_topic" ADD CONSTRAINT "consultation_request_topic_consultation_request_id_consultation_request_id_fk" FOREIGN KEY ("consultation_request_id") REFERENCES "consultations"."consultation_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultations"."consultation_request" ADD CONSTRAINT "consultation_request_deposit_offer_id_deposit_offer_id_fk" FOREIGN KEY ("deposit_offer_id") REFERENCES "catalog"."deposit_offer"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultations"."consultation_request" ADD CONSTRAINT "consultation_request_assigned_to_crm_user_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultations"."consultation_request" ADD CONSTRAINT "consultation_request_assigned_by_crm_user_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultations"."consultation_request" ADD CONSTRAINT "consultation_request_anonymized_by_crm_user_id_fk" FOREIGN KEY ("anonymized_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "consent_record_public_id_uidx" ON "consultations"."consent_record" USING btree ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "consent_record_request_type_uidx" ON "consultations"."consent_record" USING btree ("consultation_request_id","consent_type");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "consultation_comment_public_id_uidx" ON "consultations"."consultation_comment" USING btree ("public_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "consultation_comment_request_created_idx" ON "consultations"."consultation_comment" USING btree ("consultation_request_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "consultation_comment_author_user_id_idx" ON "consultations"."consultation_comment" USING btree ("author_user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "consultation_request_topic_code_request_idx" ON "consultations"."consultation_request_topic" USING btree ("topic_code","consultation_request_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "consultation_request_public_id_uidx" ON "consultations"."consultation_request" USING btree ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "consultation_request_idempotency_key_hash_uidx" ON "consultations"."consultation_request" USING btree ("idempotency_key_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "consultation_request_status_created_cursor_idx" ON "consultations"."consultation_request" USING btree ("status","created_at" DESC NULLS LAST,"public_id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "consultation_request_created_cursor_idx" ON "consultations"."consultation_request" USING btree ("created_at" DESC NULLS LAST,"public_id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "consultation_request_assigned_status_created_idx" ON "consultations"."consultation_request" USING btree ("assigned_to","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "consultation_request_deposit_offer_id_idx" ON "consultations"."consultation_request" USING btree ("deposit_offer_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "consultation_request_assigned_by_idx" ON "consultations"."consultation_request" USING btree ("assigned_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "consultation_request_anonymized_by_idx" ON "consultations"."consultation_request" USING btree ("anonymized_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "consultation_request_phone_hash_idx" ON "consultations"."consultation_request" USING btree ("phone_search_hash") WHERE "consultations"."consultation_request"."phone_search_hash" is not null and "consultations"."consultation_request"."anonymized_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "consultation_request_retention_due_idx" ON "consultations"."consultation_request" USING btree ("retention_until") WHERE "consultations"."consultation_request"."anonymized_at" is null;
--> statement-breakpoint
CREATE FUNCTION "consultations"."protect_consent_record"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Consent records are append-only and cannot be deleted'
      USING ERRCODE = '55000';
  END IF;

  IF OLD.revoked_at IS NOT NULL
    OR NEW.revoked_at IS NULL
    OR (to_jsonb(NEW) - 'revoked_at') <> (to_jsonb(OLD) - 'revoked_at')
  THEN
    RAISE EXCEPTION 'Consent records may only be revoked once'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "consent_record_append_only_trg"
BEFORE UPDATE OR DELETE ON "consultations"."consent_record"
FOR EACH ROW EXECUTE FUNCTION "consultations"."protect_consent_record"();
--> statement-breakpoint
CREATE FUNCTION "consultations"."protect_consultation_comment"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Consultation comments cannot be deleted'
      USING ERRCODE = '55000';
  END IF;

  IF OLD.anonymized_at IS NOT NULL
    OR NEW.anonymized_at IS NULL
    OR NEW.body IS NOT NULL
    OR (to_jsonb(NEW) - ARRAY['body', 'anonymized_at'])
      <> (to_jsonb(OLD) - ARRAY['body', 'anonymized_at'])
  THEN
    RAISE EXCEPTION 'Consultation comments may only be anonymized once'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "consultation_comment_anonymize_only_trg"
BEFORE UPDATE OR DELETE ON "consultations"."consultation_comment"
FOR EACH ROW EXECUTE FUNCTION "consultations"."protect_consultation_comment"();
--> statement-breakpoint
REVOKE ALL ON FUNCTION "consultations"."protect_consent_record"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "consultations"."protect_consultation_comment"() FROM PUBLIC;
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
    'GRANT USAGE ON SCHEMA consultations TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT SELECT, INSERT, UPDATE ON consultations.consultation_request TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT SELECT, INSERT ON consultations.consultation_request_topic TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT SELECT, INSERT, UPDATE ON consultations.consent_record, consultations.consultation_comment TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA consultations TO %I',
    application_role
  );
END;
$$;
--> statement-breakpoint
COMMENT ON TABLE "consultations"."consultation_request" IS
  'Consultation requests for individuals; direct contact data is revealed separately and audited.';
COMMENT ON TABLE "consultations"."consent_record" IS
  'Append-only evidence of the exact consent document accepted by the visitor.';
COMMENT ON TABLE "consultations"."consultation_comment" IS
  'Internal CRM comments; updates are limited to one-way anonymization.';
