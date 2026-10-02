import { ProductEditorController } from "./product-editor.controller.js";
import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import {
  BankLogoController,
  CrmBankController,
  CrmDepositProductController,
} from "./crm-catalog.controller.js";
import { CrmCatalogService } from "./crm-catalog.service.js";
import { CrmBanksSyncController } from "./crm-banks-sync.controller.js";
import { CrmBanksSyncService } from "./crm-banks-sync.service.js";
import { CbrRateSyncService } from "./cbr-rate-sync.service.js";

@Module({
  controllers: [
    ProductEditorController,
    BankLogoController,
    CrmBankController,
    CrmDepositProductController,
    CrmBanksSyncController,
  ],
  imports: [AuthModule],
  providers: [CrmCatalogService, CrmBanksSyncService, CbrRateSyncService],
  exports: [CbrRateSyncService]
})
export class CrmCatalogModule {}
