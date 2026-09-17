CREATE TABLE IF NOT EXISTS "identity"."auth_session" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "identity"."auth_session_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"user_id" bigint NOT NULL,
	"token_hash" char(64) NOT NULL,
	"csrf_token_hash" char(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_ip" "inet",
	"user_agent" text,
	CONSTRAINT "auth_session_token_hash_format_chk" CHECK ("identity"."auth_session"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "auth_session_csrf_hash_format_chk" CHECK ("identity"."auth_session"."csrf_token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "auth_session_expiry_chk" CHECK ("identity"."auth_session"."expires_at" > "identity"."auth_session"."created_at")
);
--> statement-breakpoint
ALTER TABLE "identity"."auth_session" ADD CONSTRAINT "auth_session_user_id_crm_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "identity"."crm_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "auth_session_public_id_uidx" ON "identity"."auth_session" USING btree ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "auth_session_token_hash_uidx" ON "identity"."auth_session" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "auth_session_user_id_idx" ON "identity"."auth_session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "auth_session_active_user_expires_idx" ON "identity"."auth_session" USING btree ("user_id","expires_at") WHERE "identity"."auth_session"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "auth_session_active_expires_idx" ON "identity"."auth_session" USING btree ("expires_at") WHERE "identity"."auth_session"."revoked_at" is null;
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
    'GRANT SELECT, INSERT, UPDATE ON identity.auth_session TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT USAGE, SELECT ON SEQUENCE identity.auth_session_id_seq TO %I',
    application_role
  );
END;
$$;
--> statement-breakpoint
COMMENT ON TABLE "identity"."auth_session" IS
  'Server-side CRM sessions; only SHA-256 hashes of session and CSRF tokens are stored.';
