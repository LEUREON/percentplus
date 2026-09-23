ALTER TABLE catalog.bank_review DROP CONSTRAINT IF EXISTS bank_review_title_length_chk;
-- Keep legacy titles without truncation; new title limits are enforced by the API.
ALTER TABLE catalog.bank_review ADD CONSTRAINT bank_review_title_length_chk CHECK (char_length(btrim(title)) BETWEEN 1 AND 120);
ALTER TABLE catalog.bank_review DROP CONSTRAINT IF EXISTS bank_review_body_length_chk;
ALTER TABLE catalog.bank_review ADD CONSTRAINT bank_review_body_length_chk CHECK (char_length(btrim(body)) BETWEEN 1 AND 10000);
ALTER TABLE catalog.bank_review_comment DROP CONSTRAINT IF EXISTS bank_review_comment_body_length_chk;
ALTER TABLE catalog.bank_review_comment ADD CONSTRAINT bank_review_comment_body_length_chk CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000);
--> statement-breakpoint
DO $$
DECLARE application_role name;
BEGIN
  SELECT rolname INTO application_role FROM pg_roles WHERE shobj_description(oid, 'pg_authid') = 'bank-scanner:application';
  IF application_role IS NULL THEN RAISE EXCEPTION 'Application role is not marked'; END IF;
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON catalog.bank_review_reaction, catalog.bank_review_comment_reaction TO %I', application_role);
  EXECUTE format('GRANT SELECT, INSERT ON catalog.bank_review_comment TO %I', application_role);
  EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE catalog.bank_review_comment_id_seq TO %I', application_role);
END;
$$;
