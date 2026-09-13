import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { CustomerAuthModule } from "../customer-auth/customer-auth.module.js";
import { BankReviewsController } from "./bank-reviews.controller.js";
import { BankReviewsService } from "./bank-reviews.service.js";

@Module({
  controllers: [BankReviewsController],
  imports: [AuditModule, CustomerAuthModule],
  providers: [BankReviewsService]
})
export class BankReviewsModule {}
