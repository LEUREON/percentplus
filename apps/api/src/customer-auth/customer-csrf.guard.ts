import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { parseApiEnvironment } from "@bank-scanner/config/runtime";

import { constantTimeHashEquals } from "../auth/auth-crypto.js";
import { isAllowedOrigin } from "../auth/origin-utils.js";
import type { CustomerAuthenticatedRequest } from "./customer-auth.types.js";

@Injectable()
export class CustomerCsrfGuard implements CanActivate {
  private readonly allowedOrigin: string;

  constructor(@Inject(ConfigService) configService: ConfigService) {
    this.allowedOrigin = parseApiEnvironment({
      ...process.env,
      PUBLIC_SITE_ORIGIN: configService.get<string>("PUBLIC_SITE_ORIGIN")
    }).PUBLIC_SITE_ORIGIN;
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<CustomerAuthenticatedRequest>();
    let origin = request.headers.origin;
    if (!origin && request.headers.referer) {
      try {
        origin = new URL(request.headers.referer).origin;
      } catch {
        // ignore invalid referer
      }
    }
    const csrfToken = request.headers["x-csrf-token"];
    const expectedHash = request.customerAuth?.csrfTokenHash;

    if (
      !isAllowedOrigin(origin, this.allowedOrigin) ||
      typeof csrfToken !== "string" ||
      expectedHash === undefined ||
      !constantTimeHashEquals(csrfToken, expectedHash)
    ) {
      throw new ForbiddenException("The CSRF check failed.");
    }

    return true;
  }
}
