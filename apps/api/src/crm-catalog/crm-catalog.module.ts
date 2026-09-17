import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import {
  BankLogoController,
  CrmBankController,
  CrmDepositProductController,
} from "./crm-catalog.controller.js";
import { CrmCatalogService } from "./crm-catalog.service.js";

@Module({
  controllers: [
    BankLogoController,
    CrmBankController,
    CrmDepositProductController,
    ],
  imports: [AuthModule],
  providers: [CrmCatalogService]
})
export class CrmCatalogModule {}
