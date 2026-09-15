CREATE OR REPLACE FUNCTION "catalog"."protect_deposit_offer_version"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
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
      SELECT FROM catalog.interest_rate_band
      WHERE offer_version_id = NEW.id
    ) THEN
      RAISE EXCEPTION 'publishing requires at least one rate band'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "catalog"."protect_investment_product_version"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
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
