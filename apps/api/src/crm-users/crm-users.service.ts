import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { and, desc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type {
  CrmPermissionSummary,
  CrmRoleSummary,
  CrmUserPage,
  CrmUserStatus,
  CrmUserSummary
} from "@bank-scanner/contracts/identity";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  auditLogs,
  authSessions,
  crmUserRoles,
  crmUsers,
  permissions,
  rolePermissions,
  roles
} from "@bank-scanner/database/schema";
import { hashPassword } from "@bank-scanner/database/security/password";

import type { CrmAuthContext } from "../auth/auth.types.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import type {
  RoleMutationInput,
  UserCreateInput,
  UserListQuery,
  UserPatchInput
} from "./crm-users.input.js";

interface MutationMetadata {
  ipAddress: string;
  requestId: string;
  userAgent?: string | undefined;
}

type UserRow = typeof crmUsers.$inferSelect;

function isUniqueViolation(error: unknown): boolean {
  let current = error;
  for (let depth = 0; depth < 4; depth += 1) {
    if (typeof current !== "object" || current === null) return false;
    if ("code" in current && current.code === "23505") return true;
    current = "cause" in current ? current.cause : undefined;
  }
  return false;
}

function encodeCursor(row: UserRow): string {
  return Buffer.from(
    JSON.stringify({ publicId: row.publicId, updatedAt: row.updatedAt.toISOString() })
  ).toString("base64url");
}

