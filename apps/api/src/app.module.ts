import { CatalogAutomationModule } from "./catalog-automation/catalog-automation.module.js";
import { resolve } from "node:path";

import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";

import { AuditModule } from "./audit/audit.module.js";
import { BankComplaintsModule } from "./complaints/bank-complaints.module.js";
import { BankReviewsModule } from "./reviews/bank-reviews.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { CatalogModule } from "./catalog/catalog.module.js";
import { CrmAuditModule } from "./crm-audit/crm-audit.module.js";
import { CrmCatalogModule } from "./crm-catalog/crm-catalog.module.js";
import { CrmOffersModule } from "./crm-offers/crm-offers.module.js";
import { CrmReviewsModule } from "./crm-reviews/crm-reviews.module.js";
import { CrmUsersModule } from "./crm-users/crm-users.module.js";
import { CustomerAuthModule } from "./customer-auth/customer-auth.module.js";
import { ConsultationsModule } from "./consultations/consultations.module.js";
import { DatabaseModule } from "./database/database.module.js";
import { DataIssuesModule } from "./data-issues/data-issues.module.js";
import { HealthModule } from "./health/health.module.js";
import { FavoritesModule } from "./favorites/favorites.module.js";
import { SiteSettingsModule } from "./site-settings/site-settings.module.js";
import { AiRateAuditorModule } from "./ai-rate-auditor/ai-rate-auditor.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: [resolve(process.cwd(), "../../.env"), resolve(process.cwd(), ".env")],
      isGlobal: true
    }),
    DatabaseModule,
    AuditModule,
    BankComplaintsModule,
    DataIssuesModule,
    BankReviewsModule,
    AuthModule,
    CatalogModule,
    CrmAuditModule,
    CrmCatalogModule,
    CrmOffersModule,
    CrmReviewsModule,
    CrmUsersModule,
    CustomerAuthModule,
    FavoritesModule,
    SiteSettingsModule,
    AiRateAuditorModule,
    CatalogAutomationModule,
    ConsultationsModule,
    HealthModule
  ]
})
export class AppModule {}
