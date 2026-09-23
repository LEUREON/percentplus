CREATE TABLE "catalog"."bank_review_comment_reaction" (
	"comment_id" bigint NOT NULL,
	"customer_id" bigint NOT NULL,
	"type" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_review_comment_reaction_type_chk" CHECK ("catalog"."bank_review_comment_reaction"."type" in ('like', 'dislike'))
);
--> statement-breakpoint
CREATE TABLE "catalog"."bank_review_comment" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "catalog"."bank_review_comment_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"review_id" bigint NOT NULL,
	"customer_id" bigint NOT NULL,
	"body" text NOT NULL,
	"status" text DEFAULT 'published' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "bank_review_comment_body_length_chk" CHECK (char_length(btrim("catalog"."bank_review_comment"."body")) between 2 and 2000),
	CONSTRAINT "bank_review_comment_status_chk" CHECK ("catalog"."bank_review_comment"."status" in ('pending', 'published', 'rejected'))
);
--> statement-breakpoint
CREATE TABLE "catalog"."bank_review_reaction" (
	"review_id" bigint NOT NULL,
	"customer_id" bigint NOT NULL,
	"type" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_review_reaction_type_chk" CHECK ("catalog"."bank_review_reaction"."type" in ('like', 'dislike'))
);
--> statement-breakpoint
ALTER TABLE "catalog"."bank_review_comment_reaction" ADD CONSTRAINT "bank_review_comment_reaction_comment_id_bank_review_comment_id_fk" FOREIGN KEY ("comment_id") REFERENCES "catalog"."bank_review_comment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review_comment_reaction" ADD CONSTRAINT "bank_review_comment_reaction_customer_id_customer_account_id_fk" FOREIGN KEY ("customer_id") REFERENCES "identity"."customer_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review_comment" ADD CONSTRAINT "bank_review_comment_review_id_bank_review_id_fk" FOREIGN KEY ("review_id") REFERENCES "catalog"."bank_review"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review_comment" ADD CONSTRAINT "bank_review_comment_customer_id_customer_account_id_fk" FOREIGN KEY ("customer_id") REFERENCES "identity"."customer_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review_reaction" ADD CONSTRAINT "bank_review_reaction_review_id_bank_review_id_fk" FOREIGN KEY ("review_id") REFERENCES "catalog"."bank_review"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."bank_review_reaction" ADD CONSTRAINT "bank_review_reaction_customer_id_customer_account_id_fk" FOREIGN KEY ("customer_id") REFERENCES "identity"."customer_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_review_comment_reaction_uidx" ON "catalog"."bank_review_comment_reaction" USING btree ("comment_id","customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_review_comment_public_id_uidx" ON "catalog"."bank_review_comment" USING btree ("public_id");--> statement-breakpoint
CREATE INDEX "bank_review_comment_review_idx" ON "catalog"."bank_review_comment" USING btree ("review_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_review_reaction_uidx" ON "catalog"."bank_review_reaction" USING btree ("review_id","customer_id");
