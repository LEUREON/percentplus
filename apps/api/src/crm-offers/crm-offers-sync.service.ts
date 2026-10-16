import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  banks,
  depositOffers,
  depositOfferVersions,
  depositProducts,
  interestRateBands,
  productEditorDrafts
} from "@bank-scanner/database/schema";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import type { CrmAuthContext } from "../auth/auth.types.js";
import {
  editorValuesOf,
  importPayload,
  pickVersionFields,
  transferItems
} from "./offers-transfer.js";

@Injectable()
export class CrmOffersSyncService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly connection: DatabaseConnection) {}

  async exportRates() {
    // Versions and their bands must come from the same catalog snapshot.
    return this.connection.database.transaction(
      async (tx) => {
        const rows = await tx
          .select({
            offerId: depositOffers.publicId,
            bankPublicId: banks.publicId,
            bankName: banks.name,
            productPublicId: depositProducts.publicId,
            productName: depositProducts.name,
            productType: depositProducts.productType,
            version: depositOfferVersions
          })
          .from(depositOffers)
          .innerJoin(depositProducts, eq(depositProducts.id, depositOffers.depositProductId))
          .innerJoin(banks, eq(banks.id, depositProducts.bankId))
          .innerJoin(
            depositOfferVersions,
            eq(depositOfferVersions.id, depositOffers.currentPublishedVersionId)
          )
          .where(and(isNull(depositOffers.archivedAt), isNull(depositProducts.archivedAt)))
          .orderBy(asc(banks.name), asc(depositProducts.name), asc(depositOffers.publicId));
        const bands = rows.length
          ? await tx
              .select()
              .from(interestRateBands)
              .where(
                inArray(
                  interestRateBands.offerVersionId,
                  rows.map((row) => row.version.id)
                )
              )
              .orderBy(asc(interestRateBands.displayPriority), asc(interestRateBands.id))
          : [];
        const bandsByVersion = new Map<bigint, Record<string, unknown>[]>();
        for (const band of bands) {
          const list = bandsByVersion.get(band.offerVersionId) ?? [];
          list.push({
            amountFrom: band.amountFrom,
            amountTo: band.amountTo,
            termFromDays: band.termFromDays,
            termToDays: band.termToDays,
            rate: band.nominalRate,
            effectiveRate: band.effectiveRate,
            rateKind: band.rateKind,
            conditionGroup: band.conditionGroup,
            pensionAllClients: band.pensionAllClients,
            displayPriority: band.displayPriority
          });
          bandsByVersion.set(band.offerVersionId, list);
        }
        return {
          formatVersion: 2,
          _comments: {
            scope: "Опубликованные вклады и счета. Неопубликованные изменения остаются в CRM.",
            offerId: "ID предложения; повторный импорт обновляет его, не создавая дубликат",
            productType: "deposit — вклад; savings_account — накопительный счёт",
            interestPaymentFrequency:
              "Совместимое общее поле: at_maturity, monthly, quarterly, annually, upfront",
            extraConditions:
              "Полные параметры в extraConditions.editorValues; при импорте они имеют приоритет над общей таблицей rateBands",
            rateRules:
              "editorValues.rates[].accrualRules: daily, minimum_monthly или principal; остальные правила расчёта сохраняются",
            ratePayment:
              "editorValues.rates[].interestPayment: частота и текст выплаты, включая calendar_monthly",
            ratePeriods:
              "editorValues.rates[].periods: days, months, calendar_months, remainder; countStartMonth, ссылки на базовую/другую ставку сохраняются",
            rateSections:
              "Порядок editorValues.rates задаёт порядок карточек; sectionTitle — разделитель перед ставкой, действует до следующего разделителя",
            rateBands:
              "Проекция для старых карточек; новые варианты сохраняются отдельно по conditionGroup"
          },
          items: rows.map(({ version, ...identity }) => ({
            ...identity,
            ...pickVersionFields(version),
            rateBands: bandsByVersion.get(version.id) ?? []
          }))
        };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" }
    );
  }

  async importRates(data: unknown, auth: CrmAuthContext) {
    const items = transferItems(data);
    return this.connection.database.transaction(async (tx) => {
      let updatedCount = 0,
        createdCount = 0;
      for (const [index, item] of items.entries()) {
        try {
          let values = editorValuesOf(item);
          const bankId = item.bankPublicId ?? values?.bankPublicId;
          let [bank] = bankId
            ? await tx.select().from(banks).where(eq(banks.publicId, bankId)).limit(1)
            : [];
          if (!bank && item.bankName) {
            [bank] = await tx.select().from(banks).where(eq(banks.name, item.bankName)).limit(1);
            if (!bank)
              [bank] = await tx.select().from(banks).where(eq(banks.slug, item.bankName)).limit(1);
          }
          if (!bank)
            throw new BadRequestException(
              "Банк не найден. Сначала импортируйте или добавьте банк."
            );
          if (values) values = { ...values, bankPublicId: bank.publicId };
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${item.offerId ?? item.productPublicId ?? `${bank.publicId}:${values?.name ?? item.productName}`}, 0))`
          );
          let [offer] = item.offerId
            ? await tx
                .select()
                .from(depositOffers)
                .where(eq(depositOffers.publicId, item.offerId))
                .limit(1)
                .for("update")
            : [];
          let [product] = offer
            ? await tx
                .select()
                .from(depositProducts)
                .where(eq(depositProducts.id, offer.depositProductId))
                .limit(1)
                .for("update")
            : [];
          if (!product && item.productPublicId) {
            [product] = await tx
              .select()
              .from(depositProducts)
              .where(eq(depositProducts.publicId, item.productPublicId))
              .limit(1)
              .for("update");
          }
          const name = values?.name.trim() || item.productName?.trim();
          if (!product && name) {
            [product] = await tx
              .select()
              .from(depositProducts)
              .where(and(eq(depositProducts.bankId, bank.id), eq(depositProducts.name, name)))
              .limit(1)
              .for("update");
          }
          if (product && product.bankId !== bank.id)
            throw new BadRequestException("ID продукта принадлежит другому банку.");
          if (product && item.productPublicId && offer && product.publicId !== item.productPublicId)
            throw new BadRequestException("ID продукта не соответствует ID предложения.");
          // Older files may omit offerId. Reuse an unambiguous offer of the same currency.
          if (product && !offer) {
            const candidates = await tx
              .select()
              .from(depositOffers)
              .where(eq(depositOffers.depositProductId, product.id))
              .for("update");
            const matching = [];
            for (const candidate of candidates) {
              const [version] = candidate.currentPublishedVersionId
                ? await tx
                    .select()
                    .from(depositOfferVersions)
                    .where(eq(depositOfferVersions.id, candidate.currentPublishedVersionId))
                : [];
              if (
                !version ||
                version.currencyCode === (values?.currencyCode ?? item.currencyCode ?? "RUB")
              )
                matching.push(candidate);
            }
            if (matching.length > 1)
              throw new BadRequestException("Укажите offerId: у продукта несколько предложений.");
            offer = matching[0];
          }
          const [current] = offer?.currentPublishedVersionId
            ? await tx
                .select()
                .from(depositOfferVersions)
                .where(eq(depositOfferVersions.id, offer.currentPublishedVersionId))
                .for("update")
            : [];
          const [editorDraft] = product
            ? await tx
                .select()
                .from(productEditorDrafts)
                .where(eq(productEditorDrafts.productPublicId, product.publicId))
                .for("update")
            : [];
          if (
            !values &&
            (editorDraft ||
              (current?.extraConditions as Record<string, unknown> | undefined)?.editorValues)
          )
            throw new BadRequestException(
              "В файле отсутствуют параметры редактора. Экспортируйте карточку заново, чтобы сохранить правила начисления."
            );
          const now = new Date();
          const payload = importPayload(item, values, current ?? null, now);
          const productType =
            values?.productType ?? item.productType ?? product?.productType ?? "deposit";
          if (!product) {
            if (!name) throw new BadRequestException("Укажите название продукта.");
            [product] = await tx
              .insert(depositProducts)
              .values({
                publicId: item.productPublicId ?? randomUUID(),
                bankId: bank.id,
                slug: `product-${randomUUID()}`,
                name,
                productType,
                status: "active",
                createdBy: auth.user.id,
                updatedBy: auth.user.id
              })
              .returning();
          } else {
            [product] = await tx
              .update(depositProducts)
              .set({
                ...(name ? { name } : {}),
                productType,
                status: "active",
                archivedAt: null,
                revision: product.revision + 1n,
                updatedAt: now,
                updatedBy: auth.user.id
              })
              .where(eq(depositProducts.id, product.id))
              .returning();
          }
          const created = !offer;
          if (!offer) {
            [offer] = await tx
              .insert(depositOffers)
              .values({
                publicId: item.offerId ?? randomUUID(),
                depositProductId: product!.id,
                slug: `offer-${randomUUID()}`,
                status: "active",
                createdBy: auth.user.id,
                updatedBy: auth.user.id
              })
              .returning();
          }
          const [sequence] = await tx
            .select({
              next: sql<number>`(coalesce(max(${depositOfferVersions.versionNumber}), 0) + 1)::int`
            })
            .from(depositOfferVersions)
            .where(eq(depositOfferVersions.depositOfferId, offer!.id));
          const [version] = await tx
            .insert(depositOfferVersions)
            .values({
              ...payload.version,
              depositOfferId: offer!.id,
              versionNumber: sequence?.next ?? 1,
              publicationStatus: "draft",
              createdBy: auth.user.id,
              updatedBy: auth.user.id
            })
            .returning();
          await tx
            .insert(interestRateBands)
            .values(payload.bands.map((band) => ({ ...band, offerVersionId: version!.id })));
          const publishedAt = new Date(
            Math.max(now.getTime(), (current?.validFrom?.getTime() ?? 0) + 1)
          );
          if (current)
            await tx
              .update(depositOfferVersions)
              .set({
                publicationStatus: "archived",
                validTo: publishedAt,
                revision: current.revision + 1n,
                updatedAt: publishedAt,
                updatedBy: auth.user.id
              })
              .where(eq(depositOfferVersions.id, current.id));
          await tx
            .update(depositOfferVersions)
            .set({
              publicationStatus: "published",
              validFrom: publishedAt,
              validTo: null,
              publishedAt,
              publishedBy: auth.user.id
            })
            .where(eq(depositOfferVersions.id, version!.id));
          await tx
            .update(depositOffers)
            .set({
              currentPublishedVersionId: version!.id,
              status: "active",
              archivedAt: null,
              revision: offer!.revision + 1n,
              updatedAt: publishedAt,
              updatedBy: auth.user.id
            })
            .where(eq(depositOffers.id, offer!.id));
          if (payload.editorValues) {
            if (
              editorDraft &&
              editorDraft.offerPublicId &&
              editorDraft.offerPublicId !== offer!.publicId
            )
              throw new BadRequestException(
                "Карточка редактора относится к другому предложению продукта."
              );
            const revision = (editorDraft?.revision ?? 0n) + 1n;
            const draftData = {
              values: payload.editorValues,
              status: "draft",
              productPublicId: product!.publicId,
              offerPublicId: offer!.publicId,
              revision,
              publishedRevision: revision,
              publishedAt,
              updatedAt: publishedAt,
              updatedBy: auth.user.id,
              lastMutationId: randomUUID()
            };
            if (editorDraft)
              await tx
                .update(productEditorDrafts)
                .set(draftData)
                .where(eq(productEditorDrafts.publicId, editorDraft.publicId));
            else
              await tx
                .insert(productEditorDrafts)
                .values({ ...draftData, publicId: randomUUID(), createdBy: auth.user.id });
          }
          await tx.update(banks).set({ archivedAt: null }).where(eq(banks.id, bank.id));
          if (created) createdCount++;
          else updatedCount++;
        } catch (error) {
          throw new BadRequestException(
            `Продукт ${index + 1} (${item.productName ?? item.offerId ?? "без названия"}): ${error instanceof Error ? error.message : "ошибка импорта"}`
          );
        }
      }
      return { success: true, updatedCount, createdCount };
    });
  }
}
