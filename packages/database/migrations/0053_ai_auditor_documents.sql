CREATE TABLE "content"."ai_auditor_document" (
	"public_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"original_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"content" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$
DECLARE application_role name;
BEGIN
 SELECT rolname INTO application_role FROM pg_roles
 WHERE shobj_description(oid, 'pg_authid') = 'bank-scanner:application';
 IF application_role IS NULL THEN RAISE EXCEPTION 'Application role is not marked by bootstrap'; END IF;
 EXECUTE format('GRANT SELECT, INSERT ON content.ai_auditor_document TO %I', application_role);
END $$;
