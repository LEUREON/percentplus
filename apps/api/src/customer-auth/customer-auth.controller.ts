import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { FastifyReply, FastifyRequest } from "fastify";
import type {
  CustomerAuthResponse,
  CustomerMeResponse,
  CustomerUser
} from "@bank-scanner/contracts/customer-auth";
import { parseApiEnvironment } from "@bank-scanner/config/runtime";

import { CustomerAuthGuard } from "./customer-auth.guard.js";
import {
  customerCsrfCookie,
  customerSessionCookie,
  expiredCustomerCookies
} from "./customer-auth-crypto.js";
import {
  parseCustomerAvatarUpload,
  parseCustomerLogin,
  parseCustomerPasswordUpdate,
  parseCustomerProfileUpdate,
  parseCustomerRegistration
} from "./customer-auth.input.js";
import { CustomerAuthService } from "./customer-auth.service.js";
import type { CustomerAuthenticatedRequest } from "./customer-auth.types.js";
import { CustomerCsrfGuard } from "./customer-csrf.guard.js";

function userAgent(request: FastifyRequest): string | undefined {
  const value = request.headers["user-agent"];
  return typeof value === "string" ? value : undefined;
}

function metadata(request: FastifyRequest): {
  ipAddress: string;
  requestId: string;
  userAgent?: string;
} {
  const agent = userAgent(request);
  return {
    ipAddress: request.ip,
    requestId: request.id,
    ...(agent === undefined ? {} : { userAgent: agent })
  };
}

function avatarPublicId(value: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new BadRequestException("Avatar id is invalid.");
  }
  return value;
}

@Controller("auth")
export class CustomerAuthController {
  private readonly cookieSecure: boolean;

  constructor(
    @Inject(CustomerAuthService)
    private readonly authService: CustomerAuthService,
    @Inject(ConfigService) configService: ConfigService
  ) {
    this.cookieSecure = parseApiEnvironment({
      ...process.env,
      AUTH_COOKIE_SECURE: configService.get<string>("AUTH_COOKIE_SECURE")
    }).AUTH_COOKIE_SECURE;
  }

  @Post("register")
  async register(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<CustomerAuthResponse> {
    const agent = userAgent(request);
    const result = await this.authService.register(parseCustomerRegistration(body), {
      ipAddress: request.ip,
      requestId: request.id,
      ...(agent === undefined ? {} : { userAgent: agent })
    });
    this.setCookies(reply, result.sessionToken, result.csrfToken);
    return { expiresAt: result.expiresAt, user: result.user };
  }

  @Post("login")
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<CustomerAuthResponse> {
    const agent = userAgent(request);
    const result = await this.authService.login(parseCustomerLogin(body), {
      ipAddress: request.ip,
      requestId: request.id,
      ...(agent === undefined ? {} : { userAgent: agent })
    });
    this.setCookies(reply, result.sessionToken, result.csrfToken);
    return { expiresAt: result.expiresAt, user: result.user };
  }

  @Get("me")
  @UseGuards(CustomerAuthGuard)
  me(@Req() request: CustomerAuthenticatedRequest): CustomerMeResponse {
    const auth = request.customerAuth!;
    return {
      expiresAt: auth.expiresAt.toISOString(),
      user: {
        avatarUrl: auth.user.avatarUrl,
        displayName: auth.user.displayName,
        email: auth.user.email,
        publicId: auth.user.publicId
      }
    };
  }

  @Patch("profile")
  @UseGuards(CustomerAuthGuard, CustomerCsrfGuard)
  updateProfile(
    @Body() body: unknown,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<CustomerUser> {
    return this.authService.updateProfile(
      parseCustomerProfileUpdate(body),
      request.customerAuth!,
      metadata(request)
    );
  }

  @Post("password")
  @HttpCode(204)
  @UseGuards(CustomerAuthGuard, CustomerCsrfGuard)
  changePassword(
    @Body() body: unknown,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<void> {
    return this.authService.changePassword(
      parseCustomerPasswordUpdate(body),
      request.customerAuth!,
      metadata(request)
    );
  }

  @Post("avatar")
  @UseGuards(CustomerAuthGuard, CustomerCsrfGuard)
  uploadAvatar(
    @Body() body: unknown,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<CustomerUser> {
    return this.authService.uploadAvatar(
      parseCustomerAvatarUpload(body),
      request.customerAuth!,
      metadata(request)
    );
  }

  @Delete("avatar")
  @UseGuards(CustomerAuthGuard, CustomerCsrfGuard)
  deleteAvatar(@Req() request: CustomerAuthenticatedRequest): Promise<CustomerUser> {
    return this.authService.deleteAvatar(request.customerAuth!, metadata(request));
  }

  @Post("logout")
  @HttpCode(204)
  @UseGuards(CustomerAuthGuard, CustomerCsrfGuard)
  async logout(
    @Req() request: CustomerAuthenticatedRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<void> {
    const agent = userAgent(request);
    await this.authService.logout(request.customerAuth!, {
      ipAddress: request.ip,
      requestId: request.id,
      ...(agent === undefined ? {} : { userAgent: agent })
    });
    reply.header("set-cookie", expiredCustomerCookies(this.cookieSecure));
  }

  private setCookies(reply: FastifyReply, sessionToken: string, csrfToken: string): void {
    reply.header("set-cookie", [
      customerSessionCookie(sessionToken, this.authService.ttlSeconds, this.cookieSecure),
      customerCsrfCookie(csrfToken, this.authService.ttlSeconds, this.cookieSecure)
    ]);
  }
}

@Controller()
export class CustomerAvatarController {
  constructor(@Inject(CustomerAuthService) private readonly authService: CustomerAuthService) {}

  @Get("media/customer-avatars/:publicId")
  async read(@Param("publicId") publicId: string, @Res() reply: FastifyReply): Promise<void> {
    const file = await this.authService.readAvatar(avatarPublicId(publicId));
    reply
      .header("Cache-Control", "public, max-age=31536000, immutable")
      .header("Content-Type", file.mimeType)
      .send(file.content);
  }
}
