CREATE TABLE IF NOT EXISTS "content"."customer_avatar_file" (
  "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY NOT NULL,
  "public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "customer_id" bigint NOT NULL,
  "original_name" text NOT NULL,
  "mime_type" text NOT NULL,
  "byte_size" bigint NOT NULL,
  "width" bigint NOT NULL,
  "height" bigint NOT NULL,
  "content" bytea NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "customer_avatar_file_mime_type_chk" CHECK ("mime_type" in ('image/png', 'image/webp')),
  CONSTRAINT "customer_avatar_file_byte_size_chk" CHECK ("byte_size" between 1 and 524288),
  CONSTRAINT "customer_avatar_file_dimensions_chk" CHECK ("width" between 128 and 2048 and "height" between 128 and 2048)
);
--> statement-breakpoint
ALTER TABLE "content"."customer_avatar_file" ADD CONSTRAINT "customer_avatar_file_customer_id_customer_account_id_fk" FOREIGN KEY ("customer_id") REFERENCES "identity"."customer_account"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customer_avatar_file_public_id_uidx" ON "content"."customer_avatar_file" USING btree ("public_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customer_avatar_file_customer_id_uidx" ON "content"."customer_avatar_file" USING btree ("customer_id");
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
    'GRANT SELECT, INSERT, DELETE ON content.customer_avatar_file TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT USAGE, SELECT ON SEQUENCE content.customer_avatar_file_id_seq TO %I',
    application_role
  );
END;
$$;
--> statement-breakpoint
COMMENT ON TABLE "content"."customer_avatar_file" IS 'Current customer profile avatars stored as validated PNG or WebP images.';
