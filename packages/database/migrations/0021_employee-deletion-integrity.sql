ALTER TABLE "consultations"."consultation_comment" DROP CONSTRAINT IF EXISTS "consultation_comment_author_user_id_crm_user_id_fk";
--> statement-breakpoint
ALTER TABLE "consultations"."consultation_comment" ALTER COLUMN "author_user_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "consultations"."consultation_comment" ADD CONSTRAINT "consultation_comment_author_user_id_crm_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
COMMENT ON COLUMN "consultations"."consultation_comment"."author_user_id" IS 'Nullable so consultation history survives permanent deletion of a CRM employee.';
