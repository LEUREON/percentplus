import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type {
  ConsultationAssignee,
  ConsultationAssigneeOption,
  ConsultationActivityType,
  ConsultationKind,
  ConsultationStatus,
  ConsultationTopic,
  CrmConsultationActivity,
  CrmConsultationComment,
  CrmConsultationDetail,
  CrmConsultationListItem,
  CrmConsultationPage,
  RevealedConsultationContact
} from "@bank-scanner/contracts/consultations";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  auditLogs,
  consentRecords,
  consultationComments,
  consultationRequests,
  consultationRequestTopics,
  crmUserRoles,
  crmUsers,
  depositOffers,
  permissions,
  rolePermissions,
  roles
} from "@bank-scanner/database/schema";

import type { CrmAuthContext } from "../auth/auth.types.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import type {
  AssignInput,
  ConsultationListQuery,
  RevisionInput,
  StatusInput
} from "./consultations.input.js";
import {
  encodeConsultationCursor,
  maskEmail,
  maskName,
  maskPhone
} from "./consultation-security.js";
import type { PublicRequestMetadata } from "./public-consultations.service.js";

type RequestRow = typeof consultationRequests.$inferSelect;

const consultationStatuses = new Set<ConsultationStatus>([
  "assigned",
  "completed",
  "contacted",
  "declined",
  "new",
  "scheduled",
  "spam"
]);

const activityTypes: Record<string, ConsultationActivityType | undefined> = {
  "consultation.contact.revealed": "contact_revealed",
  "consultation.request.anonymized": "anonymized",
  "consultation.request.assigned": "assigned",
  "consultation.request.closed": "closed",
  "consultation.request.created": "created",
  "consultation.request.status_changed": "status_changed",
  "fixture.consultation.created": "created"
};

