import { randomBytes } from "node:crypto";

import { ConflictException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import type {
  CrmAuthenticatedUser,
  CrmLoginResponse,
  CrmPasswordUpdateRequest,
  CrmProfileUpdateRequest
} from "@bank-scanner/contracts/auth";
import { parseApiEnvironment } from "@bank-scanner/config/runtime";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  authSessions,
  crmUserRoles,
  crmUsers,
  permissions,
  rolePermissions,
  roles
} from "@bank-scanner/database/schema";
import { hashPassword, verifyPassword } from "@bank-scanner/database/security/password";

import { AuditService } from "../audit/audit.service.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import { generateOpaqueToken, hashOpaqueToken } from "./auth-crypto.js";
import type { CrmAuthContext } from "./auth.types.js";
import { LoginRateLimiter } from "./login-rate-limiter.service.js";

interface LoginMetadata {
  ipAddress: string;
  requestId: string;
  userAgent?: string;
}

interface LoginResult extends CrmLoginResponse {
  sessionToken: string;
}

@Injectable()
export class AuthService {
  private readonly dummyHash: Promise<string>;
  private readonly sessionTtlSeconds: number;

  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection,
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(ConfigService) configService: ConfigService,
    @Inject(LoginRateLimiter)
    private readonly rateLimiter: LoginRateLimiter
  ) {
    this.sessionTtlSeconds = parseApiEnvironment({
      ...process.env,
      AUTH_SESSION_TTL_SECONDS: configService.get<string>("AUTH_SESSION_TTL_SECONDS")
    }).AUTH_SESSION_TTL_SECONDS;
    this.dummyHash = hashPassword(randomBytes(24).toString("base64url"));
  }

  get ttlSeconds(): number {
    return this.sessionTtlSeconds;
  }

  async login(emailValue: string, password: string, metadata: LoginMetadata): Promise<LoginResult> {
    const email = emailValue.trim().toLowerCase();
    this.rateLimiter.consume(metadata.ipAddress, email);

    const rows = await this.connection.database
      .select({
        displayName: crmUsers.displayName,
        email: crmUsers.email,
        id: crmUsers.id,
        passwordHash: crmUsers.passwordHash,
        publicId: crmUsers.publicId
      })
      .from(crmUsers)
      .where(
        and(
          sql`lower(${crmUsers.email}) = ${email}`,
          eq(crmUsers.status, "active"),
          isNull(crmUsers.archivedAt)
        )
      )
      .limit(1);
    const user = rows[0];
    const passwordHash = user?.passwordHash ?? (await this.dummyHash);
    const valid = await verifyPassword(password, passwordHash);

    if (!valid || user === undefined) {
      await this.auditService.append({
        action: "auth.login.failed",
        entityType: "identity",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
      });
      throw new UnauthorizedException("Invalid email or password.");
    }

    const grants = await this.loadGrants(user.id);
    const sessionToken = generateOpaqueToken();
    const csrfToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + this.sessionTtlSeconds * 1_000);
    const inserted = await this.connection.database
      .insert(authSessions)
      .values({
        createdIp: metadata.ipAddress,
        csrfTokenHash: hashOpaqueToken(csrfToken),
        expiresAt,
        tokenHash: hashOpaqueToken(sessionToken),
        userAgent: metadata.userAgent?.slice(0, 2_000),
        userId: user.id
      })
      .returning({ publicId: authSessions.publicId });
    const session = inserted[0];

    if (session === undefined) {
      throw new Error("CRM session insert did not return a record.");
    }

    await this.connection.database
      .update(crmUsers)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(crmUsers.id, user.id));
    this.rateLimiter.reset(metadata.ipAddress, email);

    await this.auditService.append({
      action: "auth.login.succeeded",
      actorUserId: user.id,
      afterState: { sessionPublicId: session.publicId },
      entityPublicId: user.publicId,
      entityType: "identity.crm_user",
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId,
      ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
    });

    return {
      csrfToken,
      expiresAt: expiresAt.toISOString(),
      sessionToken,
      user: this.toPublicUser(user, grants)
    };
  }

  async authenticate(token: string): Promise<CrmAuthContext | undefined> {
    const now = new Date();
    const rows = await this.connection.database
      .select({
        csrfTokenHash: authSessions.csrfTokenHash,
        displayName: crmUsers.displayName,
        email: crmUsers.email,
        expiresAt: authSessions.expiresAt,
        lastSeenAt: authSessions.lastSeenAt,
        sessionId: authSessions.id,
        sessionPublicId: authSessions.publicId,
        userId: crmUsers.id,
        userPublicId: crmUsers.publicId
      })
      .from(authSessions)
      .innerJoin(crmUsers, eq(crmUsers.id, authSessions.userId))
      .where(
        and(
          eq(authSessions.tokenHash, hashOpaqueToken(token)),
          isNull(authSessions.revokedAt),
          gt(authSessions.expiresAt, now),
          eq(crmUsers.status, "active"),
          isNull(crmUsers.archivedAt)
        )
      )
      .limit(1);
    const row = rows[0];

    if (row === undefined) {
      return undefined;
    }

    const grants = await this.loadGrants(row.userId);

    if (row.lastSeenAt.getTime() < now.getTime() - 5 * 60 * 1_000) {
      await this.connection.database
        .update(authSessions)
        .set({ lastSeenAt: now })
        .where(
          and(
            eq(authSessions.id, row.sessionId),
            isNull(authSessions.revokedAt),
            lt(authSessions.lastSeenAt, new Date(now.getTime() - 5 * 60 * 1_000))
          )
        );
    }

    return {
      csrfTokenHash: row.csrfTokenHash,
      expiresAt: row.expiresAt,
      permissions: grants.permissions,
      roles: grants.roles,
      sessionId: row.sessionId,
      sessionPublicId: row.sessionPublicId,
      user: {
        displayName: row.displayName,
        email: row.email,
        id: row.userId,
        publicId: row.userPublicId
      }
    };
  }

  async refresh(auth: CrmAuthContext): Promise<LoginResult> {
    const sessionToken = generateOpaqueToken();
    const csrfToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + this.sessionTtlSeconds * 1_000);
    const updated = await this.connection.database
      .update(authSessions)
      .set({
        csrfTokenHash: hashOpaqueToken(csrfToken),
        expiresAt,
        lastSeenAt: new Date(),
        tokenHash: hashOpaqueToken(sessionToken)
      })
      .where(and(eq(authSessions.id, auth.sessionId), isNull(authSessions.revokedAt)))
      .returning({ publicId: authSessions.publicId });

    if (updated[0] === undefined) {
      throw new UnauthorizedException("The CRM session is invalid or has expired.");
    }

    return {
      csrfToken,
      expiresAt: expiresAt.toISOString(),
      sessionToken,
      user: this.toPublicUser(auth.user, auth)
    };
  }

  async logout(auth: CrmAuthContext, metadata: LoginMetadata): Promise<void> {
    await this.connection.database
      .update(authSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(authSessions.id, auth.sessionId), isNull(authSessions.revokedAt)));
    await this.auditService.append({
      action: "auth.logout",
      actorUserId: auth.user.id,
      afterState: { sessionPublicId: auth.sessionPublicId },
      entityPublicId: auth.user.publicId,
      entityType: "identity.crm_user",
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId,
      ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
    });
  }

  async updateProfile(
    auth: CrmAuthContext,
    input: CrmProfileUpdateRequest,
    metadata: LoginMetadata
  ): Promise<CrmAuthenticatedUser> {
    await this.assertCurrentPassword(auth.user.id, input.currentPassword);
    try {
      const rows = await this.connection.database
        .update(crmUsers)
        .set({
          ...(input.displayName === undefined ? {} : { displayName: input.displayName }),
          ...(input.email === undefined ? {} : { email: input.email }),
          revision: sql`${crmUsers.revision} + 1`,
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(eq(crmUsers.id, auth.user.id))
        .returning({
          displayName: crmUsers.displayName,
          email: crmUsers.email,
          publicId: crmUsers.publicId
        });
      const user = rows[0];
      if (user === undefined) throw new UnauthorizedException("The CRM account is unavailable.");
      await this.auditService.append({
        action: "identity.profile.updated",
        actorUserId: auth.user.id,
        afterState: { displayName: user.displayName, email: user.email },
        entityPublicId: user.publicId,
        entityType: "identity.crm_user",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
      });
      return this.toPublicUser(user, await this.loadGrants(auth.user.id));
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "23505"
      ) {
        throw new ConflictException("This email address is already used by another CRM account.");
      }
      throw error;
    }
  }

  async updatePassword(
    auth: CrmAuthContext,
    input: CrmPasswordUpdateRequest,
    metadata: LoginMetadata
  ): Promise<CrmAuthenticatedUser> {
    await this.assertCurrentPassword(auth.user.id, input.currentPassword);
    const passwordHash = await hashPassword(input.newPassword);
    await this.connection.database.transaction(async (transaction) => {
      await transaction
        .update(crmUsers)
        .set({
          passwordHash,
          revision: sql`${crmUsers.revision} + 1`,
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(eq(crmUsers.id, auth.user.id));
      await transaction
        .update(authSessions)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(authSessions.userId, auth.user.id),
            sql`${authSessions.id} <> ${auth.sessionId}`,
            isNull(authSessions.revokedAt)
          )
        );
    });
    await this.auditService.append({
      action: "identity.password.updated",
      actorUserId: auth.user.id,
      entityPublicId: auth.user.publicId,
      entityType: "identity.crm_user",
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId,
      ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
    });
    return this.toPublicUser(auth.user, await this.loadGrants(auth.user.id));
  }

  private async assertCurrentPassword(userId: bigint, password: string): Promise<void> {
    const rows = await this.connection.database
      .select({ passwordHash: crmUsers.passwordHash })
      .from(crmUsers)
      .where(eq(crmUsers.id, userId))
      .limit(1);
    if (rows[0] === undefined || !(await verifyPassword(password, rows[0].passwordHash))) {
      throw new UnauthorizedException("The current password is incorrect.");
    }
  }

  private async loadGrants(userId: bigint): Promise<{ permissions: string[]; roles: string[] }> {
    const rows = await this.connection.database
      .select({
        permission: permissions.code,
        role: roles.code
      })
      .from(crmUserRoles)
      .innerJoin(roles, eq(roles.id, crmUserRoles.roleId))
      .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .leftJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(eq(crmUserRoles.userId, userId));

    return {
      permissions: [
        ...new Set(rows.flatMap(({ permission }) => (permission === null ? [] : [permission])))
      ].sort(),
      roles: [...new Set(rows.map(({ role }) => role))].sort()
    };
  }

  private toPublicUser(
    user: { displayName: string; email: string; publicId: string },
    grants: { permissions: string[]; roles: string[] }
  ): CrmAuthenticatedUser {
    return {
      displayName: user.displayName,
      email: user.email,
      permissions: grants.permissions,
      publicId: user.publicId,
      roles: grants.roles
    };
  }
}
