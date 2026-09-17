ALTER TABLE "consultations"."consultation_request_topic" DROP CONSTRAINT IF EXISTS "consultation_request_topic_code_chk";--> statement-breakpoint
ALTER TABLE "consultations"."consultation_request" DROP CONSTRAINT IF EXISTS "consultation_request_kind_chk";--> statement-breakpoint
ALTER TABLE "consultations"."consultation_request" ALTER COLUMN "request_kind" SET DEFAULT 'financial_selection';--> statement-breakpoint
UPDATE "consultations"."consultation_request"
SET "request_kind" = 'financial_selection'
WHERE "request_kind" = 'financial';--> statement-breakpoint
ALTER TABLE "consultations"."consultation_request_topic" ADD CONSTRAINT "consultation_request_topic_code_chk" CHECK ("consultations"."consultation_request_topic"."topic_code" in ('claim_assistance', 'contract_review', 'deposit_selection', 'fees_and_charges', 'financial_plan', 'investment_products', 'portfolio_review', 'savings_strategy'));--> statement-breakpoint
ALTER TABLE "consultations"."consultation_request" ADD CONSTRAINT "consultation_request_kind_chk" CHECK ("consultations"."consultation_request"."request_kind" in ('financial', 'financial_selection', 'legal'));
