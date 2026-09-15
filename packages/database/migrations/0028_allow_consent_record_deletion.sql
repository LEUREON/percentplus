CREATE OR REPLACE FUNCTION "consultations"."protect_consent_record"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF OLD.revoked_at IS NOT NULL
    OR NEW.revoked_at IS NULL
    OR (to_jsonb(NEW) - 'revoked_at') <> (to_jsonb(OLD) - 'revoked_at')
  THEN
    RAISE EXCEPTION 'Consent records may only be revoked once'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$;
