CREATE TABLE "catalog"."product_editor_draft" (
	"public_id" uuid PRIMARY KEY NOT NULL,
	"product_public_id" uuid,
	"values" jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"revision" bigint DEFAULT 1 NOT NULL,
	"last_mutation_id" uuid NOT NULL,
	"created_by" bigint,
	"updated_by" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_editor_draft_status_chk" CHECK ("catalog"."product_editor_draft"."status" in ('draft', 'archived', 'deleted')),
	CONSTRAINT "product_editor_draft_revision_chk" CHECK ("catalog"."product_editor_draft"."revision" > 0)
);
--> statement-breakpoint
ALTER TABLE "catalog"."product_editor_draft" ADD CONSTRAINT "product_editor_draft_product_public_id_deposit_product_public_id_fk" FOREIGN KEY ("product_public_id") REFERENCES "catalog"."deposit_product"("public_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_editor_draft" ADD CONSTRAINT "product_editor_draft_created_by_crm_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_editor_draft" ADD CONSTRAINT "product_editor_draft_updated_by_crm_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "product_editor_draft_product_uidx" ON "catalog"."product_editor_draft" USING btree ("product_public_id");--> statement-breakpoint
CREATE INDEX "product_editor_draft_status_cursor_idx" ON "catalog"."product_editor_draft" USING btree ("status","public_id");--> statement-breakpoint
CREATE INDEX "product_editor_draft_created_by_idx" ON "catalog"."product_editor_draft" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "product_editor_draft_updated_by_idx" ON "catalog"."product_editor_draft" USING btree ("updated_by");--> statement-breakpoint
DO $$
DECLARE application_role name;
BEGIN
  SELECT rolname INTO application_role FROM pg_roles
  WHERE shobj_description(oid, 'pg_authid') = 'bank-scanner:application';
  IF application_role IS NULL THEN RAISE EXCEPTION 'Application role is not marked by bootstrap'; END IF;
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON catalog.product_editor_draft TO %I', application_role);
END;
$$;
