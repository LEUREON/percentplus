import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type {
  CrmPermissionSummary,
  CrmRoleSummary,
  CrmUserPage,
  CrmUserSummary
} from "@bank-scanner/contracts/identity";

import { CrmAuthGuard } from "../auth/crm-auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { RequirePermissions } from "../auth/require-permissions.decorator.js";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import {
  parsePublicId,
  parseRevision,
  parseRoleMutation,
  parseRoleRemoval,
  parseUserCreate,
  parseUserListQuery,
  parseUserPatch
} from "./crm-users.input.js";
import { CrmUsersService } from "./crm-users.service.js";

function metadata(request: FastifyRequest): {
  ipAddress: string;
  requestId: string;
  userAgent?: string;
} {
  const userAgent = request.headers["user-agent"];
  return {
    ipAddress: request.ip,
    requestId: request.id,
    ...(typeof userAgent === "string" ? { userAgent: userAgent.slice(0, 2_000) } : {})
  };
}

@Controller("crm")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CrmUsersController {
  constructor(@Inject(CrmUsersService) private readonly service: CrmUsersService) {}

  @Get("users")
  @RequirePermissions("identity.users.manage")
  listUsers(@Query() query: Record<string, unknown>): Promise<CrmUserPage> {
    return this.service.list(parseUserListQuery(query));
  }

  @Get("users/:publicId")
  @RequirePermissions("identity.users.manage")
  getUser(@Param("publicId") publicId: string): Promise<CrmUserSummary> {
    return this.service.get(parsePublicId(publicId));
  }

  @Post("users")
  @RequirePermissions("identity.users.manage", "identity.roles.manage")
  @UseGuards(CsrfGuard)
  createUser(
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmUserSummary> {
    return this.service.create(parseUserCreate(body), request.crmAuth!, metadata(request));
  }

  @Patch("users/:publicId")
  @RequirePermissions("identity.users.manage")
  @UseGuards(CsrfGuard)
  updateUser(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmUserSummary> {
    return this.service.update(
      parsePublicId(publicId),
      parseUserPatch(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post("users/:publicId/archive")
  @HttpCode(200)
  @RequirePermissions("identity.users.manage")
  @UseGuards(CsrfGuard)
  archiveUser(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmUserSummary> {
    return this.service.archive(
      parsePublicId(publicId),
      parseRevision(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Delete("users/:publicId")
  @HttpCode(204)
  @RequirePermissions("identity.users.manage")
  @UseGuards(CsrfGuard)
  async deleteUser(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<void> {
    await this.service.delete(
      parsePublicId(publicId),
      parseRevision(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Get("roles")
  @RequirePermissions("identity.roles.manage")
  listRoles(): Promise<CrmRoleSummary[]> {
    return this.service.listRoles();
  }

  @Get("permissions")
  @RequirePermissions("identity.roles.manage")
  listPermissions(): Promise<CrmPermissionSummary[]> {
    return this.service.listPermissions();
  }

  @Post("users/:publicId/roles")
  @HttpCode(200)
  @RequirePermissions("identity.roles.manage")
  @UseGuards(CsrfGuard)
  addRole(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmUserSummary> {
    return this.service.addRole(
      parsePublicId(publicId),
      parseRoleMutation(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Delete("users/:publicId/roles/:roleCode")
  @HttpCode(200)
  @RequirePermissions("identity.roles.manage")
  @UseGuards(CsrfGuard)
  removeRole(
    @Param("publicId") publicId: string,
    @Param("roleCode") roleCode: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmUserSummary> {
    return this.service.removeRole(
      parsePublicId(publicId),
      parseRoleRemoval(body, roleCode),
      request.crmAuth!,
      metadata(request)
    );
  }
}
