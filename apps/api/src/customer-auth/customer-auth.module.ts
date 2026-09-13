import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { CustomerAuthController, CustomerAvatarController } from "./customer-auth.controller.js";
import { CustomerAuthGuard } from "./customer-auth.guard.js";
import { CustomerAuthRateLimiter } from "./customer-auth-rate-limiter.service.js";
import { CustomerAuthService } from "./customer-auth.service.js";
import { CustomerCsrfGuard } from "./customer-csrf.guard.js";

@Module({
  controllers: [CustomerAuthController, CustomerAvatarController],
  exports: [CustomerAuthGuard, CustomerAuthService, CustomerCsrfGuard],
  imports: [AuditModule],
  providers: [CustomerAuthGuard, CustomerAuthRateLimiter, CustomerAuthService, CustomerCsrfGuard]
})
export class CustomerAuthModule {}
