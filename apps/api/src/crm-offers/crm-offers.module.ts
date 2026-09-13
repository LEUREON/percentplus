import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { CrmOfferVersionsService } from "./crm-offer-versions.service.js";
import { CrmOffersController } from "./crm-offers.controller.js";
import { CrmOffersService } from "./crm-offers.service.js";

@Module({
  controllers: [CrmOffersController],
  imports: [AuthModule],
  providers: [CrmOffersService, CrmOfferVersionsService]
})
export class CrmOffersModule {}