function activityState(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function activityStatus(value: unknown): ConsultationStatus | null {
  return typeof value === "string" && consultationStatuses.has(value as ConsultationStatus)
    ? (value as ConsultationStatus)
    : null;
}

const transitions: Record<ConsultationStatus, ConsultationStatus[]> = {
  assigned: ["completed", "contacted", "declined", "new", "spam"],
  completed: ["assigned", "declined", "new"],
  contacted: ["assigned", "completed", "declined", "new", "scheduled", "spam"],
  declined: ["assigned", "new"],
  new: ["assigned", "declined"],
  scheduled: ["assigned", "completed", "declined", "new", "spam"],
  spam: ["assigned", "declined", "new"]
};

@Injectable()
export class CrmConsultationsService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection
  ) {}

  async list(auth: CrmAuthContext, query: ConsultationListQuery): Promise<CrmConsultationPage> {
    const conditions: SQL[] = [];
    if (query.archived !== undefined) {
      conditions.push(query.archived ? isNotNull(consultationRequests.archivedAt) : isNull(consultationRequests.archivedAt));
    }
    if (query.status !== undefined) {
      conditions.push(eq(consultationRequests.status, query.status));
    }
    if (query.kind !== undefined) {
      conditions.push(eq(consultationRequests.requestKind, query.kind));
    }
    if (!this.canReadAll(auth)) {
      conditions.push(eq(consultationRequests.assignedTo, auth.user.id));
    }
    if (query.cursor !== undefined) {
      const cursor = query.cursor;
      conditions.push(
        or(
          lt(consultationRequests.createdAt, cursor.createdAt),
          and(
            eq(consultationRequests.createdAt, cursor.createdAt),
            lt(consultationRequests.publicId, cursor.publicId)
          )
        )!
      );
    }

    const rows = await this.connection.database
      .select()
      .from(consultationRequests)
      .where(conditions.length === 0 ? undefined : and(...conditions))
      .orderBy(desc(consultationRequests.createdAt), desc(consultationRequests.publicId))
      .limit(query.limit + 1);
    const visibleRows = rows.slice(0, query.limit);
    const context = await this.loadViewContext(visibleRows);
    const items = visibleRows.map((row) => this.listView(row, context));
    const last = visibleRows.at(-1);

    return {
      items,
      nextCursor:
        rows.length > query.limit && last !== undefined
          ? encodeConsultationCursor(last.createdAt, last.publicId)
          : null
    };
  }

  async get(publicId: string, auth: CrmAuthContext): Promise<CrmConsultationDetail> {
    const row = await this.requireRequest(publicId);
    this.assertReadable(row, auth);
    return this.detailView(row);
  }

  async listAssignees(auth: CrmAuthContext): Promise<ConsultationAssigneeOption[]> {
    const conditions = [
      eq(crmUsers.status, "active"),
      isNull(crmUsers.archivedAt),
      eq(permissions.code, "consultations.manage")
    ];
    if (!auth.roles.includes("administrator")) {
      conditions.push(eq(crmUsers.id, auth.user.id));
    }
    const rows = await this.connection.database
      .select({
        displayName: crmUsers.displayName,
        publicId: crmUsers.publicId,
        roleCode: roles.code
      })
      .from(crmUsers)
      .innerJoin(crmUserRoles, eq(crmUserRoles.userId, crmUsers.id))
      .innerJoin(roles, eq(roles.id, crmUserRoles.roleId))
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(and(...conditions))
      .orderBy(asc(crmUsers.displayName), asc(roles.code));
    const result = new Map<string, ConsultationAssigneeOption>();
    for (const row of rows) {
      const current = result.get(row.publicId) ?? {
        displayName: row.displayName,
        publicId: row.publicId,
        requestNumber: String(row.id).padStart(4, "0"),
        roleCodes: []
      };
      current.roleCodes.push(row.roleCode);
      result.set(row.publicId, current);
    }
    return [...result.values()];
  }

  async assign(
    publicId: string,
    input: AssignInput,
    auth: CrmAuthContext,
    metadata: PublicRequestMetadata
  ): Promise<CrmConsultationDetail> {
    const before = await this.requireRequest(publicId);
    if (!auth.roles.includes("administrator")) {
      if (input.assigneePublicId !== auth.user.publicId || before.assignedTo !== null) {
        throw new ForbiddenException("Only an administrator can assign a request to another user.");
      }
    }
    this.assertNotAnonymized(before);
    if (["completed", "declined", "spam"].includes(before.status)) {
      throw new ConflictException("A closed consultation request cannot be reassigned.");
    }

    const assigneeRows = await this.connection.database
      .select({ id: crmUsers.id, publicId: crmUsers.publicId })
      .from(crmUsers)
      .innerJoin(crmUserRoles, eq(crmUserRoles.userId, crmUsers.id))
      .innerJoin(roles, eq(roles.id, crmUserRoles.roleId))
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(
        and(
          eq(crmUsers.publicId, input.assigneePublicId),
          eq(crmUsers.status, "active"),
          isNull(crmUsers.archivedAt),
          eq(permissions.code, "consultations.manage")
        )
      )
      .limit(1);
    const assignee = assigneeRows[0];
    if (assignee === undefined) {
      throw new NotFoundException("An active consultant with this identifier was not found.");
    }

    const updated = await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .update(consultationRequests)
        .set({
          assignedAt: new Date(),
          assignedBy: auth.user.id,
          assignedTo: assignee.id,
          revision: sql`${consultationRequests.revision} + 1`,
          status: before.status === "new" ? "assigned" : before.status,
          updatedAt: new Date()
        })
        .where(
          and(
            eq(consultationRequests.publicId, publicId),
            eq(consultationRequests.revision, input.revision),
            isNull(consultationRequests.anonymizedAt)
          )
        )
        .returning();
      const row = rows[0];
      if (row !== undefined) {
        await transaction.insert(auditLogs).values({
          action: "consultation.request.assigned",
          actorUserId: auth.user.id,
          afterState: { assigneePublicId: input.assigneePublicId, status: row.status },
          beforeState: { status: before.status },
          entityId: row.id,
          entityPublicId: row.publicId,
          entityType: "consultation.request",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });
      }
      return row;
    });
    if (updated === undefined) {
      throw new ConflictException("The request was changed by another user. Reload and try again.");
    }
    return this.detailView(updated);
  }

  
  async updateFlags(
    publicId: string,
    input: { flags: string[], revision: number },
    auth: CrmAuthContext
  ): Promise<CrmConsultationDetail> {
    const before = await this.requireRequest(publicId);
    this.assertManageable(before, auth);
    this.assertNotAnonymized(before);
    
    const [updated] = await this.connection.database
      .update(consultationRequests)
      .set({
        flags: input.flags,
        revision: sql`${consultationRequests.revision} + 1`,
        updatedAt: sql`now()`
      })
      .where(
        and(
          eq(consultationRequests.publicId, publicId),
          eq(consultationRequests.revision, input.revision)
        )
      )
      .returning();

    if (updated === undefined) {
      throw new ConflictException("The request was changed by another user. Reload and try again.");
    }
    return this.detailView(updated);
  }

  async updateStatus(
    publicId: string,
    input: StatusInput,
    auth: CrmAuthContext,
    metadata: PublicRequestMetadata
  ): Promise<CrmConsultationDetail> {
    const before = await this.requireRequest(publicId);
    this.assertManageable(before, auth);
    this.assertNotAnonymized(before);
    const beforeStatus = before.status as ConsultationStatus;
    if (input.status === "assigned" && before.assignedTo === null) {
      throw new ConflictException("An in-progress request must have an assigned consultant.");
    }
    if (!(transitions[beforeStatus] ?? []).includes(input.status)) {
      throw new ConflictException(
        `Status transition from ${beforeStatus} to ${input.status} is not allowed.`
      );
    }
    const terminal = ["completed", "declined", "spam"].includes(input.status);
    const updated = await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .update(consultationRequests)
        .set({
          closedAt: terminal ? new Date() : null,
          nextContactAt: input.status === "scheduled" ? input.nextContactAt : null,
          revision: sql`${consultationRequests.revision} + 1`,
          status: input.status,
          updatedAt: new Date()
        })
        .where(
          and(
            eq(consultationRequests.publicId, publicId),
            eq(consultationRequests.revision, input.revision),
            isNull(consultationRequests.anonymizedAt)
          )
        )
        .returning();
      const row = rows[0];
      if (row !== undefined) {
        await transaction.insert(auditLogs).values({
          action: terminal ? "consultation.request.closed" : "consultation.request.status_changed",
          actorUserId: auth.user.id,
          afterState: {
            nextContactAt: row.nextContactAt?.toISOString() ?? null,
            status: row.status
          },
          beforeState: { status: before.status },
          entityId: row.id,
          entityPublicId: row.publicId,
          entityType: "consultation.request",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });
      }
      return row;
    });
    if (updated === undefined) {
      throw new ConflictException("The request was changed by another user. Reload and try again.");
    }
    return this.detailView(updated);
  }

  async addComment(
    publicId: string,
    body: string,
    auth: CrmAuthContext,
    metadata: PublicRequestMetadata
  ): Promise<CrmConsultationComment> {
    const request = await this.requireRequest(publicId);
    this.assertManageable(request, auth);
    this.assertNotAnonymized(request);
    const created = await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .insert(consultationComments)
        .values({ authorUserId: auth.user.id, body, consultationRequestId: request.id })
        .returning();
      const row = rows[0];
      if (row === undefined) {
        throw new Error("Comment insert did not return a record.");
      }
      await transaction.insert(auditLogs).values({
        action: "consultation.comment.created",
        actorUserId: auth.user.id,
        afterState: { hasBody: true },
        entityId: row.id,
        entityPublicId: row.publicId,
        entityType: "consultation.comment",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      return row;
    });
    return {
      anonymizedAt: null,
      author: { displayName: auth.user.displayName, publicId: auth.user.publicId },
      body: created.body,
      createdAt: created.createdAt.toISOString(),
      publicId: created.publicId
    };
  }

  async revealContact(
    publicId: string,
    auth: CrmAuthContext,
    metadata: PublicRequestMetadata
  ): Promise<RevealedConsultationContact> {
    const row = await this.requireRequest(publicId);
    this.assertManageable(row, auth);
    this.assertNotAnonymized(row);
    if (row.name === null || row.phone === null) {
      throw new GoneException("Contact data has already been anonymized.");
    }
    await this.connection.database.insert(auditLogs).values({
      action: "consultation.contact.revealed",
      actorUserId: auth.user.id,
      afterState: { fields: ["name", "phone", "email"] },
      entityId: row.id,
      entityPublicId: row.publicId,
      entityType: "consultation.request",
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId,
      userAgent: metadata.userAgent
    });
    return {
      email: row.email,
      name: row.name,
      phone: row.phone,
      preferredContactMethod: row.preferredContactMethod as "email" | "phone",
      preferredContactTime: row.preferredContactTime
    };
  }

  async anonymize(
    publicId: string,
    input: RevisionInput,
    auth: CrmAuthContext,
    metadata: PublicRequestMetadata
  ): Promise<CrmConsultationDetail> {
    if (!auth.roles.includes("administrator")) {
      throw new ForbiddenException("Only an administrator can anonymize consultation requests.");
    }
    const before = await this.requireRequest(publicId);
    this.assertNotAnonymized(before);
    if (!["completed", "declined", "spam"].includes(before.status)) {
      throw new ConflictException("Only a closed consultation request can be anonymized.");
    }
    const now = new Date();
    const updated = await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .update(consultationRequests)
        .set({
          anonymizedAt: now,
          anonymizedBy: auth.user.id,
          comment: null,
          currencyCode: null,
          desiredAmount: null,
          desiredTermDays: null,
          email: null,
          name: null,
          nextContactAt: null,
          phone: null,
          phoneSearchHash: null,
          preferredContactTime: null,
          regionCode: null,
          revision: sql`${consultationRequests.revision} + 1`,
          updatedAt: now,
          utmCampaign: null,
          utmContent: null,
          utmMedium: null,
          utmSource: null,
          utmTerm: null
        })
        .where(
          and(
            eq(consultationRequests.publicId, publicId),
            eq(consultationRequests.revision, input.revision),
            isNull(consultationRequests.anonymizedAt)
          )
        )
        .returning();
      const row = rows[0];
      if (row === undefined) {
        return undefined;
      }
      await transaction
        .update(consultationComments)
        .set({ anonymizedAt: now, body: null })
        .where(eq(consultationComments.consultationRequestId, row.id));
      await transaction.insert(auditLogs).values({
        action: "consultation.request.anonymized",
        actorUserId: auth.user.id,
        afterState: { anonymized: true, status: row.status },
        beforeState: { anonymized: false, status: before.status },
        entityId: row.id,
        entityPublicId: row.publicId,
        entityType: "consultation.request",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      return row;
    });
    if (updated === undefined) {
      throw new ConflictException("The request was changed by another user. Reload and try again.");
    }
    return this.detailView(updated);
  }


  async archive(
    publicId: string,
    input: RevisionInput,
    auth: CrmAuthContext,
    metadata: PublicRequestMetadata
  ): Promise<CrmConsultationDetail> {
    const row = await this.requireRequest(publicId);
    this.assertManageable(row, auth);
    this.assertNotAnonymized(row);
    if (row.archivedAt !== null) {
      return this.detailView(row);
    }
    const updated = await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .update(consultationRequests)
        .set({
          archivedAt: new Date(),
          revision: sql`${consultationRequests.revision} + 1`,
          updatedAt: new Date()
        })
        .where(
          and(
            eq(consultationRequests.publicId, publicId),
            eq(consultationRequests.revision, input.revision)
          )
        )
        .returning();
      const updatedRow = rows[0];
      if (updatedRow === undefined) return undefined;
      await transaction.insert(auditLogs).values({
        action: "consultation.request.updated",
        actorUserId: auth.user.id,
        afterState: { archivedAt: updatedRow.archivedAt },
        beforeState: { archivedAt: row.archivedAt },
        entityId: row.id,
        entityPublicId: row.publicId,
        entityType: "consultation.request",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      return updatedRow;
    });
    if (updated === undefined) {
      throw new ConflictException("The request was changed by another user. Reload and try again.");
    }
    return this.detailView(updated);
  }

  async delete(
    publicId: string,
    input: RevisionInput,
    auth: CrmAuthContext,
    metadata: PublicRequestMetadata
  ): Promise<void> {
    if (!auth.roles.includes("administrator")) {
      throw new ForbiddenException("Only an administrator can delete consultation requests.");
    }
    const row = await this.requireRequest(publicId);
    await this.connection.database.transaction(async (transaction) => {
      await transaction.insert(auditLogs).values({
        action: "consultation.request.deleted",
        actorUserId: auth.user.id,
        afterState: { deleted: true },
        beforeState: { status: row.status },
        entityId: row.id,
        entityPublicId: row.publicId,
        entityType: "consultation.request",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      await transaction
        .delete(consentRecords)
        .where(eq(consentRecords.consultationRequestId, row.id));
      await transaction
        .delete(consultationComments)
        .where(eq(consultationComments.consultationRequestId, row.id));
      await transaction
        .delete(consultationRequestTopics)
        .where(eq(consultationRequestTopics.consultationRequestId, row.id));
      const deleted = await transaction
        .delete(consultationRequests)
        .where(
          and(
            eq(consultationRequests.publicId, publicId),
            eq(consultationRequests.revision, input.revision)
          )
        )
        .returning({ id: consultationRequests.id });
      if (deleted.length === 0) {
        throw new ConflictException(
          "The request was changed by another user. Reload and try again."
        );
      }
    });
  }

  private async requireRequest(publicId: string): Promise<RequestRow> {
    const rows = await this.connection.database
      .select()
      .from(consultationRequests)
      .where(eq(consultationRequests.publicId, publicId))
      .limit(1);
    if (rows[0] === undefined) {
      throw new NotFoundException("Consultation request was not found.");
    }
    return rows[0];
  }

  private canReadAll(auth: CrmAuthContext): boolean {
    return auth.roles.some((role) => role === "administrator" || role === "compliance");
  }

  private assertReadable(row: RequestRow, auth: CrmAuthContext): void {
    if (!this.canReadAll(auth) && row.assignedTo !== auth.user.id) {
      throw new ForbiddenException("The consultation request is not assigned to this user.");
    }
  }

  private assertManageable(row: RequestRow, auth: CrmAuthContext): void {
    if (!auth.roles.includes("administrator") && row.assignedTo !== auth.user.id) {
      throw new ForbiddenException("The consultation request is not assigned to this user.");
    }
  }

  private assertNotAnonymized(row: RequestRow): void {
    if (row.anonymizedAt !== null) {
      throw new GoneException("The consultation request has already been anonymized.");
    }
  }

  private async loadViewContext(rows: RequestRow[]): Promise<{
    assignees: Map<bigint, ConsultationAssignee>;
    topics: Map<bigint, ConsultationTopic[]>;
  }> {
    const ids = rows.map((row) => row.id);
    const assigneeIds = rows.flatMap((row) => (row.assignedTo === null ? [] : [row.assignedTo]));
    const topicRows =
      ids.length === 0
        ? []
        : await this.connection.database
            .select()
            .from(consultationRequestTopics)
            .where(inArray(consultationRequestTopics.consultationRequestId, ids));
    const assigneeRows =
      assigneeIds.length === 0
        ? []
        : await this.connection.database
            .select({
              displayName: crmUsers.displayName,
              id: crmUsers.id,
              publicId: crmUsers.publicId
            })
            .from(crmUsers)
            .where(inArray(crmUsers.id, assigneeIds));
    const topicMap = new Map<bigint, ConsultationTopic[]>();
    for (const topic of topicRows) {
      const current = topicMap.get(topic.consultationRequestId) ?? [];
      current.push(topic.topicCode as ConsultationTopic);
      topicMap.set(topic.consultationRequestId, current);
    }
    return {
      assignees: new Map(
        assigneeRows.map((user) => [
          user.id,
          { displayName: user.displayName, publicId: user.publicId }
        ])
      ),
      topics: topicMap
    };
  }

  private listView(
    row: RequestRow,
    context: {
      assignees: Map<bigint, ConsultationAssignee>;
      topics: Map<bigint, ConsultationTopic[]>;
    }
  ): CrmConsultationListItem {
    return {
      anonymizedAt: row.anonymizedAt?.toISOString() ?? null,
      archivedAt: row.archivedAt?.toISOString() ?? null,
      assignedTo: row.assignedTo === null ? null : (context.assignees.get(row.assignedTo) ?? null),
      contact: {
        email: maskEmail(row.email),
        name: maskName(row.name),
        phone: maskPhone(row.phone)
      },
      createdAt: row.createdAt.toISOString(),
      desiredAmount: row.desiredAmount,
      desiredTermDays: row.desiredTermDays,
      flags: row.flags ?? [],
      kind: row.requestKind as ConsultationKind,
      nextContactAt: row.nextContactAt?.toISOString() ?? null,
      publicId: row.publicId,
        requestNumber: String(row.id).padStart(4, "0"),
      revision: row.revision.toString(),
      status: row.status as ConsultationStatus,
      topics: context.topics.get(row.id) ?? []
    };
  }

  private async detailView(row: RequestRow): Promise<CrmConsultationDetail> {
    const context = await this.loadViewContext([row]);
    const [commentRows, offerRows, auditRows] = await Promise.all([
      this.connection.database
        .select({ comment: consultationComments, user: crmUsers })
        .from(consultationComments)
        .leftJoin(crmUsers, eq(crmUsers.id, consultationComments.authorUserId))
        .where(eq(consultationComments.consultationRequestId, row.id))
        .orderBy(consultationComments.createdAt),
      row.depositOfferId === null
        ? Promise.resolve([])
        : this.connection.database
            .select({ publicId: depositOffers.publicId })
            .from(depositOffers)
            .where(eq(depositOffers.id, row.depositOfferId))
            .limit(1),
      this.connection.database
        .select({ audit: auditLogs, user: crmUsers })
        .from(auditLogs)
        .leftJoin(crmUsers, eq(crmUsers.id, auditLogs.actorUserId))
        .where(
          and(
            eq(auditLogs.entityType, "consultation.request"),
            eq(auditLogs.entityId, row.id),
            inArray(auditLogs.action, Object.keys(activityTypes))
          )
        )
        .orderBy(desc(auditLogs.createdAt))
        .limit(50)
    ]);
    const activity: CrmConsultationActivity[] = [
      ...auditRows.flatMap(({ audit, user }) => {
        const type = activityTypes[audit.action];
        if (type === undefined) return [];
        const after = activityState(audit.afterState);
        return [
          {
            actor:
              user === null ? null : { displayName: user.displayName, publicId: user.publicId },
            createdAt: audit.createdAt.toISOString(),
            nextContactAt: typeof after.nextContactAt === "string" ? after.nextContactAt : null,
            publicId: `audit:${audit.id.toString()}`,
            status: activityStatus(after.status),
            type
          }
        ];
      }),
      ...commentRows.map(({ comment, user }) => ({
        actor: user === null ? null : { displayName: user.displayName, publicId: user.publicId },
        createdAt: comment.createdAt.toISOString(),
        nextContactAt: null,
        publicId: `comment:${comment.publicId}`,
        status: null,
        type: "comment_added" as const
      }))
    ].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    return {
      ...this.listView(row, context),
      contact: {
        email: row.email,
        name: row.name,
        phone: row.phone
      },
      activity,
      closedAt: row.closedAt?.toISOString() ?? null,
      comments: commentRows.map(({ comment, user }) => ({
        anonymizedAt: comment.anonymizedAt?.toISOString() ?? null,
        author: user === null ? null : { displayName: user.displayName, publicId: user.publicId },
        body: comment.body,
        createdAt: comment.createdAt.toISOString(),
        publicId: comment.publicId
      })),
      currencyCode: row.currencyCode,
      offerPublicId: offerRows[0]?.publicId ?? null,
      preferredContactMethod: row.preferredContactMethod as "email" | "phone",
      preferredContactTime: row.preferredContactTime,
      regionCode: row.regionCode,
      visitorComment: row.comment
    };
  }
}
