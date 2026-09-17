CREATE TABLE IF NOT EXISTS "content"."common_file" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "content"."common_file_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"original_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"byte_size" bigint NOT NULL,
	"content" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" bigint
);
--> statement-breakpoint
ALTER TABLE "content"."common_file" DROP CONSTRAINT IF EXISTS "common_file_created_by_crm_user_id_fk";
--> statement-breakpoint
ALTER TABLE "content"."common_file" ADD CONSTRAINT "common_file_created_by_crm_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "common_file_public_id_uidx" ON "content"."common_file" USING btree ("public_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "common_file_created_by_idx" ON "content"."common_file" USING btree ("created_by");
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
    'GRANT SELECT, INSERT, UPDATE, DELETE ON content.common_file TO %I',
    application_role
  );
END;
$$;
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
    'GRANT UPDATE, DELETE ON content.bank_logo_file TO %I',
    application_role
  );
END;
$$;
