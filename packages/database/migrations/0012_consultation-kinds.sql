ALTER TABLE "consultations"."consultation_request_topic" DROP CONSTRAINT "consultation_request_topic_code_chk";--> statement-breakpoint
ALTER TABLE "consultations"."consultation_request" ADD COLUMN "request_kind" text DEFAULT 'financial' NOT NULL;--> statement-breakpoint
CREATE INDEX "consultation_request_kind_status_created_idx" ON "consultations"."consultation_request" USING btree ("request_kind","status","created_at" DESC NULLS LAST,"public_id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "consultations"."consultation_request_topic" ADD CONSTRAINT "consultation_request_topic_code_chk" CHECK ("consultations"."consultation_request_topic"."topic_code" in ('claim_assistance', 'contract_review', 'deposit_selection', 'fees_and_charges', 'investment_products'));--> statement-breakpoint
ALTER TABLE "consultations"."consultation_request" ADD CONSTRAINT "consultation_request_kind_chk" CHECK ("consultations"."consultation_request"."request_kind" in ('financial', 'legal'));
