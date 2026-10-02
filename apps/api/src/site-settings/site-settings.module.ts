import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { CrmCatalogModule } from "../crm-catalog/crm-catalog.module.js";
import {
  CrmSiteSettingsController,
  PublicSiteSettingsController
} from "./site-settings.controller.js";
import { SiteSettingsService } from "./site-settings.service.js";

@Module({
  controllers: [PublicSiteSettingsController, CrmSiteSettingsController],
  imports: [AuthModule, CrmCatalogModule],
  providers: [SiteSettingsService]
})
export class SiteSettingsModule {}
