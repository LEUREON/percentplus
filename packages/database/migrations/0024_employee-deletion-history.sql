CREATE OR REPLACE FUNCTION "audit"."reject_audit_log_mutation"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, audit
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
    AND OLD.actor_user_id IS NOT NULL
    AND NEW.actor_user_id IS NULL
    AND (to_jsonb(NEW) - 'actor_user_id') = (to_jsonb(OLD) - 'actor_user_id')
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'audit_log is append-only'
    USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "consultations"."protect_consultation_comment"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Consultation comments cannot be deleted'
      USING ERRCODE = '55000';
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
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "catalog"."protect_deposit_offer_version"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.publication_status IN ('published', 'archived') THEN
      RAISE EXCEPTION 'published or archived offer versions are immutable'
        USING ERRCODE = '55000';
    END IF;

    RETURN OLD;
  END IF;

  IF to_jsonb(NEW)
      - ARRAY['created_by', 'updated_by', 'submitted_by', 'reviewed_by', 'published_by']
    = to_jsonb(OLD)
      - ARRAY['created_by', 'updated_by', 'submitted_by', 'reviewed_by', 'published_by']
    AND (NEW.created_by IS NOT DISTINCT FROM OLD.created_by OR NEW.created_by IS NULL)
    AND (NEW.updated_by IS NOT DISTINCT FROM OLD.updated_by OR NEW.updated_by IS NULL)
    AND (NEW.submitted_by IS NOT DISTINCT FROM OLD.submitted_by OR NEW.submitted_by IS NULL)
    AND (NEW.reviewed_by IS NOT DISTINCT FROM OLD.reviewed_by OR NEW.reviewed_by IS NULL)
    AND (NEW.published_by IS NOT DISTINCT FROM OLD.published_by OR NEW.published_by IS NULL)
  THEN
    RETURN NEW;
  END IF;

  IF OLD.publication_status IN ('published', 'archived') THEN
    IF NEW.publication_status NOT IN ('published', 'archived')
      OR (
        to_jsonb(NEW)
          - ARRAY[
              'publication_status',
              'valid_to',
              'updated_at',
              'updated_by',
              'revision'
            ]
        <>
        to_jsonb(OLD)
          - ARRAY[
              'publication_status',
              'valid_to',
              'updated_at',
              'updated_by',
              'revision'
            ]
      )
    THEN
      RAISE EXCEPTION 'published or archived offer versions are immutable'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  IF NEW.publication_status = 'published'
    AND OLD.publication_status <> 'published'
  THEN
    IF NEW.source_url IS NULL
      OR NEW.source_checked_at IS NULL
      OR NEW.valid_from IS NULL
      OR NEW.published_at IS NULL
      OR NEW.published_by IS NULL
    THEN
      RAISE EXCEPTION
        'publishing requires source, check time, validity, publication time and publisher'
        USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM catalog.interest_rate_band
      WHERE offer_version_id = NEW.id
    )
    THEN
      RAISE EXCEPTION 'publishing requires at least one interest rate band'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "catalog"."protect_investment_product_version"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.publication_status IN ('published', 'archived') THEN
      RAISE EXCEPTION 'published or archived investment product versions are immutable'
        USING ERRCODE = '55000';
    END IF;

    RETURN OLD;
  END IF;

  IF to_jsonb(NEW)
      - ARRAY['created_by', 'updated_by', 'submitted_by', 'reviewed_by', 'published_by']
    = to_jsonb(OLD)
      - ARRAY['created_by', 'updated_by', 'submitted_by', 'reviewed_by', 'published_by']
    AND (NEW.created_by IS NOT DISTINCT FROM OLD.created_by OR NEW.created_by IS NULL)
    AND (NEW.updated_by IS NOT DISTINCT FROM OLD.updated_by OR NEW.updated_by IS NULL)
    AND (NEW.submitted_by IS NOT DISTINCT FROM OLD.submitted_by OR NEW.submitted_by IS NULL)
    AND (NEW.reviewed_by IS NOT DISTINCT FROM OLD.reviewed_by OR NEW.reviewed_by IS NULL)
    AND (NEW.published_by IS NOT DISTINCT FROM OLD.published_by OR NEW.published_by IS NULL)
  THEN
    RETURN NEW;
  END IF;

  IF OLD.publication_status IN ('published', 'archived') THEN
    IF NEW.publication_status NOT IN ('published', 'archived')
      OR (
        to_jsonb(NEW)
          - ARRAY[
              'publication_status',
              'valid_to',
              'updated_at',
              'updated_by',
              'revision'
            ]
        <>
        to_jsonb(OLD)
          - ARRAY[
              'publication_status',
              'valid_to',
              'updated_at',
              'updated_by',
              'revision'
            ]
      )
    THEN
      RAISE EXCEPTION 'published or archived investment product versions are immutable'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  IF NEW.publication_status = 'published'
    AND OLD.publication_status <> 'published'
  THEN
    IF NEW.source_url IS NULL
      OR NEW.source_checked_at IS NULL
      OR NEW.valid_from IS NULL
      OR NEW.published_at IS NULL
      OR NEW.published_by IS NULL
    THEN
      RAISE EXCEPTION
        'publishing requires source, check time, validity, publication time and publisher'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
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
    'GRANT DELETE ON identity.role TO %I',
    application_role
  );
END;
$$;
