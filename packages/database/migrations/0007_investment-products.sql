CREATE TABLE IF NOT EXISTS "catalog"."investment_product" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "catalog"."investment_product_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"bank_id" bigint NOT NULL,
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"external_code" text,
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
	"status" text DEFAULT 'draft' NOT NULL,
	"revision" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by" bigint,
	"updated_by" bigint,
	CONSTRAINT "investment_product_slug_format_chk" CHECK ("catalog"."investment_product"."slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
	CONSTRAINT "investment_product_name_not_blank_chk" CHECK (btrim("catalog"."investment_product"."name") <> ''),
	CONSTRAINT "investment_product_type_chk" CHECK ("catalog"."investment_product"."product_type" in ('bond', 'mutual_fund', 'brokerage_strategy', 'structured_product', 'other')),
	CONSTRAINT "investment_product_risk_level_chk" CHECK ("catalog"."investment_product"."risk_level" in ('low', 'medium', 'high')),
	CONSTRAINT "investment_product_liquidity_chk" CHECK ("catalog"."investment_product"."liquidity" in ('high', 'medium', 'low', 'locked')),
	CONSTRAINT "investment_product_capital_protection_chk" CHECK ("catalog"."investment_product"."capital_protection" in ('none', 'partial', 'full')),
	CONSTRAINT "investment_product_currency_code_chk" CHECK ("catalog"."investment_product"."currency_code" ~ '^[A-Z]{3}$'),
	CONSTRAINT "investment_product_min_amount_chk" CHECK ("catalog"."investment_product"."min_amount" >= 0),
	CONSTRAINT "investment_product_horizon_chk" CHECK ("catalog"."investment_product"."horizon_from_months" > 0 and "catalog"."investment_product"."horizon_to_months" >= "catalog"."investment_product"."horizon_from_months"),
	CONSTRAINT "investment_product_expected_yield_chk" CHECK (("catalog"."investment_product"."expected_yield_from" is null or ("catalog"."investment_product"."expected_yield_from" >= 0 and "catalog"."investment_product"."expected_yield_from" <= 1000))
        and ("catalog"."investment_product"."expected_yield_to" is null or ("catalog"."investment_product"."expected_yield_to" >= 0 and "catalog"."investment_product"."expected_yield_to" <= 1000))
        and ("catalog"."investment_product"."expected_yield_from" is null or "catalog"."investment_product"."expected_yield_to" is null or "catalog"."investment_product"."expected_yield_to" >= "catalog"."investment_product"."expected_yield_from")),
	CONSTRAINT "investment_product_management_fee_chk" CHECK ("catalog"."investment_product"."management_fee" is null or ("catalog"."investment_product"."management_fee" >= 0 and "catalog"."investment_product"."management_fee" <= 100)),
	CONSTRAINT "investment_product_status_chk" CHECK ("catalog"."investment_product"."status" in ('draft', 'active', 'archived')),
	CONSTRAINT "investment_product_revision_positive_chk" CHECK ("catalog"."investment_product"."revision" > 0)
);
--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" ADD CONSTRAINT "investment_product_bank_id_bank_id_fk" FOREIGN KEY ("bank_id") REFERENCES "catalog"."bank"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" ADD CONSTRAINT "investment_product_created_by_crm_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."investment_product" ADD CONSTRAINT "investment_product_updated_by_crm_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "investment_product_public_id_uidx" ON "catalog"."investment_product" USING btree ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "investment_product_active_bank_slug_uidx" ON "catalog"."investment_product" USING btree ("bank_id","slug") WHERE "catalog"."investment_product"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "investment_product_bank_external_code_uidx" ON "catalog"."investment_product" USING btree ("bank_id","external_code") WHERE "catalog"."investment_product"."external_code" is not null and "catalog"."investment_product"."archived_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_public_active_cursor_idx" ON "catalog"."investment_product" USING btree ("public_id") WHERE "catalog"."investment_product"."status" = 'active' and "catalog"."investment_product"."archived_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_public_filter_idx" ON "catalog"."investment_product" USING btree ("risk_level","liquidity","horizon_from_months","min_amount");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_bank_id_idx" ON "catalog"."investment_product" USING btree ("bank_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_status_updated_at_idx" ON "catalog"."investment_product" USING btree ("status","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_created_by_idx" ON "catalog"."investment_product" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_product_updated_by_idx" ON "catalog"."investment_product" USING btree ("updated_by");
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
    RAISE EXCEPTION 'Bank Scanner application role is not marked by the bootstrap script';
  END IF;

  EXECUTE format(
    'GRANT SELECT, INSERT, UPDATE ON catalog.investment_product TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT USAGE, SELECT ON SEQUENCE catalog.investment_product_id_seq TO %I',
    application_role
  );
END;
$$;
