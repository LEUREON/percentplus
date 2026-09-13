import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { ConsultationRateLimiterService } from "./consultation-rate-limiter.service.js";
import {
  CrmConsultationsController,
  PublicConsultationsController
} from "./consultations.controller.js";
import { CrmConsultationsService } from "./crm-consultations.service.js";
import { PublicConsultationsService } from "./public-consultations.service.js";

@Module({
  controllers: [PublicConsultationsController, CrmConsultationsController],
  imports: [AuthModule],
  providers: [ConsultationRateLimiterService, PublicConsultationsService, CrmConsultationsService]
})
export class ConsultationsModule {}
