-- Private AI source documents may be physically removed after reference checks in the API.
DO $$
DECLARE application_role name;
BEGIN
 SELECT rolname INTO application_role FROM pg_roles
 WHERE shobj_description(oid, 'pg_authid') = 'bank-scanner:application';
 IF application_role IS NULL THEN RAISE EXCEPTION 'Application role is not marked by bootstrap'; END IF;
 EXECUTE format('GRANT DELETE ON content.ai_auditor_document TO %I', application_role);
END $$;
