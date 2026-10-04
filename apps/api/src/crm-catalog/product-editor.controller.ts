import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Put,
  Post,
  Query,
  Req,
  UseGuards
} from "@nestjs/common";
import { and, asc, desc, eq, gt, inArray, lt, sql } from "drizzle-orm";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  auditLogs,
  banks,
  consultationRequests,
  depositOfferDataIssues,
  depositProducts,
  productEditorDrafts,
  depositOffers,
  depositOfferVersions,
  interestRateBands
} from "@bank-scanner/database/schema";
import {
  normalizeProductEditorValues,
  type CrmProductDraft,
  type ProductEditorValues
} from "@bank-scanner/contracts/product-editor";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import { CrmAuthGuard } from "../auth/crm-auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { RequirePermissions } from "../auth/require-permissions.decorator.js";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { parsePublicId, parseRevisionBody } from "./crm-catalog.input.js";
import { parseEditorValues } from "./product-editor.input.js";
import { publicationData } from "./product-editor-publication.js";
import { CbrRateSyncService } from "./cbr-rate-sync.service.js";

function view(row: typeof productEditorDrafts.$inferSelect): CrmProductDraft {
  return {
    publishedRevision: row.publishedRevision === null ? null : String(row.publishedRevision),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    offerPublicId: row.offerPublicId,
    publicId: row.publicId,
    productPublicId: row.productPublicId,
    revision: String(row.revision),
    status: row.status as CrmProductDraft["status"],
    values: normalizeProductEditorValues(row.values as ProductEditorValues),
    updatedAt: row.updatedAt.toISOString()
  };
}
function bodyObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new BadRequestException("Invalid body.");
  return value as Record<string, unknown>;
}
const conflict = () =>
  new ConflictException(
    "Карточка уже изменена в другом окне. Откройте её заново; локальная копия сохранена."
  );

