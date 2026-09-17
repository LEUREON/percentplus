CREATE TABLE IF NOT EXISTS "identity"."customer_deposit_favorite" (
	"customer_id" bigint NOT NULL,
	"deposit_offer_id" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_deposit_favorite_pk" PRIMARY KEY("customer_id","deposit_offer_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "identity"."customer_investment_favorite" (
	"customer_id" bigint NOT NULL,
	"investment_product_id" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_investment_favorite_pk" PRIMARY KEY("customer_id","investment_product_id")
);
--> statement-breakpoint
ALTER TABLE "identity"."customer_deposit_favorite" ADD CONSTRAINT "customer_deposit_favorite_customer_id_customer_account_id_fk" FOREIGN KEY ("customer_id") REFERENCES "identity"."customer_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."customer_deposit_favorite" ADD CONSTRAINT "customer_deposit_favorite_deposit_offer_id_deposit_offer_id_fk" FOREIGN KEY ("deposit_offer_id") REFERENCES "catalog"."deposit_offer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."customer_investment_favorite" ADD CONSTRAINT "customer_investment_favorite_customer_id_customer_account_id_fk" FOREIGN KEY ("customer_id") REFERENCES "identity"."customer_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."customer_investment_favorite" ADD CONSTRAINT "customer_investment_favorite_investment_product_id_investment_product_id_fk" FOREIGN KEY ("investment_product_id") REFERENCES "catalog"."investment_product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_deposit_favorite_offer_idx" ON "identity"."customer_deposit_favorite" USING btree ("deposit_offer_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_investment_favorite_product_idx" ON "identity"."customer_investment_favorite" USING btree ("investment_product_id");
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
    'GRANT SELECT, INSERT, DELETE ON identity.customer_deposit_favorite, identity.customer_investment_favorite TO %I',
    application_role
  );
END;
$$;
