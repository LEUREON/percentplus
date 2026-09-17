CREATE TABLE IF NOT EXISTS "catalog"."investment_product_version" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "catalog"."investment_product_version_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"investment_product_id" bigint NOT NULL,
	"version_number" integer NOT NULL,
	"publication_status" text DEFAULT 'draft' NOT NULL,
	"name" text NOT NULL,
	"summary" text,
	"description" text,
	"product_type" text NOT NULL,
	"risk_level" text NOT NULL,
	"liquidity" text NOT NULL,
	"capital_protection" text DEFAULT 'none' NOT NULL,
	"currency_code" char(3) DEFAULT 'RUB' NOT NULL,
	"min_amount" numeric(18, 2) NOT NULL,
	"horizon_from_months" integer NOT NULL,
	"horizon_to_months" integer NOT NULL,
	"expected_yield_from" numeric(7, 4),
	"expected_yield_to" numeric(7, 4),
	"management_fee" numeric(7, 4),
	"qualified_investor_required" boolean DEFAULT false NOT NULL,
	"special_conditions" text,
	"source_url" text NOT NULL,
	"source_checked_at" timestamp with time zone,
	"valid_from" timestamp with time zone,
	"valid_to" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"submitted_by" bigint,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" bigint,
	"review_comment" text,
	"published_at" timestamp with time zone,
	"published_by" bigint,
	"revision" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" bigint,
	"updated_by" bigint,
	CONSTRAINT "investment_product_version_number_positive_chk" CHECK ("catalog"."investment_product_version"."version_number" > 0),
	CONSTRAINT "investment_product_version_publication_status_chk" CHECK ("catalog"."investment_product_version"."publication_status" in ('draft', 'in_review', 'approved', 'published', 'rejected', 'archived')),
	CONSTRAINT "investment_product_version_name_not_blank_chk" CHECK (btrim("catalog"."investment_product_version"."name") <> ''),
	CONSTRAINT "investment_product_version_type_chk" CHECK ("catalog"."investment_product_version"."product_type" in ('bond', 'mutual_fund', 'brokerage_strategy', 'structured_product', 'other')),
	CONSTRAINT "investment_product_version_risk_level_chk" CHECK ("catalog"."investment_product_version"."risk_level" in ('low', 'medium', 'high')),
	CONSTRAINT "investment_product_version_liquidity_chk" CHECK ("catalog"."investment_product_version"."liquidity" in ('high', 'medium', 'low', 'locked')),
	CONSTRAINT "investment_product_version_capital_protection_chk" CHECK ("catalog"."investment_product_version"."capital_protection" in ('none', 'partial', 'full')),
	CONSTRAINT "investment_product_version_currency_code_chk" CHECK ("catalog"."investment_product_version"."currency_code" ~ '^[A-Z]{3}$'),
	CONSTRAINT "investment_product_version_min_amount_chk" CHECK ("catalog"."investment_product_version"."min_amount" >= 0),
	CONSTRAINT "investment_product_version_horizon_chk" CHECK ("catalog"."investment_product_version"."horizon_from_months" > 0 and "catalog"."investment_product_version"."horizon_to_months" >= "catalog"."investment_product_version"."horizon_from_months"),
	CONSTRAINT "investment_product_version_expected_yield_chk" CHECK (("catalog"."investment_product_version"."expected_yield_from" is null or ("catalog"."investment_product_version"."expected_yield_from" >= 0 and "catalog"."investment_product_version"."expected_yield_from" <= 1000))
        and ("catalog"."investment_product_version"."expected_yield_to" is null or ("catalog"."investment_product_version"."expected_yield_to" >= 0 and "catalog"."investment_product_version"."expected_yield_to" <= 1000))
        and ("catalog"."investment_product_version"."expected_yield_from" is null or "catalog"."investment_product_version"."expected_yield_to" is null or "catalog"."investment_product_version"."expected_yield_to" >= "catalog"."investment_product_version"."expected_yield_from")),
	CONSTRAINT "investment_product_version_management_fee_chk" CHECK ("catalog"."investment_product_version"."management_fee" is null or ("catalog"."investment_product_version"."management_fee" >= 0 and "catalog"."investment_product_version"."management_fee" <= 100)),
	CONSTRAINT "investment_product_version_validity_chk" CHECK ("catalog"."investment_product_version"."valid_to" is null or ("catalog"."investment_product_version"."valid_from" is not null and "catalog"."investment_product_version"."valid_to" > "catalog"."investment_product_version"."valid_from")),
	CONSTRAINT "investment_product_version_revision_positive_chk" CHECK ("catalog"."investment_product_version"."revision" > 0)
);
--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP CONSTRAINT IF EXISTS "investment_product_name_not_blank_chk";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP CONSTRAINT IF EXISTS "investment_product_type_chk";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP CONSTRAINT IF EXISTS "investment_product_risk_level_chk";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP CONSTRAINT IF EXISTS "investment_product_liquidity_chk";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP CONSTRAINT IF EXISTS "investment_product_capital_protection_chk";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP CONSTRAINT IF EXISTS "investment_product_currency_code_chk";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP CONSTRAINT IF EXISTS "investment_product_min_amount_chk";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP CONSTRAINT IF EXISTS "investment_product_horizon_chk";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP CONSTRAINT IF EXISTS "investment_product_expected_yield_chk";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP CONSTRAINT IF EXISTS "investment_product_management_fee_chk";--> statement-breakpoint
DROP INDEX IF EXISTS "catalog"."investment_product_public_filter_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "catalog"."investment_product_public_active_cursor_idx";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" ADD COLUMN IF NOT EXISTS "current_published_version_id" bigint;--> statement-breakpoint
ALTER TABLE "catalog"."investment_product_version" ADD CONSTRAINT "investment_product_version_investment_product_id_investment_product_id_fk" FOREIGN KEY ("investment_product_id") REFERENCES "catalog"."investment_product"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."investment_product_version" ADD CONSTRAINT "investment_product_version_submitted_by_crm_user_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."investment_product_version" ADD CONSTRAINT "investment_product_version_reviewed_by_crm_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."investment_product_version" ADD CONSTRAINT "investment_product_version_published_by_crm_user_id_fk" FOREIGN KEY ("published_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."investment_product_version" ADD CONSTRAINT "investment_product_version_created_by_crm_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."investment_product_version" ADD CONSTRAINT "investment_product_version_updated_by_crm_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "investment_product_version_product_number_uidx" ON "catalog"."investment_product_version" USING btree ("investment_product_id","version_number");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "investment_product_version_id_product_uidx" ON "catalog"."investment_product_version" USING btree ("id","investment_product_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_version_status_updated_at_idx" ON "catalog"."investment_product_version" USING btree ("publication_status","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "investment_product_version_current_published_uidx" ON "catalog"."investment_product_version" USING btree ("investment_product_id","valid_from" DESC NULLS LAST) WHERE "catalog"."investment_product_version"."publication_status" = 'published' and "catalog"."investment_product_version"."valid_to" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_version_public_filter_idx" ON "catalog"."investment_product_version" USING btree ("risk_level","liquidity","horizon_from_months","min_amount") WHERE "catalog"."investment_product_version"."publication_status" = 'published' and "catalog"."investment_product_version"."valid_to" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_version_product_id_idx" ON "catalog"."investment_product_version" USING btree ("investment_product_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_version_submitted_by_idx" ON "catalog"."investment_product_version" USING btree ("submitted_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_version_reviewed_by_idx" ON "catalog"."investment_product_version" USING btree ("reviewed_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_version_published_by_idx" ON "catalog"."investment_product_version" USING btree ("published_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_version_created_by_idx" ON "catalog"."investment_product_version" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_version_updated_by_idx" ON "catalog"."investment_product_version" USING btree ("updated_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_current_published_version_id_idx" ON "catalog"."investment_product" USING btree ("current_published_version_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_public_active_cursor_idx" ON "catalog"."investment_product" USING btree ("public_id") WHERE "catalog"."investment_product"."status" = 'active' and "catalog"."investment_product"."archived_at" is null and "catalog"."investment_product"."current_published_version_id" is not null;--> statement-breakpoint
INSERT INTO "catalog"."investment_product_version" (
	"investment_product_id",
	"version_number",
	"publication_status",
	"name",
	"summary",
	"description",
	"product_type",
	"risk_level",
	"liquidity",
	"capital_protection",
	"currency_code",
	"min_amount",
	"horizon_from_months",
	"horizon_to_months",
	"expected_yield_from",
	"expected_yield_to",
	"management_fee",
	"qualified_investor_required",
	"special_conditions",
	"source_url",
	"source_checked_at",
	"valid_from",
	"published_at",
	"published_by",
	"created_at",
	"updated_at",
	"created_by",
	"updated_by"
)
SELECT
	"id",
	1,
	CASE WHEN "status" = 'active' THEN 'published' ELSE 'draft' END,
	"name",
	"summary",
	"description",
	"product_type",
	"risk_level",
	"liquidity",
	"capital_protection",
	"currency_code",
	"min_amount",
	"horizon_from_months",
	"horizon_to_months",
	"expected_yield_from",
	"expected_yield_to",
	"management_fee",
	"qualified_investor_required",
	"special_conditions",
	"source_url",
	COALESCE("source_checked_at", "updated_at"),
	CASE WHEN "status" = 'active' THEN "updated_at" ELSE NULL END,
	CASE WHEN "status" = 'active' THEN "updated_at" ELSE NULL END,
	CASE WHEN "status" = 'active' THEN "updated_by" ELSE NULL END,
	"created_at",
	"updated_at",
	"created_by",
	"updated_by"
FROM "catalog"."investment_product";--> statement-breakpoint
UPDATE "catalog"."investment_product" AS product
SET "current_published_version_id" = version."id"
FROM "catalog"."investment_product_version" AS version
WHERE version."investment_product_id" = product."id"
	AND version."publication_status" = 'published';--> statement-breakpoint
ALTER TABLE "catalog"."investment_product"
ADD CONSTRAINT "investment_product_current_version_same_product_fk"
FOREIGN KEY ("current_published_version_id", "id")
REFERENCES "catalog"."investment_product_version" ("id", "investment_product_id")
ON DELETE RESTRICT
DEFERRABLE INITIALLY IMMEDIATE;--> statement-breakpoint
CREATE FUNCTION "catalog"."validate_current_investment_product_version"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, catalog
AS $$
DECLARE
  selected_status text;
  selected_valid_to timestamptz;
BEGIN
  IF NEW.current_published_version_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT publication_status, valid_to
    INTO selected_status, selected_valid_to
  FROM catalog.investment_product_version
  WHERE id = NEW.current_published_version_id
    AND investment_product_id = NEW.id;

  IF NOT FOUND
    OR selected_status <> 'published'
    OR selected_valid_to IS NOT NULL
  THEN
    RAISE EXCEPTION
      'current_published_version_id must reference a current published version of the same investment product'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "investment_product_validate_current_version_trg"
BEFORE INSERT OR UPDATE OF "current_published_version_id"
ON "catalog"."investment_product"
FOR EACH ROW
EXECUTE FUNCTION "catalog"."validate_current_investment_product_version"();--> statement-breakpoint
CREATE FUNCTION "catalog"."protect_investment_product_version"()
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
$$;--> statement-breakpoint
CREATE TRIGGER "investment_product_version_protect_trg"
BEFORE UPDATE OR DELETE
ON "catalog"."investment_product_version"
FOR EACH ROW
EXECUTE FUNCTION "catalog"."protect_investment_product_version"();--> statement-breakpoint
REVOKE ALL ON FUNCTION "catalog"."validate_current_investment_product_version"() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION "catalog"."protect_investment_product_version"() FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE
  application_role name;
BEGIN
  SELECT rolname
    INTO application_role
  FROM pg_roles
  WHERE shobj_description(oid, 'pg_authid') = 'bank-scanner:application';

  IF application_role IS NULL THEN
    RAISE EXCEPTION 'Bank Scanner application role is not marked by the bootstrap script';
  END IF;

  EXECUTE format(
    'GRANT SELECT, INSERT, UPDATE ON catalog.investment_product_version TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT USAGE, SELECT ON SEQUENCE catalog.investment_product_version_id_seq TO %I',
    application_role
  );
END;
$$;--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "name";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "summary";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "description";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "product_type";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "risk_level";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "liquidity";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "capital_protection";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "currency_code";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "min_amount";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "horizon_from_months";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "horizon_to_months";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "expected_yield_from";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "expected_yield_to";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "management_fee";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "qualified_investor_required";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "special_conditions";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "source_url";--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" DROP COLUMN IF EXISTS "source_checked_at";
