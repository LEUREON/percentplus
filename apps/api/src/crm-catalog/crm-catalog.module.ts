import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import {
  BankLogoController,
  CrmBankController,
  CrmDepositProductController,
  CrmInvestmentProductController
} from "./crm-catalog.controller.js";
import { CrmCatalogService } from "./crm-catalog.service.js";
import { CrmInvestmentProductsService } from "./crm-investment-products.service.js";

@Module({
  controllers: [
    BankLogoController,
    CrmBankController,
    CrmDepositProductController,
    CrmInvestmentProductController
  ],
  imports: [AuthModule],
  providers: [CrmCatalogService, CrmInvestmentProductsService]
})
export class CrmCatalogModule {}
