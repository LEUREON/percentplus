CREATE TABLE catalog.deposit_offer_version_verification (
  offer_version_id bigint PRIMARY KEY REFERENCES catalog.deposit_offer_version(id) ON DELETE CASCADE,
  verified_at timestamptz NOT NULL
);
--> statement-breakpoint
DO $$
DECLARE application_role name;
BEGIN
  SELECT rolname INTO application_role FROM pg_roles
  WHERE shobj_description(oid, 'pg_authid') = 'bank-scanner:application';
  IF application_role IS NULL THEN RAISE EXCEPTION 'Application role is not marked by bootstrap'; END IF;
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON catalog.deposit_offer_version_verification TO %I', application_role);
END $$;
