import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { CrmAuditController } from "./crm-audit.controller.js";
import { CrmAuditService } from "./crm-audit.service.js";

@Module({
  imports: [AuthModule],
  controllers: [CrmAuditController],
  providers: [CrmAuditService]
})
export class CrmAuditModule {}
