import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import type { CrmAuthenticatedRequest } from "./auth.types.js";
import { REQUIRED_PERMISSIONS } from "./require-permissions.decorator.js";

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(REQUIRED_PERMISSIONS, [
      context.getHandler(),
      context.getClass()
    ]);

    if (required === undefined || required.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<CrmAuthenticatedRequest>();
    const granted = new Set(request.crmAuth?.permissions ?? []);

    if (!required.every((permission) => granted.has(permission))) {
      throw new ForbiddenException("The CRM user does not have the required permission.");
    }

    return true;
  }
}
