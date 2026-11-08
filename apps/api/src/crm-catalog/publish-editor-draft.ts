import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { asc, eq, sql } from "drizzle-orm";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  auditLogs,
  banks,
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
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { parseEditorValues } from "./product-editor.input.js";
import { publicationData } from "./product-editor-publication.js";
export type EditorTransaction = Parameters<
  Parameters<DatabaseConnection["database"]["transaction"]>[0]
>[0];
export function editorDraftView(row: typeof productEditorDrafts.$inferSelect): CrmProductDraft {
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
const conflict = () =>
  new ConflictException("Карточка уже изменена в другом окне. Откройте её заново.");
export async function publishEditorDraft(
  tx: EditorTransaction,
  id: string,
  revision: bigint,
  request: CrmAuthenticatedRequest,
  expectedVersionId?: bigint,
  expectedProductRevision?: bigint,
  options: { updateProductMetadata?: boolean } = {}
): Promise<CrmProductDraft> {
  const actor = request.crmAuth!.user.id;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${id}, 0))`);
  const [before] = await tx
    .select()
    .from(productEditorDrafts)
    .where(eq(productEditorDrafts.publicId, id))
    .for("update");
  if (!before) throw new NotFoundException("Карточка не найдена.");
  if (before.revision !== revision || before.status !== "draft") throw conflict();
  if (before.publishedRevision === revision && before.offerPublicId) return editorDraftView(before);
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
  if (
    expectedProductRevision !== undefined &&
    (existing?.revision !== expectedProductRevision ||
      existing.status !== "active" ||
      existing.archivedAt)
  )
    throw new ConflictException(
      "Продукт изменился во время применения ставки. Обновите результаты."
    );
  const [product] = existing
    ? await tx
        .update(depositProducts)
        .set({
          ...(expectedProductRevision === undefined || options.updateProductMetadata === true
            ? {
                name: values.name.trim(),
                bankId: bank.id,
                productType: values.productType,
                status: "active",
                archivedAt: null
              }
            : {}),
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
  if (
    expectedVersionId !== undefined &&
    (!existingOffer || existingOffer.status !== "active" || existingOffer.archivedAt)
  )
    throw new ConflictException("Вклад изменился во время применения ставки. Обновите результаты.");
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
  if (expectedVersionId !== undefined && current?.id !== expectedVersionId)
    throw new ConflictException("Опубликованная карточка изменилась. Запустите проверку заново.");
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
  await tx.insert(auditLogs).values({
    action: "catalog.editor_draft.published",
    actorUserId: actor,
    entityType: "catalog.product_editor_draft",
    entityPublicId: id,
    requestId: request.id,
    ipAddress: request.ip,
    beforeState: editorDraftView(before),
    afterState: editorDraftView(updated!)
  });
  return editorDraftView(updated!);
}
