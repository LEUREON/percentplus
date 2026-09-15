CREATE OR REPLACE FUNCTION "consultations"."protect_consultation_comment"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF OLD.author_user_id IS NOT NULL
    AND NEW.author_user_id IS NULL
    AND (to_jsonb(NEW) - 'author_user_id') = (to_jsonb(OLD) - 'author_user_id')
  THEN
    RETURN NEW;
  END IF;

  IF OLD.anonymized_at IS NOT NULL
    OR NEW.anonymized_at IS NULL
    OR NEW.body IS NOT NULL
    OR (to_jsonb(NEW) - ARRAY['body', 'anonymized_at'])
      <> (to_jsonb(OLD) - ARRAY['body', 'anonymized_at'])
  THEN
    RAISE EXCEPTION 'Consultation comments may only be anonymized once'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$;
