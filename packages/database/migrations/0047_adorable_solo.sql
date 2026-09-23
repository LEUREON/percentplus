CREATE INDEX "bank_review_comment_reaction_customer_idx" ON "catalog"."bank_review_comment_reaction" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "bank_review_comment_customer_idx" ON "catalog"."bank_review_comment" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "bank_review_comment_parent_idx" ON "catalog"."bank_review_comment" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "bank_review_reaction_customer_idx" ON "catalog"."bank_review_reaction" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "bank_review_read_review_idx" ON "catalog"."bank_review_read" USING btree ("review_id");