import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { CrmOfferVersionsService } from "./crm-offer-versions.service.js";
import { CrmOffersController } from "./crm-offers.controller.js";
import { CrmOffersService } from "./crm-offers.service.js";
import { CrmOffersSyncController } from "./crm-offers-sync.controller.js";
import { CrmOffersSyncService } from "./crm-offers-sync.service.js";

@Module({
  controllers: [CrmOffersController, CrmOffersSyncController],
  imports: [AuthModule],
  providers: [CrmOffersService, CrmOfferVersionsService, CrmOffersSyncService]
})
export class CrmOffersModule {}
