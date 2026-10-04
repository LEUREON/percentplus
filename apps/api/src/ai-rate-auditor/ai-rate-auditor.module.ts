import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { AiRateAuditorController } from "./ai-rate-auditor.controller.js";
import { AiRateAuditorSchedulerService } from "./ai-rate-auditor-scheduler.service.js";
import { AiRateAuditorService } from "./ai-rate-auditor.service.js";
import { DocumentParserService } from "./document-parser.service.js";
import { GeminiClientService } from "./gemini-client.service.js";

@Module({
  imports: [AuthModule],
  controllers: [AiRateAuditorController],
  providers: [
    AiRateAuditorService,
    DocumentParserService,
    GeminiClientService,
    AiRateAuditorSchedulerService
  ],
  exports: [AiRateAuditorService, DocumentParserService, GeminiClientService]
})
export class AiRateAuditorModule {}
