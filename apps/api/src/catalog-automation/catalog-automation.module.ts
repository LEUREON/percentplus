import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { AiRateAuditorModule } from "../ai-rate-auditor/ai-rate-auditor.module.js";
import { CatalogAutomationController } from "./catalog-automation.controller.js";
import { CatalogAutomationService } from "./catalog-automation.service.js";
import { CatalogAutomationExecutor } from "./catalog-automation-executor.service.js";
@Module({
  imports: [AuthModule, AiRateAuditorModule],
  controllers: [CatalogAutomationController],
  providers: [CatalogAutomationService, CatalogAutomationExecutor]
})
export class CatalogAutomationModule {}
