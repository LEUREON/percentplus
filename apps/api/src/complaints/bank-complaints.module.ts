import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { BankComplaintsController } from "./bank-complaints.controller.js";
import { BankComplaintRateLimiterService } from "./bank-complaints.rate-limiter.js";
import { BankComplaintsService } from "./bank-complaints.service.js";

@Module({
  controllers: [BankComplaintsController],
  imports: [AuditModule],
  providers: [BankComplaintRateLimiterService, BankComplaintsService]
})
export class BankComplaintsModule {}