@Controller("crm/product-editor-drafts")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class ProductEditorController {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly connection: DatabaseConnection,
    @Inject(CbrRateSyncService) private readonly cbrRateSyncService: CbrRateSyncService
  ) {}

  @Post("sync-cbr-rates")
  @RequirePermissions("catalog.product.write")
  @UseGuards(CsrfGuard)
  async syncCbrRates() {
    return this.cbrRateSyncService.syncCbrRates();
  }

  @Get("sync-cbr-rates/current")
  @RequirePermissions("catalog.read")
  async getCurrentCbrRate() {
    return this.cbrRateSyncService.getCurrentKeyRate();
  }

  @Get()
  @RequirePermissions("catalog.read")
  async list(@Query("cursor") cursor?: string) {
    const rows = await this.connection.database
      .select()
      .from(productEditorDrafts)
      .where(cursor ? gt(productEditorDrafts.publicId, parsePublicId(cursor)) : undefined)
      .orderBy(asc(productEditorDrafts.publicId))
      .limit(101);
    return {
      items: rows.slice(0, 100).map(view),
      nextCursor: rows.length > 100 ? rows[99]!.publicId : null
    };
  }

  @Get(":publicId/rate-history")
  @RequirePermissions("catalog.read")
  async rateHistory(@Param("publicId") publicId: string, @Query("cursor") cursor?: string) {
    const id = parsePublicId(publicId);
    if (cursor && (!/^[1-9][0-9]{0,18}$/.test(cursor) || BigInt(cursor) > 9223372036854775807n))
      throw new BadRequestException("Некорректный курсор.");
    const entries = await this.connection.database
      .select({ id: auditLogs.id, state: auditLogs.afterState, createdAt: auditLogs.createdAt })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityType, "catalog.product_editor_draft"),
          eq(auditLogs.entityPublicId, id),
          cursor ? lt(auditLogs.id, BigInt(cursor)) : undefined
        )
      )
      .orderBy(desc(auditLogs.id))
      .limit(31);
    return {
      items: entries.slice(0, 30).flatMap((entry) => {
        const state = entry.state as CrmProductDraft | null;
        if (!state?.values?.rates || !state.revision) return [];
        return [
          {
            revision: state.revision,
            savedAt: entry.createdAt.toISOString(),
            rates: state.values.rates,
            currencyCode: state.values.currencyCode ?? "RUB",
            productType: state.values.productType
          }
        ];
      }),
      nextCursor: entries.length > 30 ? String(entries[29]!.id) : null
    };
  }

  @Get(":publicId")
  @RequirePermissions("catalog.read")
  async get(@Param("publicId") id: string) {
    const [row] = await this.connection.database
      .select()
      .from(productEditorDrafts)
      .where(eq(productEditorDrafts.publicId, parsePublicId(id)));
    if (!row) throw new NotFoundException("Черновик не найден.");
    return view(row);
  }

  @Put(":publicId")
  @RequirePermissions("catalog.product.write")
  @UseGuards(CsrfGuard)
  async save(
    @Param("publicId") rawId: string,
    @Body() raw: unknown,
    @Req() request: CrmAuthenticatedRequest
  ) {
    const id = parsePublicId(rawId);
    const input = bodyObject(raw);
    const values = parseEditorValues(input.values);
    const revision = input.revision === null ? null : parseRevisionBody(input);
    const mutationId = parsePublicId(typeof input.mutationId === "string" ? input.mutationId : "");
    const origin =
      input.productPublicId === null
        ? null
        : parsePublicId(typeof input.productPublicId === "string" ? input.productPublicId : "");
    return this.connection.database.transaction(async (tx) => {
      // Serializes first creation as well as edits of the same client-generated ID.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${id}, 0))`);
      const [before] = await tx
        .select()
        .from(productEditorDrafts)
        .where(eq(productEditorDrafts.publicId, id))
        .for("update");
      if (before?.lastMutationId === mutationId) return view(before);
      if (
        before
          ? before.revision !== revision ||
            before.status !== "draft" ||
            before.productPublicId !== origin
          : revision !== null
      )
        throw conflict();
      if (values.bankPublicId) {
        const [bank] = await tx
          .select({ id: banks.id })
          .from(banks)
          .where(eq(banks.publicId, values.bankPublicId));
        if (!bank) throw new BadRequestException("Выбранный банк не найден.");
      }
      if (origin && !before) {
        const [product] = await tx
          .select()
          .from(depositProducts)
          .where(eq(depositProducts.publicId, origin))
          .for("update");
        if (!product || product.archivedAt)
          throw new BadRequestException("Исходный продукт недоступен для редактирования.");
        const [existing] = await tx
          .select()
          .from(productEditorDrafts)
          .where(eq(productEditorDrafts.productPublicId, origin));
        if (existing) throw conflict();
      }
      const changes = {
        values,
        lastMutationId: mutationId,
        updatedBy: request.crmAuth!.user.id,
        updatedAt: new Date()
      };
      const [row] = before
        ? await tx
            .update(productEditorDrafts)
            .set({ ...changes, revision: before.revision + 1n })
            .where(eq(productEditorDrafts.publicId, id))
            .returning()
        : await tx
            .insert(productEditorDrafts)
            .values({
              ...changes,
              publicId: id,
              productPublicId: origin,
              createdBy: request.crmAuth!.user.id
            })
            .returning();
      await tx.insert(auditLogs).values({
        action: before ? "catalog.editor_draft.updated" : "catalog.editor_draft.created",
        actorUserId: request.crmAuth!.user.id,
        entityType: "catalog.product_editor_draft",
        entityPublicId: id,
        requestId: request.id,
        ipAddress: request.ip,
        beforeState: before ? view(before) : null,
        afterState: view(row!)
      });
      return view(row!);
    });
  }

  @Post(":publicId/publish")
  @RequirePermissions("catalog.version.publish", "catalog.product.write")
  @UseGuards(CsrfGuard)
  async publish(
    @Param("publicId") rawId: string,
    @Body() raw: unknown,
    @Req() request: CrmAuthenticatedRequest
  ) {
    const id = parsePublicId(rawId);
    const revision = parseRevisionBody(bodyObject(raw));
    const actor = request.crmAuth!.user.id;
    return this.connection.database.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${id}, 0))`);
      const [before] = await tx
        .select()
        .from(productEditorDrafts)
        .where(eq(productEditorDrafts.publicId, id))
        .for("update");
      if (!before) throw new NotFoundException("Карточка не найдена.");
      if (before.revision !== revision || before.status !== "draft") throw conflict();
      if (before.publishedRevision === revision && before.offerPublicId) return view(before);
      const values = parseEditorValues(before.values);
      const data = publicationData(values);
      const [bank] = await tx
        .select()
        .from(banks)
        .where(eq(banks.publicId, values.bankPublicId))
        .for("share");
      if (!bank || bank.status !== "active" || bank.archivedAt)
        throw new BadRequestException("Для публикации выберите активный банк.");
      const [existing] = before.productPublicId
        ? await tx
            .select()
            .from(depositProducts)
            .where(eq(depositProducts.publicId, before.productPublicId))
            .for("update")
        : [];
      const [product] = existing
        ? await tx
            .update(depositProducts)
            .set({
              name: values.name.trim(),
              bankId: bank.id,
              productType: values.productType,
              status: "active",
              archivedAt: null,
              updatedAt: new Date(),
              updatedBy: actor,
              revision: existing.revision + 1n
            })
            .where(eq(depositProducts.id, existing.id))
            .returning()
        : await tx
            .insert(depositProducts)
            .values({
              name: values.name.trim(),
              bankId: bank.id,
              productType: values.productType,
              slug: `product-${id}`,
              status: "active",
              createdBy: actor,
              updatedBy: actor
            })
            .returning();
      const [existingOffer] = before.offerPublicId
        ? await tx
            .select()
            .from(depositOffers)
            .where(eq(depositOffers.publicId, before.offerPublicId))
            .for("update")
        : existing
          ? await tx
              .select()
              .from(depositOffers)
              .where(eq(depositOffers.depositProductId, existing.id))
              .orderBy(asc(depositOffers.id))
              .limit(1)
              .for("update")
          : [];
      const [offer] = existingOffer
        ? [existingOffer]
        : await tx
            .insert(depositOffers)
            .values({
              depositProductId: product!.id,
              slug: "main",
              status: "active",
              createdBy: actor,
              updatedBy: actor
            })
            .returning();
      const [current] = offer!.currentPublishedVersionId
        ? await tx
            .select()
            .from(depositOfferVersions)
            .where(eq(depositOfferVersions.id, offer!.currentPublishedVersionId))
            .for("update")
        : [];
      const now = new Date(Math.max(Date.now(), (current?.validFrom?.getTime() ?? 0) + 1));
      const [sequence] = await tx
        .select({
          number: sql<number>`coalesce(max(${depositOfferVersions.versionNumber}),0)::int`
        })
        .from(depositOfferVersions)
        .where(eq(depositOfferVersions.depositOfferId, offer!.id));
      const [version] = await tx
        .insert(depositOfferVersions)
        .values({
          ...data.version,
          depositOfferId: offer!.id,
          versionNumber: (sequence?.number ?? 0) + 1,
          publicationStatus: "draft",
          sourceCheckedAt: now,
          createdBy: actor,
          updatedBy: actor
        })
        .returning();
      await tx
        .insert(interestRateBands)
        .values(data.bands.map((b) => ({ ...b, offerVersionId: version!.id })));
      if (current)
        await tx
          .update(depositOfferVersions)
          .set({
            publicationStatus: "archived",
            validTo: now,
            updatedAt: now,
            updatedBy: actor,
            revision: current.revision + 1n
          })
          .where(eq(depositOfferVersions.id, current.id));
      await tx
        .update(depositOfferVersions)
        .set({
          publicationStatus: "published",
          publishedAt: now,
          publishedBy: actor,
          validFrom: now
        })
        .where(eq(depositOfferVersions.id, version!.id));
      await tx
        .update(depositOffers)
        .set({
          status: "active",
          archivedAt: null,
          currentPublishedVersionId: version!.id,
          updatedBy: actor,
          updatedAt: now,
          revision: offer!.revision + 1n
        })
        .where(eq(depositOffers.id, offer!.id));
      const [updated] = await tx
        .update(productEditorDrafts)
        .set({
          productPublicId: product!.publicId,
          offerPublicId: offer!.publicId,
          publishedAt: now,
          publishedRevision: revision + 1n,
          revision: revision + 1n,
          updatedAt: now,
          updatedBy: actor
        })
        .where(eq(productEditorDrafts.publicId, id))
        .returning();
      await tx
        .insert(auditLogs)
        .values({
          action: "catalog.editor_draft.published",
          actorUserId: actor,
          entityType: "catalog.product_editor_draft",
          entityPublicId: id,
          requestId: request.id,
          ipAddress: request.ip,
          beforeState: view(before),
          afterState: view(updated!)
        });
      return view(updated!);
    });
  }

  @Patch(":publicId/status")
  @RequirePermissions("catalog.product.write")
  @UseGuards(CsrfGuard)
  async status(
    @Param("publicId") rawId: string,
    @Body() raw: unknown,
    @Req() request: CrmAuthenticatedRequest
  ) {
    const id = parsePublicId(rawId);
    const input = bodyObject(raw);
    const revision = parseRevisionBody(input);
    if (!["draft", "archived", "deleted"].includes(String(input.status)))
      throw new BadRequestException("Invalid status.");
    return this.connection.database.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(productEditorDrafts)
        .where(eq(productEditorDrafts.publicId, id))
        .for("update");
      if (!before) throw new NotFoundException("Черновик не найден.");
      if (before.revision !== revision) throw conflict();
      const [row] = await tx
        .update(productEditorDrafts)
        .set({
          status: String(input.status),
          revision: revision + 1n,
          updatedAt: new Date(),
          updatedBy: request.crmAuth!.user.id
        })
        .where(
          and(eq(productEditorDrafts.publicId, id), eq(productEditorDrafts.revision, revision))
        )
        .returning();
      if (before.productPublicId) {
        await tx
          .update(depositProducts)
          .set({
            status: input.status === "draft" ? "draft" : "archived",
            archivedAt: input.status === "draft" ? null : new Date(),
            revision: sql`${depositProducts.revision} + 1`,
            updatedAt: new Date(),
            updatedBy: request.crmAuth!.user.id
          })
          .where(eq(depositProducts.publicId, before.productPublicId));
      }
      await tx.insert(auditLogs).values({
        action: `catalog.editor_draft.${String(input.status)}`,
        actorUserId: request.crmAuth!.user.id,
        entityType: "catalog.product_editor_draft",
        entityPublicId: id,
        requestId: request.id,
        ipAddress: request.ip,
        beforeState: view(before),
        afterState: view(row!)
      });
      return view(row!);
    });
  }

  @Delete(":publicId")
  @HttpCode(204)
  @RequirePermissions("catalog.product.write")
  @UseGuards(CsrfGuard)
  async delete(
    @Param("publicId") rawId: string,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<void> {
    const id = parsePublicId(rawId);
    await this.connection.database.transaction(async (tx) => {
      const [draft] = await tx
        .select()
        .from(productEditorDrafts)
        .where(eq(productEditorDrafts.publicId, id))
        .for("update");

      const targetProductPublicId = draft?.productPublicId ?? id;

      const [product] = await tx
        .select()
        .from(depositProducts)
        .where(eq(depositProducts.publicId, targetProductPublicId));

      if (product) {
        const offers = await tx
          .select({ id: depositOffers.id })
          .from(depositOffers)
          .where(eq(depositOffers.depositProductId, product.id));
        const offerIds = offers.map(({ id: offerId }) => offerId);

        if (offerIds.length > 0) {
          await tx
            .update(consultationRequests)
            .set({
              depositOfferId: null,
              revision: sql`${consultationRequests.revision} + 1`,
              updatedAt: new Date()
            })
            .where(inArray(consultationRequests.depositOfferId, offerIds));
          await tx
            .delete(depositOfferDataIssues)
            .where(inArray(depositOfferDataIssues.depositOfferId, offerIds));
          await tx
            .update(depositOffers)
            .set({ currentPublishedVersionId: null })
            .where(inArray(depositOffers.id, offerIds));
          await tx
            .delete(depositOfferVersions)
            .where(inArray(depositOfferVersions.depositOfferId, offerIds));
          await tx.delete(depositOffers).where(inArray(depositOffers.id, offerIds));
        }

        await tx
          .delete(productEditorDrafts)
          .where(eq(productEditorDrafts.productPublicId, product.publicId));

        await tx.delete(depositProducts).where(eq(depositProducts.id, product.id));
      }

      if (draft) {
        await tx.delete(productEditorDrafts).where(eq(productEditorDrafts.publicId, id));

        await tx.insert(auditLogs).values({
          action: "catalog.editor_draft.permanently_deleted",
          actorUserId: request.crmAuth!.user.id,
          entityType: "catalog.product_editor_draft",
          entityPublicId: id,
          requestId: request.id,
          ipAddress: request.ip,
          beforeState: view(draft)
        });
      } else if (product) {
        await tx.insert(auditLogs).values({
          action: "catalog.product.permanently_deleted",
          actorUserId: request.crmAuth!.user.id,
          entityType: "catalog.deposit_product",
          entityPublicId: targetProductPublicId,
          requestId: request.id,
          ipAddress: request.ip,
          beforeState: { publicId: targetProductPublicId, name: product.name }
        });
      } else {
        throw new NotFoundException("Вклад не найден.");
      }
    });
  }
}
