ALTER TABLE "catalog"."product_editor_draft" ADD COLUMN "published_revision" bigint;--> statement-breakpoint
ALTER TABLE "catalog"."product_editor_draft" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "catalog"."product_editor_draft" ADD COLUMN "offer_public_id" uuid;--> statement-breakpoint
ALTER TABLE "catalog"."product_editor_draft" ADD CONSTRAINT "product_editor_draft_offer_public_id_deposit_offer_public_id_fk" FOREIGN KEY ("offer_public_id") REFERENCES "catalog"."deposit_offer"("public_id") ON DELETE set null ON UPDATE no action;