@Injectable()
export class CrmUsersService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection
  ) {}

  async list(query: UserListQuery): Promise<CrmUserPage> {
    const conditions: SQL[] = [];
    if (query.status === undefined) {
      conditions.push(isNull(crmUsers.archivedAt));
    } else {
      conditions.push(eq(crmUsers.status, query.status));
      if (query.status !== "archived") {
        conditions.push(isNull(crmUsers.archivedAt));
      }
    }
    if (query.cursor !== undefined) {
      conditions.push(
        or(
          lt(crmUsers.updatedAt, query.cursor.updatedAt),
          and(
            eq(crmUsers.updatedAt, query.cursor.updatedAt),
            lt(crmUsers.publicId, query.cursor.publicId)
          )
        )!
      );
    }
    const rows = await this.connection.database
      .select()
      .from(crmUsers)
      .where(and(...conditions))
      .orderBy(desc(crmUsers.updatedAt), desc(crmUsers.publicId))
      .limit(query.limit + 1);
    const visible = rows.slice(0, query.limit);
    const roleMap = await this.loadUserRoles(visible.map((row) => row.id));
    const last = visible.at(-1);
    return {
      items: visible.map((row) => this.userView(row, roleMap.get(row.id) ?? [])),
      nextCursor: rows.length > query.limit && last !== undefined ? encodeCursor(last) : null
    };
  }

  async get(publicId: string): Promise<CrmUserSummary> {
    const row = await this.requireUser(publicId);
    const roleMap = await this.loadUserRoles([row.id]);
    return this.userView(row, roleMap.get(row.id) ?? []);
  }

  async listRoles(): Promise<CrmRoleSummary[]> {
    const rows = await this.connection.database
      .select({
        code: roles.code,
        description: roles.description,
        name: roles.name,
        permission: permissions.code
      })
      .from(roles)
      .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .leftJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .orderBy(roles.name, permissions.code);
    const roleMap = new Map<string, CrmRoleSummary>();
    for (const row of rows) {
      const existing = roleMap.get(row.code) ?? {
        assignable: row.code !== "investment_advisor",
        code: row.code,
        description: row.description,
        name: row.name,
        permissions: [],
        restrictionReason:
          row.code === "investment_advisor"
            ? "Недоступно до прохождения юридического release gate."
            : null
      };
      if (row.permission !== null) {
        existing.permissions.push(row.permission);
      }
      roleMap.set(row.code, existing);
    }
    return [...roleMap.values()];
  }

  async listPermissions(): Promise<CrmPermissionSummary[]> {
    const rows = await this.connection.database
      .select({
        code: permissions.code,
        description: permissions.description,
        name: permissions.name
      })
      .from(permissions)
      .orderBy(permissions.code);
    return rows.map((row) => ({
      ...row,
      assignable: row.code !== "advisory.recommendation.author",
      restrictionReason:
        row.code === "advisory.recommendation.author"
          ? "Недоступно до прохождения юридического release gate."
          : null
    }));
  }

  async create(
    input: UserCreateInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmUserSummary> {
    const selectedRoles =
      "roleCodes" in input ? await this.requireAssignableRoles(input.roleCodes) : null;
    const customRoleDefinition =
      "permissionCodes" in input
        ? {
            name: input.roleName,
            permissions: await this.requirePermissions(input.permissionCodes)
          }
        : null;
    const passwordHash = await hashPassword(input.password);
    try {
      const created = await this.connection.database.transaction(async (transaction) => {
        const rows = await transaction
          .insert(crmUsers)
          .values({
            createdBy: auth.user.id,
            displayName: input.displayName,
            email: input.email,
            passwordHash,
            updatedBy: auth.user.id
          })
          .returning();
        const row = rows[0];
        if (row === undefined) {
          throw new Error("CRM user insert did not return a record.");
        }
        let assignedRoles: Array<{ code: string; id: bigint; name: string }>;
        if (selectedRoles !== null) {
          assignedRoles = selectedRoles;
        } else {
          if (customRoleDefinition === null) {
            throw new Error("Custom CRM role details are missing.");
          }
          const customCode = `custom_${row.publicId.replaceAll("-", "")}`;
          const roleRows = await transaction
            .insert(roles)
            .values({
              code: customCode,
              description: "Пользовательская роль сотрудника",
              isSystem: false,
              name: customRoleDefinition.name
            })
            .returning({ code: roles.code, id: roles.id, name: roles.name });
          const createdRole = roleRows[0];
          if (createdRole === undefined) {
            throw new Error("Custom CRM role insert did not return a record.");
          }
          await transaction.insert(rolePermissions).values(
            customRoleDefinition.permissions.map((permission) => ({
              permissionId: permission.id,
              roleId: createdRole.id
            }))
          );
          assignedRoles = [createdRole];
        }
        await transaction.insert(crmUserRoles).values(
          assignedRoles.map((role) => ({
            grantedBy: auth.user.id,
            roleId: role.id,
            userId: row.id
          }))
        );
        await transaction.insert(auditLogs).values({
          action: "identity.user.created",
          actorUserId: auth.user.id,
          afterState:
            "roleCodes" in input
              ? { roleCodes: input.roleCodes, status: "active" }
              : {
                  permissionCodes: input.permissionCodes,
                  roleCodes: assignedRoles.map((role) => role.code),
                  roleName: input.roleName,
                  status: "active"
                },
          entityId: row.id,
          entityPublicId: row.publicId,
          entityType: "identity.crm_user",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });
        return { assignedRoles, row };
      });
      return this.userView(
        created.row,
        created.assignedRoles.map((role) => ({ code: role.code, name: role.name }))
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException("An active CRM user already uses this email address.");
      }
      throw error;
    }
  }

  async update(
    publicId: string,
    input: UserPatchInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmUserSummary> {
    const before = await this.requireUser(publicId);
    if (before.archivedAt !== null) {
      throw new ConflictException("An archived CRM user cannot be changed.");
    }
    if (before.id === auth.user.id && input.status === "blocked") {
      throw new ForbiddenException("You cannot block your own CRM account.");
    }
    if (input.status === "blocked" && (await this.hasRole(before.id, "administrator"))) {
      await this.assertAnotherActiveAdministrator(before.id);
    }
    try {
      const updated = await this.connection.database.transaction(async (transaction) => {
        const rows = await transaction
          .update(crmUsers)
          .set({
            ...(input.displayName === undefined ? {} : { displayName: input.displayName }),
            ...(input.email === undefined ? {} : { email: input.email }),
            ...(input.status === undefined ? {} : { status: input.status }),
            revision: sql`${crmUsers.revision} + 1`,
            updatedAt: new Date(),
            updatedBy: auth.user.id
          })
          .where(
            and(
              eq(crmUsers.publicId, publicId),
              eq(crmUsers.revision, input.revision),
              isNull(crmUsers.archivedAt)
            )
          )
          .returning();
        const row = rows[0];
        if (row === undefined) {
          return undefined;
        }
        if (input.status === "blocked") {
          await transaction
            .update(authSessions)
            .set({ revokedAt: new Date() })
            .where(and(eq(authSessions.userId, row.id), isNull(authSessions.revokedAt)));
        }
        await transaction.insert(auditLogs).values({
          action: "identity.user.updated",
          actorUserId: auth.user.id,
          afterState: { status: row.status },
          beforeState: { status: before.status },
          entityId: row.id,
          entityPublicId: row.publicId,
          entityType: "identity.crm_user",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });
        return row;
      });
      if (updated === undefined) {
        throw new ConflictException("The CRM user was changed by another administrator.");
      }
      const roleMap = await this.loadUserRoles([updated.id]);
      return this.userView(updated, roleMap.get(updated.id) ?? []);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException("An active CRM user already uses this email address.");
      }
      throw error;
    }
  }

  async archive(
    publicId: string,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmUserSummary> {
    const before = await this.requireUser(publicId);
    if (before.id === auth.user.id) {
      throw new ForbiddenException("You cannot archive your own CRM account.");
    }
    if (before.archivedAt !== null) {
      throw new ConflictException("The CRM user is already archived.");
    }
    if (await this.hasRole(before.id, "administrator")) {
      await this.assertAnotherActiveAdministrator(before.id);
    }
    const now = new Date();
    const updated = await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .update(crmUsers)
        .set({
          archivedAt: now,
          revision: sql`${crmUsers.revision} + 1`,
          status: "archived",
          updatedAt: now,
          updatedBy: auth.user.id
        })
        .where(
          and(
            eq(crmUsers.publicId, publicId),
            eq(crmUsers.revision, revision),
            isNull(crmUsers.archivedAt)
          )
        )
        .returning();
      const row = rows[0];
      if (row === undefined) {
        return undefined;
      }
      await transaction
        .update(authSessions)
        .set({ revokedAt: now })
        .where(and(eq(authSessions.userId, row.id), isNull(authSessions.revokedAt)));
      await transaction.insert(auditLogs).values({
        action: "identity.user.archived",
        actorUserId: auth.user.id,
        afterState: { status: "archived" },
        beforeState: { status: before.status },
        entityId: row.id,
        entityPublicId: row.publicId,
        entityType: "identity.crm_user",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      return row;
    });
    if (updated === undefined) {
      throw new ConflictException("The CRM user was changed by another administrator.");
    }
    const roleMap = await this.loadUserRoles([updated.id]);
    return this.userView(updated, roleMap.get(updated.id) ?? []);
  }

  async delete(
    publicId: string,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<void> {
    const before = await this.requireUser(publicId);
    if (before.id === auth.user.id) {
      throw new ForbiddenException("You cannot delete your own CRM account.");
    }
    if (before.revision !== revision) {
      throw new ConflictException("The CRM user was changed by another administrator.");
    }
    if (await this.hasRole(before.id, "administrator")) {
      await this.assertAnotherActiveAdministrator(before.id);
    }
    const roleMap = await this.loadUserRoles([before.id]);
    const privateRoleCode = `custom_${before.publicId.replaceAll("-", "")}`;
    await this.connection.database.transaction(async (transaction) => {
      await transaction.insert(auditLogs).values({
        action: "identity.user.deleted",
        actorUserId: auth.user.id,
        beforeState: this.userView(before, roleMap.get(before.id) ?? []),
        entityId: before.id,
        entityPublicId: before.publicId,
        entityType: "identity.crm_user",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      const deleted = await transaction
        .delete(crmUsers)
        .where(and(eq(crmUsers.id, before.id), eq(crmUsers.revision, revision)))
        .returning({ id: crmUsers.id });
      if (deleted[0] === undefined) {
        throw new ConflictException("The CRM user was changed by another administrator.");
      }
      await transaction
        .delete(roles)
        .where(and(eq(roles.code, privateRoleCode), eq(roles.isSystem, false)));
    });
  }

  async addRole(
    publicId: string,
    input: RoleMutationInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmUserSummary> {
    const user = await this.requireActiveRecord(publicId);
    const selected = await this.requireAssignableRoles([input.roleCode]);
    const role = selected[0]!;
    try {
      const updated = await this.connection.database.transaction(async (transaction) => {
        const rows = await transaction
          .update(crmUsers)
          .set({
            revision: sql`${crmUsers.revision} + 1`,
            updatedAt: new Date(),
            updatedBy: auth.user.id
          })
          .where(and(eq(crmUsers.id, user.id), eq(crmUsers.revision, input.revision)))
          .returning();
        const row = rows[0];
        if (row === undefined) {
          throw new ConflictException("The CRM user was changed by another administrator.");
        }
        await transaction.insert(crmUserRoles).values({
          grantedBy: auth.user.id,
          roleId: role.id,
          userId: user.id
        });
        await transaction.insert(auditLogs).values({
          action: "identity.user.role_added",
          actorUserId: auth.user.id,
          afterState: { roleCode: role.code },
          entityId: row.id,
          entityPublicId: row.publicId,
          entityType: "identity.crm_user",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });
        return row;
      });
      return this.get(updated.publicId);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException("The CRM user already has this role.");
      }
      throw error;
    }
  }

  async removeRole(
    publicId: string,
    input: RoleMutationInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmUserSummary> {
    const user = await this.requireActiveRecord(publicId);
    const roleRows = await this.connection.database
      .select({ id: roles.id })
      .from(roles)
      .innerJoin(
        crmUserRoles,
        and(eq(crmUserRoles.roleId, roles.id), eq(crmUserRoles.userId, user.id))
      )
      .where(eq(roles.code, input.roleCode))
      .limit(1);
    const role = roleRows[0];
    if (role === undefined) {
      throw new NotFoundException("The CRM user does not have this role.");
    }
    if (user.id === auth.user.id && input.roleCode === "administrator") {
      throw new ForbiddenException("You cannot remove your own administrator role.");
    }
    if (input.roleCode === "administrator") {
      await this.assertAnotherActiveAdministrator(user.id);
    }
    const roleCountRows = await this.connection.database
      .select({ count: sql<number>`count(*)::int` })
      .from(crmUserRoles)
      .where(eq(crmUserRoles.userId, user.id));
    if ((roleCountRows[0]?.count ?? 0) <= 1) {
      throw new ConflictException("A CRM user must keep at least one role.");
    }
    const updated = await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .update(crmUsers)
        .set({
          revision: sql`${crmUsers.revision} + 1`,
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(and(eq(crmUsers.id, user.id), eq(crmUsers.revision, input.revision)))
        .returning();
      const row = rows[0];
      if (row === undefined) {
        throw new ConflictException("The CRM user was changed by another administrator.");
      }
      const deleted = await transaction
        .delete(crmUserRoles)
        .where(and(eq(crmUserRoles.userId, user.id), eq(crmUserRoles.roleId, role.id)))
        .returning({ userId: crmUserRoles.userId });
      if (deleted[0] === undefined) {
        throw new ConflictException("The CRM user role was changed by another administrator.");
      }
      await transaction.insert(auditLogs).values({
        action: "identity.user.role_removed",
        actorUserId: auth.user.id,
        afterState: { roleCode: input.roleCode },
        entityId: row.id,
        entityPublicId: row.publicId,
        entityType: "identity.crm_user",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      return row;
    });
    return this.get(updated.publicId);
  }

  private async requireUser(publicId: string): Promise<UserRow> {
    const rows = await this.connection.database
      .select()
      .from(crmUsers)
      .where(eq(crmUsers.publicId, publicId))
      .limit(1);
    if (rows[0] === undefined) {
      throw new NotFoundException("CRM user was not found.");
    }
    return rows[0];
  }

  private async requireActiveRecord(publicId: string): Promise<UserRow> {
    const row = await this.requireUser(publicId);
    if (row.archivedAt !== null) {
      throw new ConflictException("An archived CRM user cannot be changed.");
    }
    return row;
  }

  private async requireAssignableRoles(
    codes: string[]
  ): Promise<Array<{ code: string; id: bigint; name: string }>> {
    if (codes.includes("investment_advisor")) {
      throw new ConflictException(
        "The investment-advisor role is disabled until the legal release gate is complete."
      );
    }
    const rows = await this.connection.database
      .select({ code: roles.code, id: roles.id, name: roles.name })
      .from(roles)
      .where(inArray(roles.code, codes));
    if (rows.length !== codes.length) {
      throw new NotFoundException("One or more CRM roles were not found.");
    }
    return rows;
  }

  private async requirePermissions(codes: string[]): Promise<Array<{ code: string; id: bigint }>> {
    if (codes.includes("advisory.recommendation.author")) {
      throw new ConflictException(
        "The investment-advisor permission is disabled until the legal release gate is complete."
      );
    }
    const rows = await this.connection.database
      .select({ code: permissions.code, id: permissions.id })
      .from(permissions)
      .where(inArray(permissions.code, codes));
    if (rows.length !== codes.length) {
      throw new NotFoundException("One or more CRM permissions were not found.");
    }
    return rows;
  }

  private async hasRole(userId: bigint, code: string): Promise<boolean> {
    const rows = await this.connection.database
      .select({ userId: crmUserRoles.userId })
      .from(crmUserRoles)
      .innerJoin(roles, eq(roles.id, crmUserRoles.roleId))
      .where(and(eq(crmUserRoles.userId, userId), eq(roles.code, code)))
      .limit(1);
    return rows[0] !== undefined;
  }

  private async assertAnotherActiveAdministrator(excludedUserId: bigint): Promise<void> {
    const rows = await this.connection.database
      .select({ count: sql<number>`count(*)::int` })
      .from(crmUserRoles)
      .innerJoin(roles, eq(roles.id, crmUserRoles.roleId))
      .innerJoin(crmUsers, eq(crmUsers.id, crmUserRoles.userId))
      .where(
        and(
          eq(roles.code, "administrator"),
          eq(crmUsers.status, "active"),
          isNull(crmUsers.archivedAt),
          ne(crmUsers.id, excludedUserId)
        )
      );
    if ((rows[0]?.count ?? 0) < 1) {
      throw new ConflictException("The system must keep at least one other active administrator.");
    }
  }

  private async loadUserRoles(
    userIds: bigint[]
  ): Promise<Map<bigint, Array<{ code: string; name: string }>>> {
    if (userIds.length === 0) {
      return new Map();
    }
    const rows = await this.connection.database
      .select({ code: roles.code, name: roles.name, userId: crmUserRoles.userId })
      .from(crmUserRoles)
      .innerJoin(roles, eq(roles.id, crmUserRoles.roleId))
      .where(inArray(crmUserRoles.userId, userIds))
      .orderBy(roles.name);
    const result = new Map<bigint, Array<{ code: string; name: string }>>();
    for (const row of rows) {
      const current = result.get(row.userId) ?? [];
      current.push({ code: row.code, name: row.name });
      result.set(row.userId, current);
    }
    return result;
  }

  private userView(row: UserRow, userRoles: Array<{ code: string; name: string }>): CrmUserSummary {
    return {
      displayName: row.displayName,
      email: row.email,
      lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
      publicId: row.publicId,
      revision: row.revision.toString(),
      roles: userRoles,
      status: row.status as CrmUserStatus,
      updatedAt: row.updatedAt.toISOString()
    };
  }
}
