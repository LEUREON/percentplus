import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  banks,
  depositOffers,
  depositOfferVersions,
  depositProducts,
  interestRateBands
} from "@bank-scanner/database/schema";

@Injectable()
export class CrmOffersSyncService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly connection: DatabaseConnection) {}

  async exportRates() {
    const rows = await this.connection.database
      .select({
        offerId: depositOffers.publicId,
        bankName: banks.name,
        productName: depositProducts.name,
        version: depositOfferVersions
      })
      .from(depositOffers)
      .innerJoin(depositProducts, eq(depositProducts.id, depositOffers.depositProductId))
      .innerJoin(banks, eq(banks.id, depositProducts.bankId))
      .innerJoin(
        depositOfferVersions,
        eq(depositOfferVersions.id, depositOffers.currentPublishedVersionId)
      )
      .where(and(isNull(depositOffers.archivedAt), isNull(depositProducts.archivedAt)));

    if (rows.length === 0) return { _comments: {}, items: [] };

    const versionIds = rows.map((r: any) => r.version.id);
    
    const bands = await this.connection.database
      .select()
      .from(interestRateBands)
      .where(inArray(interestRateBands.offerVersionId, versionIds));

    const bandsByVersion = new Map<bigint, any[]>();
    for (const b of bands) {
      const list = bandsByVersion.get(b.offerVersionId) ?? [];
      list.push({
        amountFrom: b.amountFrom,
        amountTo: b.amountTo,
        termFromDays: b.termFromDays,
        termToDays: b.termToDays,
        rate: b.nominalRate,
        rateKind: b.rateKind,
        conditionGroup: b.conditionGroup,
        pensionAllClients: b.pensionAllClients,
        displayPriority: b.displayPriority,
      });
      bandsByVersion.set(b.offerVersionId, list);
    }

    const items = rows.map((r: any) => {
      const v = r.version;
      return {
        offerId: r.offerId,
        bankName: r.bankName,
        productName: r.productName,
        currencyCode: v.currencyCode,
        minAmount: v.minAmount,
        minAmountOffline: v.minAmountOffline,
        maxAmount: v.maxAmount,
        minTermDays: v.minTermDays,
        maxTermDays: v.maxTermDays,
        openingChannel: v.openingChannel,
        residentOnly: v.residentOnly,
        allRegions: v.allRegions,
        interestPaymentFrequency: v.interestPaymentFrequency,
        capitalizationAvailable: v.capitalizationAvailable,
        replenishmentAvailable: v.replenishmentAvailable,
        partialWithdrawalAvailable: v.partialWithdrawalAvailable,
        autoRenewalAvailable: v.autoRenewalAvailable,
        earlyTerminationRule: v.earlyTerminationRule,
        earlyTerminationRate: v.earlyTerminationRate,
        earlyTerminationText: v.earlyTerminationText,
        premium: v.premium,
        premiumOnly: v.premiumOnly,
        showEffectiveRate: v.showEffectiveRate,
        replenishmentConditionText: v.replenishmentConditionText,
        partialWithdrawalConditionText: v.partialWithdrawalConditionText,
        capitalizationConditionText: v.capitalizationConditionText,
        autoRenewalConditionText: v.autoRenewalConditionText,
        replenishmentHasAddl: v.replenishmentHasAddl,
        partialWithdrawalHasAddl: v.partialWithdrawalHasAddl,
        capitalizationHasAddl: v.capitalizationHasAddl,
        autoRenewalHasAddl: v.autoRenewalHasAddl,
        capitalizationInterval: v.capitalizationInterval,
        includeCapitalizationInRate: v.includeCapitalizationInRate,
        salaryClientsAllowed: v.salaryClientsAllowed,
        pensionersAllowed: v.pensionersAllowed,
        specialConditions: v.specialConditions,
        extraConditions: v.extraConditions,
        productLinks: v.productLinks,
        sourceUrl: v.sourceUrl,
        sourceCheckedAt: v.sourceCheckedAt,
        rateBands: bandsByVersion.get(v.id) ?? []
      };
    });

    return {
      _comments: {
        offerId: "Уникальный ID вклада (не изменять при обновлении)",
        bankName: "Название банка",
        productName: "Название продукта",
        currencyCode: "Код валюты (RUB, USD, EUR)",
        minAmount: "Минимальная сумма вклада",
        minAmountOffline: "Минимальная сумма при открытии оффлайн (через отделение)",
        maxAmount: "Максимальная сумма вклада (null если нет лимита)",
        minTermDays: "Минимальный срок в днях",
        maxTermDays: "Максимальный срок в днях",
        openingChannel: "Канал открытия (online, branch, all)",
        residentOnly: "Только для резидентов (true/false)",
        allRegions: "Доступно во всех регионах (true/false)",
        interestPaymentFrequency: "Частота выплаты процентов (end_of_term, monthly, daily, etc.)",
        capitalizationAvailable: "Доступна ли капитализация (true/false)",
        replenishmentAvailable: "Доступно ли пополнение (true/false)",
        partialWithdrawalAvailable: "Доступно ли частичное снятие (true/false)",
        autoRenewalAvailable: "Доступно ли автопродление (true/false)",
        earlyTerminationRule: "Правило досрочного расторжения (not_allowed, demand_rate, etc.)",
        earlyTerminationRate: "Ставка досрочного расторжения",
        earlyTerminationText: "Текст условий досрочного расторжения",
        premium: "Отображать как премиум",
        premiumOnly: "Только для премиум клиентов",
        showEffectiveRate: "Показывать эффективную ставку",
        replenishmentConditionText: "Текст условий пополнения",
        partialWithdrawalConditionText: "Текст условий частичного снятия",
        capitalizationConditionText: "Текст условий капитализации",
        autoRenewalConditionText: "Текст условий автопродления",
        replenishmentHasAddl: "Есть ли доп. условия пополнения (true/false)",
        partialWithdrawalHasAddl: "Есть ли доп. условия снятия (true/false)",
        capitalizationHasAddl: "Есть ли доп. условия капитализации (true/false)",
        autoRenewalHasAddl: "Есть ли доп. условия автопродления (true/false)",
        capitalizationInterval: "Интервал капитализации в месяцах (по умолчанию 1)",
        includeCapitalizationInRate: "Включена ли капитализация в ставку (true/false)",
        salaryClientsAllowed: "Доступно зарплатным клиентам (true/false)",
        pensionersAllowed: "Доступно пенсионерам (true/false)",
        specialConditions: "Особые условия (текст)",
        extraConditions: "Дополнительные условия (JSON)",
        productLinks: "Массив ссылок на продукт (JSON)",
        sourceUrl: "Ссылка на страницу банка с тарифом",
        sourceCheckedAt: "Дата последней проверки тарифа на сайте",
        rateBands: "Массив ставок: amountFrom, amountTo, termFromDays, termToDays, rate, rateKind, conditionGroup, pensionAllClients"
      },
      items
    };
  }

  async importRates(data: any, auth: any) {
    return this.connection.database.transaction(async (tx: any) => {
      try {
        let updatedCount = 0;
        const items = Array.isArray(data) ? data : (data?.items ?? []);
        
        for (const item of items) {
          if (!item.offerId || !Array.isArray(item.rateBands) || item.rateBands.length === 0) continue;

          const offerRows = await tx
            .select()
            .from(depositOffers)
            .where(eq(depositOffers.publicId, item.offerId))
            .limit(1);
          const offer = offerRows[0];
          if (!offer || !offer.currentPublishedVersionId) continue;

          const currentVersionRows = await tx
            .select()
            .from(depositOfferVersions)
            .where(eq(depositOfferVersions.id, offer.currentPublishedVersionId))
            .limit(1);
          const currentVersion = currentVersionRows[0];
          if (!currentVersion) continue;

          const draftRows = await tx
            .select()
            .from(depositOfferVersions)
            .where(
              and(
                eq(depositOfferVersions.depositOfferId, offer.id),
                eq(depositOfferVersions.publicationStatus, "draft")
              )
            )
            .limit(1);

          let targetVersion = draftRows[0];

          if (!targetVersion) {
            const numberRows = await tx
              .select({
                next: sql<number>`(coalesce(max(${depositOfferVersions.versionNumber}), 0) + 1)::int`
              })
              .from(depositOfferVersions)
              .where(eq(depositOfferVersions.depositOfferId, offer.id));
            const nextVersionNumber = numberRows[0]?.next ?? 1;

            const { id, createdAt, updatedAt, checkedAt, publishedAt, publishedBy, submittedAt, submittedBy, reviewedAt, reviewedBy, reviewComment, ...rest } = currentVersion as any;
            const inserted = await tx
              .insert(depositOfferVersions)
              .values({
                ...rest,
                versionNumber: nextVersionNumber,
                publicationStatus: "draft",
                revision: 1n,
                createdBy: auth.user.id,
                updatedBy: auth.user.id
              })
              .returning();
            targetVersion = inserted[0];
          }

          if (!targetVersion) continue;

          // Always replace rate bands for this draft with the imported ones
          await tx.delete(interestRateBands).where(eq(interestRateBands.offerVersionId, targetVersion.id));

          // Filter out identical ranges in case user provides duplicates
          const seen = new Set<string>();
          const uniqueBands = item.rateBands.filter((band: any) => {
            const kind = band.rateKind ?? "base";
            const cond = band.conditionGroup ?? null;
            const key = `${band.amountFrom}-${band.amountTo}-${band.termFromDays}-${band.termToDays}-${kind}-${cond}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });

          await tx.insert(interestRateBands).values(
            uniqueBands.map((band: any) => {
              const termFrom = Number(band.termFromDays ?? 1);
              const rawTermTo = band.termToDays !== null && band.termToDays !== undefined ? Number(band.termToDays) : termFrom;
              const termTo = Math.max(termFrom, rawTermTo);

              const amountFrom = String(band.amountFrom ?? 0);
              const amountTo = band.amountTo !== null && band.amountTo !== undefined ? String(band.amountTo) : null;
              const finalAmountTo = amountTo !== null && Number(amountTo) >= Number(amountFrom) ? amountTo : null;

              const nominalRate = String(band.rate ?? band.nominalRate ?? 0);

              return {
                offerVersionId: targetVersion!.id,
                currencyCode: item.currencyCode ?? currentVersion.currencyCode,
                amountFrom,
                amountTo: finalAmountTo,
                termFromDays: termFrom,
                termToDays: termTo,
                nominalRate,
                rateKind: band.rateKind ?? "base",
                conditionGroup: band.conditionGroup ?? null,
                pensionAllClients: typeof band.pensionAllClients === 'boolean' ? band.pensionAllClients : true,
                displayPriority: typeof band.displayPriority === 'number' ? band.displayPriority : 0,
              };
            })
          );

          // Build the updated payload for depositOfferVersions
          const payload: any = {
             publicationStatus: "draft", 
             revision: sql`${depositOfferVersions.revision} + 1`,
             updatedAt: new Date(), 
             updatedBy: auth.user.id 
          };

          const fields = [
            'currencyCode', 'minAmount', 'minAmountOffline', 'maxAmount', 'minTermDays', 'maxTermDays',
            'openingChannel', 'residentOnly', 'allRegions', 'interestPaymentFrequency',
            'capitalizationAvailable', 'replenishmentAvailable', 'partialWithdrawalAvailable',
            'autoRenewalAvailable', 'earlyTerminationRule', 'earlyTerminationRate', 'earlyTerminationText',
            'premium', 'premiumOnly', 'showEffectiveRate',
            'replenishmentConditionText', 'partialWithdrawalConditionText', 'capitalizationConditionText',
            'autoRenewalConditionText', 'replenishmentHasAddl', 'partialWithdrawalHasAddl',
            'capitalizationHasAddl', 'autoRenewalHasAddl', 'capitalizationInterval',
            'includeCapitalizationInRate', 'salaryClientsAllowed', 'pensionersAllowed',
            'specialConditions', 'extraConditions', 'productLinks', 'sourceUrl', 'sourceCheckedAt'
          ];

          for (const field of fields) {
            if (item[field] !== undefined) {
              if (field === 'sourceCheckedAt' && item[field]) {
                payload[field] = new Date(item[field]);
              } else {
                payload[field] = item[field];
              }
            }
          }

          // Update the draft with the new parameters
          await tx
            .update(depositOfferVersions)
            .set(payload)
            .where(eq(depositOfferVersions.id, targetVersion.id));

          const now = new Date();
          let archiveValidTo = now;
          if (currentVersion.validFrom && new Date(currentVersion.validFrom).getTime() >= now.getTime()) {
            archiveValidTo = new Date(new Date(currentVersion.validFrom).getTime() + 1000);
          }
          const publishValidFrom = new Date(archiveValidTo.getTime() + 1000);

          // Archive the old version
          if (currentVersion.id !== targetVersion.id) {
            await tx
              .update(depositOfferVersions)
              .set({
                publicationStatus: "archived",
                validTo: archiveValidTo,
                revision: sql`${depositOfferVersions.revision} + 1`,
                updatedAt: now,
                updatedBy: auth.user.id
              })
              .where(eq(depositOfferVersions.id, currentVersion.id));
          }

          // Publish the draft
          const updatedRows = await tx
            .update(depositOfferVersions)
            .set({ 
               publicationStatus: "published", 
               validFrom: publishValidFrom,
               validTo: null,
               publishedAt: now,
               publishedBy: auth.user.id,
               revision: sql`${depositOfferVersions.revision} + 1`,
               updatedAt: now, 
               updatedBy: auth.user.id 
            })
            .where(eq(depositOfferVersions.id, targetVersion.id))
            .returning();
            
          const updatedVersion = updatedRows[0];
          if (!updatedVersion) continue;

          // Make it active on the offer
          await tx
            .update(depositOffers)
            .set({ currentPublishedVersionId: updatedVersion.id, updatedAt: now, updatedBy: auth.user.id })
            .where(eq(depositOffers.id, currentVersion.depositOfferId));
          updatedCount++;
        }
        return { success: true, updatedCount };
      } catch (err: any) {
        throw new HttpException(
          err.message || 'Database error during import',
          HttpStatus.BAD_REQUEST
        );
      }
    });
  }
}
