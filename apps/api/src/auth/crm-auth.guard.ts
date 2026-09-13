import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";

import { AuthService } from "./auth.service.js";
import { CRM_SESSION_COOKIE, readCookie } from "./auth-crypto.js";
import type { CrmAuthenticatedRequest } from "./auth.types.js";

@Injectable()
export class CrmAuthGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<CrmAuthenticatedRequest>();
    const token = readCookie(request.headers.cookie, CRM_SESSION_COOKIE);

    if (token === undefined) {
      throw new UnauthorizedException("Authentication is required.");
    }

    const auth = await this.authService.authenticate(token);

    if (auth === undefined) {
      throw new UnauthorizedException("The CRM session is invalid or has expired.");
    }

    request.crmAuth = auth;

    return true;
  }
}
