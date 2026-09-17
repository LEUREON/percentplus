CREATE TABLE IF NOT EXISTS "content"."bank_logo_file" (
  "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY NOT NULL,
  "public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "original_name" text NOT NULL,
  "mime_type" text NOT NULL,
  "byte_size" bigint NOT NULL,
  "width" bigint NOT NULL,
  "height" bigint NOT NULL,
  "content" bytea NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" bigint,
  CONSTRAINT "bank_logo_file_mime_type_chk" CHECK ("mime_type" in ('image/png', 'image/webp')),
  CONSTRAINT "bank_logo_file_byte_size_chk" CHECK ("byte_size" between 1 and 524288),
  CONSTRAINT "bank_logo_file_dimensions_chk" CHECK ("width" between 128 and 2048 and "height" between 128 and 2048)
);
--> statement-breakpoint
ALTER TABLE "content"."bank_logo_file" ADD CONSTRAINT "bank_logo_file_created_by_crm_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bank_logo_file_public_id_uidx" ON "content"."bank_logo_file" USING btree ("public_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_logo_file_created_by_idx" ON "content"."bank_logo_file" USING btree ("created_by");
--> statement-breakpoint
ALTER TABLE "audit"."audit_log" DROP CONSTRAINT IF EXISTS "audit_log_actor_user_id_crm_user_id_fk";
--> statement-breakpoint
ALTER TABLE "audit"."audit_log" ADD CONSTRAINT "audit_log_actor_user_id_crm_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
UPDATE "content"."site_setting"
SET "advertising" = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        "advertising",
        '{placements,catalog_top}',
        ("advertising" #> '{placements,catalog_top}') || '{"renderMode":"native","embedCode":""}'::jsonb
      ),
      '{placements,catalog_inline}',
      ("advertising" #> '{placements,catalog_inline}') || '{"renderMode":"native","embedCode":""}'::jsonb
    ),
    '{placements,bank_profile}',
    ("advertising" #> '{placements,bank_profile}') || '{"renderMode":"native","embedCode":""}'::jsonb
  ),
  '{placements,rates}',
  ("advertising" #> '{placements,rates}') || '{"renderMode":"native","embedCode":""}'::jsonb
)
WHERE "key" = 'primary';
--> statement-breakpoint
DO $$
DECLARE
  application_role name;
BEGIN
  SELECT rolname INTO application_role
  FROM pg_roles
  WHERE shobj_description(oid, 'pg_authid') = 'bank-scanner:application';

  IF application_role IS NULL THEN
    RAISE EXCEPTION 'Bank Scanner application role is not marked by the bootstrap script';
  END IF;

  EXECUTE format(
    'GRANT SELECT, INSERT ON content.bank_logo_file TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT USAGE, SELECT ON SEQUENCE content.bank_logo_file_id_seq TO %I',
    application_role
  );
END;
$$;
--> statement-breakpoint
COMMENT ON TABLE "content"."bank_logo_file" IS 'Validated bank logo binaries uploaded by CRM editors.';
