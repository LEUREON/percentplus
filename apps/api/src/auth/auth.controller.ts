import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UseGuards
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { FastifyReply, FastifyRequest } from "fastify";
import type {
  CrmAuthenticatedUser,
  CrmLoginResponse,
  CrmMeResponse,
  CrmPasswordUpdateRequest,
  CrmProfileUpdateRequest
} from "@bank-scanner/contracts/auth";
import { parseApiEnvironment } from "@bank-scanner/config/runtime";

import { AuthService } from "./auth.service.js";
import { csrfCookie, expiredAuthCookies, sessionCookie } from "./auth-crypto.js";
import type { CrmAuthenticatedRequest } from "./auth.types.js";
import { CrmAuthGuard } from "./crm-auth.guard.js";
import { CsrfGuard } from "./csrf.guard.js";

function parseLoginBody(body: unknown): { email: string; password: string } {
  if (
    typeof body !== "object" ||
    body === null ||
    !("email" in body) ||
    typeof body.email !== "string" ||
    !("password" in body) ||
    typeof body.password !== "string" ||
    body.email.trim().length > 254 ||
    body.password.length > 128
  ) {
    throw new BadRequestException("Login requires a valid email and password.");
  }

  return { email: body.email, password: body.password };
}

function userAgent(request: FastifyRequest): string | undefined {
  const value = request.headers["user-agent"];

  return typeof value === "string" ? value : undefined;
}

function parseProfileBody(body: unknown): CrmProfileUpdateRequest {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new BadRequestException("Profile update must be a JSON object.");
  }
  const value = body as Record<string, unknown>;
  if (typeof value.currentPassword !== "string" || value.currentPassword.length === 0) {
    throw new BadRequestException("Enter the current password.");
  }
  const displayName =
    typeof value.displayName === "string" ? value.displayName.trim().slice(0, 250) : undefined;
  const email = typeof value.email === "string" ? value.email.trim().toLowerCase() : undefined;
  if (displayName !== undefined && displayName.length === 0) {
    throw new BadRequestException("Display name cannot be empty.");
  }
  if (email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new BadRequestException("Enter a valid email address.");
  }
  if (displayName === undefined && email === undefined) {
    throw new BadRequestException("There are no profile changes to save.");
  }
  return {
    currentPassword: value.currentPassword,
    ...(displayName ? { displayName } : {}),
    ...(email ? { email } : {})
  };
}

function parsePasswordBody(body: unknown): CrmPasswordUpdateRequest {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new BadRequestException("Password update must be a JSON object.");
  }
  const value = body as Record<string, unknown>;
  if (
    typeof value.currentPassword !== "string" ||
    typeof value.newPassword !== "string" ||
    value.newPassword.length < 12 ||
    value.newPassword.length > 128
  ) {
    throw new BadRequestException("The new password must contain 12 to 128 characters.");
  }
  return { currentPassword: value.currentPassword, newPassword: value.newPassword };
}

@Controller("crm/auth")
export class AuthController {
  private readonly cookieSecure: boolean;

  constructor(
    @Inject(AuthService)
    private readonly authService: AuthService,
    @Inject(ConfigService) configService: ConfigService
  ) {
    this.cookieSecure = parseApiEnvironment({
      ...process.env,
      AUTH_COOKIE_SECURE: configService.get<string>("AUTH_COOKIE_SECURE")
    }).AUTH_COOKIE_SECURE;
  }

  @Post("login")
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<CrmLoginResponse> {
    const credentials = parseLoginBody(body);
    const agent = userAgent(request);
    const result = await this.authService.login(credentials.email, credentials.password, {
      ipAddress: request.ip,
      requestId: request.id,
      ...(agent === undefined ? {} : { userAgent: agent })
    });

    this.setCookies(reply, result.sessionToken, result.csrfToken);

    return {
      csrfToken: result.csrfToken,
      expiresAt: result.expiresAt,
      user: result.user
    };
  }

  @Get("me")
  @UseGuards(CrmAuthGuard)
  me(@Req() request: CrmAuthenticatedRequest): CrmMeResponse {
    const auth = request.crmAuth!;

    return {
      expiresAt: auth.expiresAt.toISOString(),
      user: {
        displayName: auth.user.displayName,
        email: auth.user.email,
        permissions: auth.permissions,
        publicId: auth.user.publicId,
        roles: auth.roles
      }
    };
  }

  @Post("refresh")
  @HttpCode(200)
  @UseGuards(CrmAuthGuard, CsrfGuard)
  async refresh(
    @Req() request: CrmAuthenticatedRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<CrmLoginResponse> {
    const result = await this.authService.refresh(request.crmAuth!);

    this.setCookies(reply, result.sessionToken, result.csrfToken);

    return {
      csrfToken: result.csrfToken,
      expiresAt: result.expiresAt,
      user: result.user
    };
  }

  @Post("profile")
  @HttpCode(200)
  @UseGuards(CrmAuthGuard, CsrfGuard)
  updateProfile(
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmAuthenticatedUser> {
    const agent = userAgent(request);
    return this.authService.updateProfile(request.crmAuth!, parseProfileBody(body), {
      ipAddress: request.ip,
      requestId: request.id,
      ...(agent === undefined ? {} : { userAgent: agent })
    });
  }

  @Post("password")
  @HttpCode(200)
  @UseGuards(CrmAuthGuard, CsrfGuard)
  updatePassword(
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmAuthenticatedUser> {
    const agent = userAgent(request);
    return this.authService.updatePassword(request.crmAuth!, parsePasswordBody(body), {
      ipAddress: request.ip,
      requestId: request.id,
      ...(agent === undefined ? {} : { userAgent: agent })
    });
  }

  @Post("logout")
  @HttpCode(204)
  @UseGuards(CrmAuthGuard, CsrfGuard)
  async logout(
    @Req() request: CrmAuthenticatedRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<void> {
    const agent = userAgent(request);

    await this.authService.logout(request.crmAuth!, {
      ipAddress: request.ip,
      requestId: request.id,
      ...(agent === undefined ? {} : { userAgent: agent })
    });
    reply.header("set-cookie", expiredAuthCookies(this.cookieSecure));
  }

  private setCookies(reply: FastifyReply, sessionToken: string, csrfToken: string): void {
    reply.header("set-cookie", [
      sessionCookie(sessionToken, this.authService.ttlSeconds, this.cookieSecure),
      csrfCookie(csrfToken, this.authService.ttlSeconds, this.cookieSecure)
    ]);
  }
}
