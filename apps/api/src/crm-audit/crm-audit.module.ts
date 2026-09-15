import { Module } from "@nestjs/common";

import { CrmAuditController } from "./crm-audit.controller.js";
import { CrmAuditService } from "./crm-audit.service.js";

@Module({
  controllers: [CrmAuditController],
  providers: [CrmAuditService]
})
export class CrmAuditModule {}
