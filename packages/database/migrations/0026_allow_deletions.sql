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
    'GRANT DELETE ON consultations.consultation_request, consultations.consultation_request_topic, consultations.consent_record, consultations.consultation_comment TO %I',
    application_role
  );
END;
$$;
