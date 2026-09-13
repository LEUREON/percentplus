import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import {
  CrmSiteSettingsController,
  PublicSiteSettingsController
} from "./site-settings.controller.js";
import { SiteSettingsService } from "./site-settings.service.js";

@Module({
  controllers: [PublicSiteSettingsController, CrmSiteSettingsController],
  imports: [AuthModule],
  providers: [SiteSettingsService]
})
export class SiteSettingsModule {}
