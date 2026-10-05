CREATE TABLE "content"."ai_auditor_state" (
	"key" text PRIMARY KEY NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
INSERT INTO content.ai_auditor_state (key, data)
SELECT 'primary', features->'aiRateAuditor' FROM content.site_setting
WHERE key = 'primary' AND jsonb_typeof(features->'aiRateAuditor') = 'object'
ON CONFLICT (key) DO NOTHING;
--> statement-breakpoint
UPDATE content.site_setting SET features = features - 'aiRateAuditor'
WHERE features ? 'aiRateAuditor';
--> statement-breakpoint
DO $$
DECLARE application_role name;
BEGIN
 SELECT rolname INTO application_role FROM pg_roles
 WHERE shobj_description(oid, 'pg_authid') = 'bank-scanner:application';
 IF application_role IS NULL THEN
   RAISE EXCEPTION 'Application role is not marked by bootstrap';
 END IF;
 EXECUTE format('GRANT SELECT, INSERT, UPDATE ON content.ai_auditor_state TO %I', application_role);
END $$;
