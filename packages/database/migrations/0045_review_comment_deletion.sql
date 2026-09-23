DO $$
DECLARE application_role name;
BEGIN
  SELECT rolname INTO application_role FROM pg_roles WHERE shobj_description(oid, 'pg_authid') = 'bank-scanner:application';
  IF application_role IS NULL THEN RAISE EXCEPTION 'Application role is not marked'; END IF;
  EXECUTE format('GRANT UPDATE (archived_at) ON catalog.bank_review_comment TO %I', application_role);
END;
$$;
