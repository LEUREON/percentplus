import { SetMetadata } from "@nestjs/common";

export const REQUIRED_PERMISSIONS = "crm.requiredPermissions";

export const RequirePermissions = (...permissions: string[]): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUIRED_PERMISSIONS, permissions);
