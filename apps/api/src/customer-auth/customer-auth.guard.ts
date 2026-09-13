import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";

import { readCookie } from "../auth/auth-crypto.js";
import { CUSTOMER_SESSION_COOKIE } from "./customer-auth-crypto.js";
import { CustomerAuthService } from "./customer-auth.service.js";
import type { CustomerAuthenticatedRequest } from "./customer-auth.types.js";

@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(@Inject(CustomerAuthService) private readonly authService: CustomerAuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<CustomerAuthenticatedRequest>();
    const token = readCookie(request.headers.cookie, CUSTOMER_SESSION_COOKIE);

    if (token === undefined) {
      throw new UnauthorizedException("Authentication is required.");
    }

    const auth = await this.authService.authenticate(token);

    if (auth === undefined) {
      throw new UnauthorizedException("The user session is invalid or has expired.");
    }

    request.customerAuth = auth;
    return true;
  }
}
