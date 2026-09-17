CREATE TABLE IF NOT EXISTS "catalog"."deposit_offer_data_issue" (
  "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY NOT NULL,
  "public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "deposit_offer_id" bigint NOT NULL,
  "kind" text NOT NULL,
  "message" text NOT NULL,
  "page_url" text,
  "status" text DEFAULT 'new' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "deposit_offer_data_issue_public_id_uidx" UNIQUE("public_id"),
  CONSTRAINT "deposit_offer_data_issue_kind_chk" CHECK ("kind" in ('stale', 'incorrect', 'other')),
  CONSTRAINT "deposit_offer_data_issue_status_chk" CHECK ("status" in ('new', 'in_review', 'resolved')),
  CONSTRAINT "deposit_offer_data_issue_message_length_chk" CHECK (char_length(btrim("message")) between 10 and 2000)
);
--> statement-breakpoint
ALTER TABLE "catalog"."deposit_offer_data_issue" ADD CONSTRAINT "deposit_offer_data_issue_deposit_offer_id_deposit_offer_id_fk" FOREIGN KEY ("deposit_offer_id") REFERENCES "catalog"."deposit_offer"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deposit_offer_data_issue_offer_status_created_idx" ON "catalog"."deposit_offer_data_issue" USING btree ("deposit_offer_id", "status", "created_at" DESC);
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
    'GRANT SELECT, INSERT, UPDATE ON catalog.deposit_offer_data_issue TO %I',
    application_role
  );
END;
$$;
