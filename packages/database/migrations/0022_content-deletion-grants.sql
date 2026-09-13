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
    'GRANT DELETE ON identity.crm_user TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT DELETE ON catalog.deposit_product, catalog.deposit_offer, catalog.deposit_offer_version, catalog.deposit_offer_data_issue TO %I',
    application_role
  );
END;
$$;
