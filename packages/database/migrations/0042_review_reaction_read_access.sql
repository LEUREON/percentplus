-- Review lists calculate reaction totals using the application database role.
-- Grant only the read access required by these queries, not table ownership.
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

  EXECUTE format('GRANT SELECT ON catalog.bank_review_reaction TO %I', application_role);
END;
$$;
