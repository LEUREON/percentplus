-- Idempotent so this repair can also be applied to locally managed databases.
CREATE TABLE IF NOT EXISTS catalog.bank_review_read (
  review_id bigint NOT NULL REFERENCES catalog.bank_review(id) ON DELETE CASCADE,
  crm_user_id bigint NOT NULL REFERENCES identity.crm_user(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (crm_user_id, review_id)
);
--> statement-breakpoint
DO $$
DECLARE application_role name;
BEGIN
  SELECT rolname INTO application_role FROM pg_roles
  WHERE shobj_description(oid, 'pg_authid') = 'bank-scanner:application';
  IF application_role IS NULL THEN
    RAISE EXCEPTION 'Application role is not marked by the bootstrap script';
  END IF;
  EXECUTE format('GRANT SELECT, INSERT ON catalog.bank_review_read TO %I', application_role);
  EXECUTE format('GRANT SELECT ON catalog.bank_review_reaction, catalog.bank_review_comment, catalog.bank_review_comment_reaction TO %I', application_role);
END;
$$;
