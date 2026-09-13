import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { CrmAuthGuard } from "./crm-auth.guard.js";
import { CsrfGuard } from "./csrf.guard.js";
import { LoginRateLimiter } from "./login-rate-limiter.service.js";
import { PermissionsGuard } from "./permissions.guard.js";

@Module({
  controllers: [AuthController],
  exports: [AuthService, CrmAuthGuard, CsrfGuard, PermissionsGuard],
  imports: [AuditModule],
  providers: [AuthService, CrmAuthGuard, CsrfGuard, LoginRateLimiter, PermissionsGuard]
})
export class AuthModule {}
