import { randomBytes } from "node:crypto";

import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, eq, gt, isNull, lt, ne, sql } from "drizzle-orm";
import type {
  CustomerAuthResponse,
  CustomerLoginRequest,
  CustomerPasswordUpdateRequest,
  CustomerProfileUpdateRequest,
  CustomerRegisterRequest,
  CustomerUser
} from "@bank-scanner/contracts/customer-auth";
import { parseApiEnvironment } from "@bank-scanner/config/runtime";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  customerAccounts,
  customerAvatarFiles,
  customerSessions
} from "@bank-scanner/database/schema";
import { hashPassword, verifyPassword } from "@bank-scanner/database/security/password";

import { AuditService } from "../audit/audit.service.js";
import { generateOpaqueToken, hashOpaqueToken } from "../auth/auth-crypto.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import { CustomerAuthRateLimiter } from "./customer-auth-rate-limiter.service.js";
import type { CustomerAuthContext } from "./customer-auth.types.js";

interface AuthMetadata {
  ipAddress: string;
  requestId: string;
  userAgent?: string;
}

interface AuthResult extends CustomerAuthResponse {
  csrfToken: string;
  sessionToken: string;
}

function avatarDimensions(
  content: Buffer,
  mimeType: "image/png" | "image/webp"
): { height: number; width: number } {
  if (mimeType === "image/png") {
    const signature = content.subarray(0, 8).toString("hex");
    if (signature !== "89504e470d0a1a0a" || content.length < 24) {
      throw new BadRequestException("The uploaded file is not a valid PNG image.");
    }
    return { height: content.readUInt32BE(20), width: content.readUInt32BE(16) };
  }
  if (
    content.length < 30 ||
    content.subarray(0, 4).toString("ascii") !== "RIFF" ||
    content.subarray(8, 12).toString("ascii") !== "WEBP"
  ) {
    throw new BadRequestException("The uploaded file is not a valid WebP image.");
  }
  const chunk = content.subarray(12, 16).toString("ascii");
  if (chunk === "VP8X") {
    return { height: 1 + content.readUIntLE(27, 3), width: 1 + content.readUIntLE(24, 3) };
  }
  if (chunk === "VP8 ") {
    return { height: content.readUInt16LE(28) & 0x3fff, width: content.readUInt16LE(26) & 0x3fff };
  }
  if (chunk === "VP8L") {
    const bits = content.readUInt32LE(21);
    return { height: ((bits >> 14) & 0x3fff) + 1, width: (bits & 0x3fff) + 1 };
  }
  throw new BadRequestException("This WebP encoding is not supported.");
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

@Injectable()
export class CustomerAuthService {
  private readonly dummyHash: Promise<string>;
  private readonly sessionTtlSeconds: number;

  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection,
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(ConfigService) configService: ConfigService,
    @Inject(CustomerAuthRateLimiter)
    private readonly rateLimiter: CustomerAuthRateLimiter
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

  async register(input: CustomerRegisterRequest, metadata: AuthMetadata): Promise<AuthResult> {
    this.rateLimiter.consume(metadata.ipAddress, input.email);
    const passwordHash = await hashPassword(input.password);
    const sessionToken = generateOpaqueToken();
    const csrfToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + this.sessionTtlSeconds * 1_000);
    const created = await this.connection.database.transaction(async (transaction) => {
      const insertedUsers = await transaction
        .insert(customerAccounts)
        .values({
          displayName: input.displayName,
          email: input.email,
          passwordHash
        })
        .onConflictDoNothing()
        .returning({
          displayName: customerAccounts.displayName,
          email: customerAccounts.email,
          id: customerAccounts.id,
          publicId: customerAccounts.publicId
        });
      const user = insertedUsers[0];

      if (user === undefined) return undefined;

      const insertedSessions = await transaction
        .insert(customerSessions)
        .values({
          createdIp: metadata.ipAddress,
          csrfTokenHash: hashOpaqueToken(csrfToken),
          expiresAt,
          tokenHash: hashOpaqueToken(sessionToken),
          userAgent: metadata.userAgent?.slice(0, 2_000),
          customerId: user.id
        })
        .returning({ publicId: customerSessions.publicId });

      return insertedSessions[0] === undefined ? undefined : user;
    });

    if (created === undefined) {
      throw new ConflictException("An account with this email already exists.");
    }

    this.rateLimiter.reset(metadata.ipAddress, input.email);
    await this.auditService.append({
      action: "customer.registered",
      afterState: { email: created.email },
      entityPublicId: created.publicId,
      entityType: "identity.customer_account",
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId,
      ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
    });

    return {
      csrfToken,
      expiresAt: expiresAt.toISOString(),
      sessionToken,
      user: this.toUser(created)
    };
  }

  async login(input: CustomerLoginRequest, metadata: AuthMetadata): Promise<AuthResult> {
    this.rateLimiter.consume(metadata.ipAddress, input.email);
    const rows = await this.connection.database
      .select({
        avatarPublicId: customerAvatarFiles.publicId,
        displayName: customerAccounts.displayName,
        email: customerAccounts.email,
        id: customerAccounts.id,
        passwordHash: customerAccounts.passwordHash,
        publicId: customerAccounts.publicId
      })
      .from(customerAccounts)
      .leftJoin(customerAvatarFiles, eq(customerAvatarFiles.customerId, customerAccounts.id))
      .where(
        and(
          sql`lower(${customerAccounts.email}) = ${input.email}`,
          eq(customerAccounts.status, "active"),
          isNull(customerAccounts.archivedAt)
        )
      )
      .limit(1);
    const user = rows[0];
    const valid = await verifyPassword(
      input.password,
      user?.passwordHash ?? (await this.dummyHash)
    );

    if (!valid || user === undefined) {
      throw new UnauthorizedException("Invalid email or password.");
    }

    const sessionToken = generateOpaqueToken();
    const csrfToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + this.sessionTtlSeconds * 1_000);
    await Promise.all([
      this.connection.database.insert(customerSessions).values({
        createdIp: metadata.ipAddress,
        csrfTokenHash: hashOpaqueToken(csrfToken),
        expiresAt,
        tokenHash: hashOpaqueToken(sessionToken),
        userAgent: metadata.userAgent?.slice(0, 2_000),
        customerId: user.id
      }),
      this.connection.database
        .update(customerAccounts)
        .set({ lastLoginAt: new Date(), updatedAt: new Date() })
        .where(eq(customerAccounts.id, user.id))
    ]);
    this.rateLimiter.reset(metadata.ipAddress, input.email);

    await this.auditService.append({
      action: "customer.login.succeeded",
      entityPublicId: user.publicId,
      entityType: "identity.customer_account",
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId,
      ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
    });

    return {
      csrfToken,
      expiresAt: expiresAt.toISOString(),
      sessionToken,
      user: this.toUser(user)
    };
  }

  async authenticate(token: string): Promise<CustomerAuthContext | undefined> {
    const now = new Date();
    const rows = await this.connection.database
      .select({
        avatarPublicId: customerAvatarFiles.publicId,
        csrfTokenHash: customerSessions.csrfTokenHash,
        displayName: customerAccounts.displayName,
        email: customerAccounts.email,
        expiresAt: customerSessions.expiresAt,
        lastSeenAt: customerSessions.lastSeenAt,
        sessionId: customerSessions.id,
        sessionPublicId: customerSessions.publicId,
        userId: customerAccounts.id,
        userPublicId: customerAccounts.publicId
      })
      .from(customerSessions)
      .innerJoin(customerAccounts, eq(customerAccounts.id, customerSessions.customerId))
      .leftJoin(customerAvatarFiles, eq(customerAvatarFiles.customerId, customerAccounts.id))
      .where(
        and(
          eq(customerSessions.tokenHash, hashOpaqueToken(token)),
          isNull(customerSessions.revokedAt),
          gt(customerSessions.expiresAt, now),
          eq(customerAccounts.status, "active"),
          isNull(customerAccounts.archivedAt)
        )
      )
      .limit(1);
    const row = rows[0];

    if (row === undefined) return undefined;

    if (row.lastSeenAt.getTime() < now.getTime() - 5 * 60 * 1_000) {
      await this.connection.database
        .update(customerSessions)
        .set({ lastSeenAt: now })
        .where(
          and(
            eq(customerSessions.id, row.sessionId),
            isNull(customerSessions.revokedAt),
            lt(customerSessions.lastSeenAt, new Date(now.getTime() - 5 * 60 * 1_000))
          )
        );
    }

    return {
      csrfTokenHash: row.csrfTokenHash,
      expiresAt: row.expiresAt,
      sessionId: row.sessionId,
      sessionPublicId: row.sessionPublicId,
      user: {
        avatarUrl:
          row.avatarPublicId === null ? null : `/media/customer-avatars/${row.avatarPublicId}`,
        displayName: row.displayName,
        email: row.email,
        id: row.userId,
        publicId: row.userPublicId
      }
    };
  }

  async logout(auth: CustomerAuthContext, metadata: AuthMetadata): Promise<void> {
    await this.connection.database
      .update(customerSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(customerSessions.id, auth.sessionId), isNull(customerSessions.revokedAt)));
    await this.auditService.append({
      action: "customer.logout",
      entityPublicId: auth.user.publicId,
      entityType: "identity.customer_account",
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId,
      ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
    });
  }

  async updateProfile(
    input: CustomerProfileUpdateRequest,
    auth: CustomerAuthContext,
    metadata: AuthMetadata
  ): Promise<CustomerUser> {
    try {
      await this.connection.database
        .update(customerAccounts)
        .set({ displayName: input.displayName, email: input.email, updatedAt: new Date() })
        .where(eq(customerAccounts.id, auth.user.id));
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException("An account with this email already exists.");
      }
      throw error;
    }

    await this.auditService.append({
      action: "customer.profile.updated",
      afterState: { displayName: input.displayName, email: input.email },
      beforeState: { displayName: auth.user.displayName, email: auth.user.email },
      entityPublicId: auth.user.publicId,
      entityType: "identity.customer_account",
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId,
      ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
    });

    return this.profileUser(auth.user.id);
  }

  async changePassword(
    input: CustomerPasswordUpdateRequest,
    auth: CustomerAuthContext,
    metadata: AuthMetadata
  ): Promise<void> {
    const rows = await this.connection.database
      .select({ passwordHash: customerAccounts.passwordHash })
      .from(customerAccounts)
      .where(eq(customerAccounts.id, auth.user.id))
      .limit(1);
    const current = rows[0];
    if (
      current === undefined ||
      !(await verifyPassword(input.currentPassword, current.passwordHash))
    ) {
      throw new UnauthorizedException("Current password is incorrect.");
    }

    const passwordHash = await hashPassword(input.newPassword);
    const now = new Date();
    await this.connection.database.transaction(async (transaction) => {
      await transaction
        .update(customerAccounts)
        .set({ passwordHash, updatedAt: now })
        .where(eq(customerAccounts.id, auth.user.id));
      await transaction
        .update(customerSessions)
        .set({ revokedAt: now })
        .where(
          and(
            eq(customerSessions.customerId, auth.user.id),
            ne(customerSessions.id, auth.sessionId),
            isNull(customerSessions.revokedAt)
          )
        );
    });

    await this.auditService.append({
      action: "customer.password.updated",
      entityPublicId: auth.user.publicId,
      entityType: "identity.customer_account",
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId,
      ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
    });
  }

  async uploadAvatar(
    input: { content: Buffer; fileName: string; mimeType: "image/png" | "image/webp" },
    auth: CustomerAuthContext,
    metadata: AuthMetadata
  ): Promise<CustomerUser> {
    const dimensions = avatarDimensions(input.content, input.mimeType);
    if (
      dimensions.width < 128 ||
      dimensions.width > 2048 ||
      dimensions.height < 128 ||
      dimensions.height > 2048
    ) {
      throw new BadRequestException("Avatar dimensions must be between 128×128 and 2048×2048 px.");
    }

    const created = await this.connection.database.transaction(async (transaction) => {
      await transaction
        .delete(customerAvatarFiles)
        .where(eq(customerAvatarFiles.customerId, auth.user.id));
      const inserted = await transaction
        .insert(customerAvatarFiles)
        .values({
          byteSize: input.content.byteLength,
          content: input.content,
          customerId: auth.user.id,
          height: dimensions.height,
          mimeType: input.mimeType,
          originalName: input.fileName,
          width: dimensions.width
        })
        .returning({ publicId: customerAvatarFiles.publicId });
      const avatar = inserted[0];
      if (avatar === undefined) throw new Error("Avatar insert did not return a record.");
      return avatar;
    });

    await this.auditService.append({
      action: "customer.avatar.updated",
      afterState: { ...dimensions, byteSize: input.content.byteLength, mimeType: input.mimeType },
      entityPublicId: created.publicId,
      entityType: "content.customer_avatar_file",
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId,
      ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
    });

    return this.profileUser(auth.user.id);
  }

  async deleteAvatar(auth: CustomerAuthContext, metadata: AuthMetadata): Promise<CustomerUser> {
    const deleted = await this.connection.database
      .delete(customerAvatarFiles)
      .where(eq(customerAvatarFiles.customerId, auth.user.id))
      .returning({ publicId: customerAvatarFiles.publicId });
    if (deleted[0] !== undefined) {
      await this.auditService.append({
        action: "customer.avatar.deleted",
        beforeState: { publicId: deleted[0].publicId },
        entityPublicId: deleted[0].publicId,
        entityType: "content.customer_avatar_file",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
      });
    }
    return this.profileUser(auth.user.id);
  }

  async readAvatar(publicId: string): Promise<{ content: Buffer; mimeType: string }> {
    const rows = await this.connection.database
      .select({ content: customerAvatarFiles.content, mimeType: customerAvatarFiles.mimeType })
      .from(customerAvatarFiles)
      .where(eq(customerAvatarFiles.publicId, publicId))
      .limit(1);
    if (rows[0] === undefined) throw new NotFoundException("Avatar was not found.");
    return rows[0];
  }

  private async profileUser(customerId: bigint): Promise<CustomerUser> {
    const rows = await this.connection.database
      .select({
        avatarPublicId: customerAvatarFiles.publicId,
        displayName: customerAccounts.displayName,
        email: customerAccounts.email,
        publicId: customerAccounts.publicId
      })
      .from(customerAccounts)
      .leftJoin(customerAvatarFiles, eq(customerAvatarFiles.customerId, customerAccounts.id))
      .where(eq(customerAccounts.id, customerId))
      .limit(1);
    if (rows[0] === undefined) throw new UnauthorizedException("Account is unavailable.");
    return this.toUser(rows[0]);
  }

  private toUser(user: {
    avatarPublicId?: string | null;
    displayName: string;
    email: string;
    publicId: string;
  }): CustomerUser {
    return {
      avatarUrl:
        user.avatarPublicId === undefined || user.avatarPublicId === null
          ? null
          : `/media/customer-avatars/${user.avatarPublicId}`,
      displayName: user.displayName,
      email: user.email,
      publicId: user.publicId
    };
  }
}
