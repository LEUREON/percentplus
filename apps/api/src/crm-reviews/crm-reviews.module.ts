import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { DatabaseModule } from "../database/database.module.js";
import { CrmReviewsController } from "./crm-reviews.controller.js";
import { CrmReviewsService } from "./crm-reviews.service.js";

@Module({
  controllers: [CrmReviewsController],
  exports: [CrmReviewsService],
  imports: [AuditModule, DatabaseModule],
  providers: [CrmReviewsService]
})
export class CrmReviewsModule {}
