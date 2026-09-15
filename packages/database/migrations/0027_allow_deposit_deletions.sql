CREATE OR REPLACE FUNCTION "catalog"."protect_deposit_offer_version"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF OLD.publication_status IN ('published', 'archived')
     AND (NEW.publication_status NOT IN ('published', 'archived')
          OR OLD.id <> NEW.id
          OR OLD.public_id <> NEW.public_id
          OR OLD.deposit_offer_id <> NEW.deposit_offer_id
          OR OLD.currency_code <> NEW.currency_code
          OR OLD.min_amount <> NEW.min_amount
          OR OLD.max_amount IS DISTINCT FROM NEW.max_amount
          OR OLD.min_term_days <> NEW.min_term_days
          OR OLD.max_term_days IS DISTINCT FROM NEW.max_term_days
          OR OLD.interest_payment_frequency <> NEW.interest_payment_frequency
          OR OLD.capitalization <> NEW.capitalization
          OR OLD.revocable <> NEW.revocable
          OR OLD.replenishable <> NEW.replenishable
          OR OLD.extra_conditions IS DISTINCT FROM NEW.extra_conditions
          OR OLD.created_at <> NEW.created_at
          OR OLD.created_by IS DISTINCT FROM NEW.created_by)
  THEN
    RAISE EXCEPTION 'published or archived offer versions are immutable'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "catalog"."protect_investment_product_version"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF OLD.publication_status IN ('published', 'archived')
     AND (NEW.publication_status NOT IN ('published', 'archived')
          OR OLD.id <> NEW.id
          OR OLD.public_id <> NEW.public_id
          OR OLD.investment_product_id <> NEW.investment_product_id
          OR OLD.name <> NEW.name
          OR OLD.description IS DISTINCT FROM NEW.description
          OR OLD.currency_code <> NEW.currency_code
          OR OLD.min_investment_amount <> NEW.min_investment_amount
          OR OLD.expected_return_rate IS DISTINCT FROM NEW.expected_return_rate
          OR OLD.risk_level <> NEW.risk_level
          OR OLD.management_fee_rate IS DISTINCT FROM NEW.management_fee_rate
          OR OLD.success_fee_rate IS DISTINCT FROM NEW.success_fee_rate
          OR OLD.term_days IS DISTINCT FROM NEW.term_days
          OR OLD.liquidity_days IS DISTINCT FROM NEW.liquidity_days
          OR OLD.created_at <> NEW.created_at
          OR OLD.created_by IS DISTINCT FROM NEW.created_by)
  THEN
    RAISE EXCEPTION 'published or archived investment product versions are immutable'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "catalog"."protect_interest_rate_band"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  parent_status text;
  target_offer_version_id bigint;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  target_offer_version_id := NEW.offer_version_id;

  SELECT publication_status
    INTO parent_status
  FROM catalog.deposit_offer_version
  WHERE id = target_offer_version_id;

  IF parent_status IN ('published', 'archived') THEN
    RAISE EXCEPTION 'rate bands of published or archived versions are immutable'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$;
