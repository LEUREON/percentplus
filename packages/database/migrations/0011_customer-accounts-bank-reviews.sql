CREATE TABLE IF NOT EXISTS "identity"."customer_account" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "identity"."customer_account_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"display_name" text NOT NULL,
	"password_hash" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "customer_account_email_format_chk" CHECK (char_length("identity"."customer_account"."email") between 3 and 254 and "identity"."customer_account"."email" ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
	CONSTRAINT "customer_account_display_name_length_chk" CHECK (char_length(btrim("identity"."customer_account"."display_name")) between 2 and 80),
	CONSTRAINT "customer_account_status_chk" CHECK ("identity"."customer_account"."status" in ('active', 'blocked', 'archived'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "identity"."customer_session" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "identity"."customer_session_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" bigint NOT NULL,
	"token_hash" char(64) NOT NULL,
	"csrf_token_hash" char(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_ip" "inet",
	"user_agent" text,
	CONSTRAINT "customer_session_token_hash_format_chk" CHECK ("identity"."customer_session"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "customer_session_csrf_hash_format_chk" CHECK ("identity"."customer_session"."csrf_token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "customer_session_expiry_chk" CHECK ("identity"."customer_session"."expires_at" > "identity"."customer_session"."created_at")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "catalog"."bank_review" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "catalog"."bank_review_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"bank_id" bigint NOT NULL,
	"customer_id" bigint NOT NULL,
	"rating" integer NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"moderation_note" text,
	"moderated_by" bigint,
	"moderated_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "bank_review_rating_chk" CHECK ("catalog"."bank_review"."rating" between 1 and 5),
	CONSTRAINT "bank_review_title_length_chk" CHECK (char_length(btrim("catalog"."bank_review"."title")) between 5 and 120),
	CONSTRAINT "bank_review_body_length_chk" CHECK (char_length(btrim("catalog"."bank_review"."body")) between 30 and 3000),
	CONSTRAINT "bank_review_status_chk" CHECK ("catalog"."bank_review"."status" in ('pending', 'published', 'rejected')),
	CONSTRAINT "bank_review_publication_state_chk" CHECK (("catalog"."bank_review"."status" = 'published' and "catalog"."bank_review"."published_at" is not null)
        or ("catalog"."bank_review"."status" <> 'published' and "catalog"."bank_review"."published_at" is null))
);
--> statement-breakpoint
ALTER TABLE "identity"."customer_session" ADD CONSTRAINT "customer_session_customer_id_customer_account_id_fk" FOREIGN KEY ("customer_id") REFERENCES "identity"."customer_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_bank_id_bank_id_fk" FOREIGN KEY ("bank_id") REFERENCES "catalog"."bank"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_customer_id_customer_account_id_fk" FOREIGN KEY ("customer_id") REFERENCES "identity"."customer_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review" ADD CONSTRAINT "bank_review_moderated_by_crm_user_id_fk" FOREIGN KEY ("moderated_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customer_account_public_id_uidx" ON "identity"."customer_account" USING btree ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customer_account_active_email_uidx" ON "identity"."customer_account" USING btree (lower("email")) WHERE "identity"."customer_account"."archived_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_account_status_updated_at_idx" ON "identity"."customer_account" USING btree ("status","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customer_session_public_id_uidx" ON "identity"."customer_session" USING btree ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customer_session_token_hash_uidx" ON "identity"."customer_session" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_session_customer_id_idx" ON "identity"."customer_session" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_session_active_customer_expires_idx" ON "identity"."customer_session" USING btree ("customer_id","expires_at") WHERE "identity"."customer_session"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_session_active_expires_idx" ON "identity"."customer_session" USING btree ("expires_at") WHERE "identity"."customer_session"."revoked_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bank_review_public_id_uidx" ON "catalog"."bank_review" USING btree ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bank_review_active_bank_customer_uidx" ON "catalog"."bank_review" USING btree ("bank_id","customer_id") WHERE "catalog"."bank_review"."archived_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_review_bank_status_published_idx" ON "catalog"."bank_review" USING btree ("bank_id","status","published_at" DESC NULLS LAST,"public_id" DESC NULLS LAST) WHERE "catalog"."bank_review"."archived_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_review_customer_created_idx" ON "catalog"."bank_review" USING btree ("customer_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_review_moderated_by_idx" ON "catalog"."bank_review" USING btree ("moderated_by");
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
    'GRANT SELECT, INSERT, UPDATE ON identity.customer_account, identity.customer_session, catalog.bank_review TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT USAGE, SELECT ON SEQUENCE identity.customer_account_id_seq, identity.customer_session_id_seq, catalog.bank_review_id_seq TO %I',
    application_role
  );
END;
$$;
--> statement-breakpoint
COMMENT ON TABLE "identity"."customer_account" IS
  'Public website accounts; passwords are stored only as versioned scrypt hashes.';
--> statement-breakpoint
COMMENT ON TABLE "identity"."customer_session" IS
  'Public website sessions; only SHA-256 hashes of session and CSRF tokens are stored.';
--> statement-breakpoint
COMMENT ON TABLE "catalog"."bank_review" IS
  'Authenticated customer reviews. New reviews are pending until CRM moderation.';
