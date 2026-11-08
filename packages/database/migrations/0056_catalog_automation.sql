CREATE TABLE content.catalog_automation_settings (
 key text PRIMARY KEY DEFAULT 'primary' CHECK (key = 'primary'),
 settings jsonb NOT NULL DEFAULT '{}',
 actor_public_id uuid,
 updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
INSERT INTO content.catalog_automation_settings(key) VALUES ('primary');
--> statement-breakpoint
CREATE TABLE content.catalog_automation_run (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 trigger text NOT NULL CHECK (trigger IN ('manual','schedule')),
 schedule_key text UNIQUE,
 actor_public_id uuid NOT NULL,
 settings jsonb NOT NULL,
 cancelled boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 finished_at timestamptz
);
--> statement-breakpoint
CREATE TABLE content.catalog_automation_task (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 run_id uuid NOT NULL REFERENCES content.catalog_automation_run(id),
 bank_public_id uuid NOT NULL,
 bank_name text NOT NULL,
 kind text NOT NULL CHECK (kind IN ('discover','refresh')),
 status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','retry','completed','attention')),
 attempts integer NOT NULL DEFAULT 0,
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 started_at timestamptz,
 finished_at timestamptz,
 lease_token uuid,
 lease_until timestamptz,
 last_error text,
 events jsonb NOT NULL DEFAULT '[]',
 UNIQUE(run_id, bank_public_id, kind)
);
--> statement-breakpoint
CREATE INDEX catalog_automation_task_due ON content.catalog_automation_task(status, next_attempt_at);
--> statement-breakpoint
CREATE TABLE content.catalog_automation_budget (
 day date PRIMARY KEY,
 model_calls integer NOT NULL DEFAULT 0,
 tasks integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
DO $$
DECLARE application_role name;
BEGIN
 SELECT rolname INTO application_role FROM pg_roles
 WHERE shobj_description(oid, 'pg_authid') = 'bank-scanner:application';
 IF application_role IS NULL THEN RAISE EXCEPTION 'Application role is not marked by bootstrap'; END IF;
 EXECUTE format('GRANT SELECT, INSERT, UPDATE ON content.catalog_automation_settings, content.catalog_automation_run, content.catalog_automation_task, content.catalog_automation_budget TO %I', application_role);
END $$;
