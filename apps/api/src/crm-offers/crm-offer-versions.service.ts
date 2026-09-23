import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type {
  CrmDepositOfferVersion,
  CrmInterestRateBand,
  CrmListResponse
} from "@bank-scanner/contracts/crm-catalog";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  auditLogs,
  depositOffers,
  depositProducts,
  depositOfferVersions,
  interestRateBands,
  depositOfferConditions
} from "@bank-scanner/database/schema";

import type { CrmAuthContext } from "../auth/auth.types.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import type {
  RateBandPatchInput,
  RateBandValuesInput,
  VersionPatchInput,
  VersionValuesInput
} from "./crm-offers.input.js";
import type { MutationMetadata } from "./crm-offers.types.js";
import { rateBandView, versionView } from "./crm-offers.view.js";
import { depositTermsError, readDepositTerms } from "@bank-scanner/contracts/deposit-rate";
import { parseProductPatch } from "../crm-catalog/crm-catalog.input.js";

function productDraft(extra: unknown) {
  if (!extra || typeof extra !== "object" || !("productDraft" in extra) || extra.productDraft == null) return null;
  const parsed = parseProductPatch(extra.productDraft);
  const { revision, name, description, productType, slug, seoTitle, seoDescription, externalCode } = parsed;
  if (!name || !slug || !productType) throw new ConflictException("A product draft requires name, slug and type.");
  return { revision, name, description, productType, slug, seoTitle, seoDescription, externalCode };
}

function validateProductDraft(extra: unknown, auth: CrmAuthContext) {
  if (productDraft(extra) && !auth.permissions.includes("catalog.product.write")) {
    throw new ForbiddenException("Editing product details requires catalog.product.write.");
  }
}

interface VersionRecord {
  offer: typeof depositOffers.$inferSelect;
  rateBands: CrmInterestRateBand[];
  version: typeof depositOfferVersions.$inferSelect;
  conditions?: (typeof depositOfferConditions.$inferSelect)[];
}

const editableStatuses = ["draft", "rejected"];

function decimalToScaledInteger(value: string): bigint {
  const [whole = "0", fraction = ""] = value.split(".");

  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
}

function rangesOverlap(
  firstFrom: bigint,
  firstTo: bigint | null,
  secondFrom: bigint,
  secondTo: bigint | null
): boolean {
  return (
    (firstTo === null || secondFrom <= firstTo) && (secondTo === null || firstFrom <= secondTo)
  );
}

function assertUnambiguousRates(rateBands: CrmInterestRateBand[]): void {
  for (let firstIndex = 0; firstIndex < rateBands.length; firstIndex += 1) {
    const first = rateBands[firstIndex]!;

    for (let secondIndex = firstIndex + 1; secondIndex < rateBands.length; secondIndex += 1) {
      const second = rateBands[secondIndex]!;

      if (
        first.currencyCode !== second.currencyCode ||
        first.rateKind !== second.rateKind ||
        first.conditionGroup !== second.conditionGroup
      ) {
        continue;
      }

      const amountOverlap = rangesOverlap(
        decimalToScaledInteger(first.amountFrom),
        first.amountTo === null ? null : decimalToScaledInteger(first.amountTo),
        decimalToScaledInteger(second.amountFrom),
        second.amountTo === null ? null : decimalToScaledInteger(second.amountTo)
      );
      const termOverlap =
        first.termFromDays <= second.termToDays && second.termFromDays <= first.termToDays;

      if (amountOverlap && termOverlap) {
        throw new ConflictException(
          `Rate bands ${first.publicId} and ${second.publicId} overlap for the same condition.`
        );
      }
    }
  }
}

function assertPublicationTerms(before: VersionRecord): void {
    const termsError = depositTermsError(readDepositTerms((before.version.extraConditions as Record<string, unknown> | null)?.terms), before.version.maxTermDays);
    if (termsError) throw new ConflictException(termsError);
    if ((before.version.extraConditions as Record<string, unknown> | null)?.draftRateBands != null) {
      throw new ConflictException("Finish the draft rate table before publication.");
    }
    for (const band of before.rateBands) {
      if (band.currencyCode !== before.version.currencyCode ||
          band.termFromDays < before.version.minTermDays || band.termToDays > before.version.maxTermDays ||
          decimalToScaledInteger(band.amountFrom) < decimalToScaledInteger(before.version.minAmount) ||
          (before.version.maxAmount !== null && (band.amountTo === null || decimalToScaledInteger(band.amountTo) > decimalToScaledInteger(before.version.maxAmount)))) {
        throw new ConflictException("Rate bands must fit the version currency, amount and term bounds.");
      }
    }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

@Injectable()
export class CrmOfferVersionsService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection
  ) {}

  async list(offerPublicId: string): Promise<CrmListResponse<CrmDepositOfferVersion>> {
    const offers = await this.connection.database
      .select({ id: depositOffers.id, publicId: depositOffers.publicId, slug: depositOffers.slug })
      .from(depositOffers)
      .where(and(eq(depositOffers.publicId, offerPublicId), isNull(depositOffers.archivedAt)))
      .limit(1);
    const offer = offers[0];

    if (offer === undefined) {
      throw new NotFoundException("Deposit offer was not found.");
    }

    const versions = await this.connection.database
      .select()
      .from(depositOfferVersions)
      .where(eq(depositOfferVersions.depositOfferId, offer.id))
      .orderBy(desc(depositOfferVersions.versionNumber))
      .limit(100);
    const rateMap = await this.loadRateBands(versions.map(({ id }) => id));
    const condMap = await this.loadConditions(versions.map(({ id }) => id));

    return {
      items: versions.map((version) =>
        versionView(
          version,
          { publicId: offer.publicId, slug: offer.slug },
          rateMap.get(version.id.toString()) ?? [],
          condMap.get(version.id.toString()) ?? []
        )
      )
    };
  }

  async get(offerPublicId: string, versionNumber: number): Promise<CrmDepositOfferVersion> {
    const record = await this.findVersion(offerPublicId, versionNumber);

    if (record === undefined) {
      throw new NotFoundException("Deposit offer version was not found.");
    }

    return this.toView(record);
  }

  async create(
    offerPublicId: string,
    input: VersionValuesInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositOfferVersion> {
    validateProductDraft(input.extraConditions, auth);
    const offers = await this.connection.database
      .select()
      .from(depositOffers)
      .where(and(eq(depositOffers.publicId, offerPublicId), isNull(depositOffers.archivedAt)))
      .limit(1);
    const offer = offers[0];

    if (offer === undefined) {
      throw new NotFoundException("Deposit offer was not found.");
    }

    return this.connection.database.transaction(async (transaction) => {
      await transaction.execute(
        sql`select id from catalog.deposit_offer where id = ${offer.id} for update`
      );
      const numberRows = await transaction
        .select({
          next: sql<number>`(coalesce(max(${depositOfferVersions.versionNumber}), 0) + 1)::int`
        })
        .from(depositOfferVersions)
        .where(eq(depositOfferVersions.depositOfferId, offer.id));
      const versionNumber = numberRows[0]?.next ?? 1;
      const { conditions, rateBands, ...versionData } = input;
      versionData.extraConditions = { ...versionData.extraConditions, ...(conditions === undefined ? {} : { conditions }) };
      const inserted = await transaction
        .insert(depositOfferVersions)
        .values({
          ...versionData,
          createdBy: auth.user.id,
          depositOfferId: offer.id,
          publicationStatus: "draft",
          updatedBy: auth.user.id,
          versionNumber
        })
        .returning();
      const version = inserted[0];

      if (version === undefined) {
        throw new Error("Deposit offer version insert did not return a record.");
      }

      if (conditions && conditions.length > 0) {
        await transaction.insert(depositOfferConditions).values(
          conditions.map((c, idx) => ({
            offerVersionId: version.id,
            title: c.title,
            description: c.description,
            displayPriority: c.displayPriority ?? idx
          }))
        );
      }

      const savedRates = rateBands?.length ? await transaction.insert(interestRateBands).values(
        rateBands.map((band) => ({ ...band, offerVersionId: version.id, currencyCode: version.currencyCode }))
      ).returning() : [];
      const view = versionView(
        version,
        { publicId: offer.publicId, slug: offer.slug },
        savedRates.map(rateBandView),
        conditions?.map((c, idx) => ({ ...c, displayPriority: c.displayPriority ?? idx })) ?? []
      );
      await transaction.insert(auditLogs).values({
        action: "catalog.version.created",
        actorUserId: auth.user.id,
        afterState: view,
        entityId: version.id,
        entityPublicId: offer.publicId,
        entityType: "catalog.deposit_offer_version",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });

      return view;
    });
  }

  async update(
    offerPublicId: string,
    versionNumber: number,
    input: VersionPatchInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositOfferVersion> {
    const before = await this.requireVersion(offerPublicId, versionNumber);
    validateProductDraft(input.extraConditions, auth);

    if (!editableStatuses.includes(before.version.publicationStatus)) {
      throw new ConflictException("Only draft or rejected versions can be edited.");
    }

    if (
      input.currencyCode !== undefined &&
      input.currencyCode !== before.version.currencyCode &&
      before.rateBands.length > 0 && input.rateBands === undefined
    ) {
      throw new ConflictException("Delete rate bands before changing the version currency.");
    }

    const { revision, conditions, rateBands, ...changes } = input;
    if (changes.extraConditions !== undefined || conditions !== undefined) {
      changes.extraConditions = {
        ...(before.version.extraConditions as Record<string, unknown> ?? {}),
        ...changes.extraConditions,
        ...(conditions === undefined ? {} : { conditions })
      };
    }
    const updated = await this.connection.database.transaction(async (transaction) => {
      // Lock and check before removing bands: their composite FK includes the currency.
      const [locked] = await transaction.select().from(depositOfferVersions)
        .where(eq(depositOfferVersions.id, before.version.id)).for("update");
      if (!locked || locked.revision !== revision || !editableStatuses.includes(locked.publicationStatus)) {
        throw new ConflictException("The offer version was changed by another user. Reload and try again.");
      }
      if (rateBands !== undefined) {
        await transaction.delete(interestRateBands).where(eq(interestRateBands.offerVersionId, before.version.id));
      }
      const rows = await transaction
        .update(depositOfferVersions)
        .set({
          ...changes,
          publicationStatus: "draft",
          reviewComment: null,
          reviewedAt: null,
          reviewedBy: null,
          revision: sql`${depositOfferVersions.revision} + 1`,
          submittedAt: null,
          submittedBy: null,
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(
          and(
            eq(depositOfferVersions.id, before.version.id),
            eq(depositOfferVersions.revision, revision),
            inArray(depositOfferVersions.publicationStatus, editableStatuses)
          )
        )
        .returning();
      const version = rows[0];

      if (version === undefined) {
        throw new ConflictException("The offer version was changed by another user. Reload and try again.");
      }

      if (conditions !== undefined) {
        await transaction
          .delete(depositOfferConditions)
          .where(eq(depositOfferConditions.offerVersionId, version.id));

        if (conditions.length > 0) {
          await transaction.insert(depositOfferConditions).values(
            conditions.map((c, idx) => ({
              offerVersionId: version.id,
              title: c.title,
              description: c.description,
              displayPriority: c.displayPriority ?? idx
            }))
          );
        }
      }

      let savedRates = before.rateBands;
      if (rateBands !== undefined) {
        savedRates = rateBands.length ? (await transaction.insert(interestRateBands).values(
          rateBands.map((band) => ({ ...band, offerVersionId: version.id, currencyCode: version.currencyCode }))
        ).returning()).map(rateBandView) : [];
      }
      const view = versionView(
        version,
        { publicId: before.offer.publicId, slug: before.offer.slug },
        savedRates,
        conditions?.map((c, idx) => ({ ...c, displayPriority: c.displayPriority ?? idx })) ?? before.conditions ?? []
      );
      await transaction.insert(auditLogs).values({
        action: "catalog.version.updated",
        actorUserId: auth.user.id,
        afterState: view,
        beforeState: this.toView(before),
        entityId: version.id,
        entityPublicId: before.offer.publicId,
        entityType: "catalog.deposit_offer_version",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });

      return view;
    });

    if (updated === undefined) {
      throw new ConflictException(
        "The offer version was changed by another user. Reload and try again."
      );
    }

    return updated;
  }

  async createRateBand(
    offerPublicId: string,
    versionNumber: number,
    versionRevision: bigint,
    input: RateBandValuesInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositOfferVersion> {
    const before = await this.requireEditableVersion(offerPublicId, versionNumber);

    try {
      const updated = await this.connection.database.transaction(async (transaction) => {
        const versionRows = await transaction
          .update(depositOfferVersions)
          .set({
            publicationStatus: "draft",
            reviewComment: null,
            reviewedAt: null,
            reviewedBy: null,
            revision: sql`${depositOfferVersions.revision} + 1`,
            submittedAt: null,
            submittedBy: null,
            updatedAt: new Date(),
            updatedBy: auth.user.id
          })
          .where(
            and(
              eq(depositOfferVersions.id, before.version.id),
              eq(depositOfferVersions.revision, versionRevision),
              inArray(depositOfferVersions.publicationStatus, editableStatuses)
            )
          )
          .returning();
        const version = versionRows[0];

        if (version === undefined) {
          return undefined;
        }

        const bandRows = await transaction
          .insert(interestRateBands)
          .values({
            ...input,
            currencyCode: version.currencyCode,
            offerVersionId: version.id
          })
          .returning();
        const band = bandRows[0];

        if (band === undefined) {
          throw new Error("Rate band insert did not return a record.");
        }

        const bands = [...before.rateBands, rateBandView(band)].sort(
          (first, second) =>
            first.displayPriority - second.displayPriority ||
            first.termFromDays - second.termFromDays
        );
        const view = versionView(
          version,
          { publicId: before.offer.publicId, slug: before.offer.slug },
          bands,
          before.conditions ?? []
        );
        await transaction.insert(auditLogs).values({
          action: "catalog.rate_band.created",
          actorUserId: auth.user.id,
          afterState: rateBandView(band),
          entityId: band.id,
          entityPublicId: band.publicId,
          entityType: "catalog.interest_rate_band",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });

        return view;
      });

      if (updated === undefined) {
        throw new ConflictException(
          "The offer version was changed by another user. Reload and try again."
        );
      }

      return updated;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException("An identical rate band already exists.");
      }

      throw error;
    }
  }

  async updateRateBand(
    offerPublicId: string,
    versionNumber: number,
    bandPublicId: string,
    input: RateBandPatchInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositOfferVersion> {
    const before = await this.requireEditableVersion(offerPublicId, versionNumber);
    const beforeBand = before.rateBands.find(({ publicId }) => publicId === bandPublicId);

    if (beforeBand === undefined) {
      throw new NotFoundException("Interest rate band was not found.");
    }

    const { revision, versionRevision, ...changes } = input;

    try {
      return await this.connection.database.transaction(async (transaction) => {
        const versionRows = await transaction
          .update(depositOfferVersions)
          .set({
            publicationStatus: "draft",
            reviewComment: null,
            reviewedAt: null,
            reviewedBy: null,
            revision: sql`${depositOfferVersions.revision} + 1`,
            submittedAt: null,
            submittedBy: null,
            updatedAt: new Date(),
            updatedBy: auth.user.id
          })
          .where(
            and(
              eq(depositOfferVersions.id, before.version.id),
              eq(depositOfferVersions.revision, versionRevision),
              inArray(depositOfferVersions.publicationStatus, editableStatuses)
            )
          )
          .returning();
        const version = versionRows[0];

        if (version === undefined) {
          throw new ConflictException(
            "The offer version was changed by another user. Reload and try again."
          );
        }

        const bandRows = await transaction
          .update(interestRateBands)
          .set({
            ...changes,
            revision: sql`${interestRateBands.revision} + 1`,
            updatedAt: new Date()
          })
          .where(
            and(
              eq(interestRateBands.publicId, bandPublicId),
              eq(interestRateBands.offerVersionId, version.id),
              eq(interestRateBands.revision, revision)
            )
          )
          .returning();
        const band = bandRows[0];

        if (band === undefined) {
          throw new ConflictException(
            "The rate band was changed by another user. Reload and try again."
          );
        }

        const afterBand = rateBandView(band);
        const bands = before.rateBands
          .map((item) => (item.publicId === bandPublicId ? afterBand : item))
          .sort(
            (first, second) =>
              first.displayPriority - second.displayPriority ||
              first.termFromDays - second.termFromDays
          );
        const view = versionView(
          version,
          { publicId: before.offer.publicId, slug: before.offer.slug },
          bands,
          before.conditions ?? []
        );
        await transaction.insert(auditLogs).values({
          action: "catalog.rate_band.updated",
          actorUserId: auth.user.id,
          afterState: afterBand,
          beforeState: beforeBand,
          entityId: band.id,
          entityPublicId: band.publicId,
          entityType: "catalog.interest_rate_band",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });

        return view;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException("An identical rate band already exists.");
      }

      throw error;
    }
  }

  async deleteRateBand(
    offerPublicId: string,
    versionNumber: number,
    bandPublicId: string,
    versionRevision: bigint,
    bandRevision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositOfferVersion> {
    const before = await this.requireEditableVersion(offerPublicId, versionNumber);
    const beforeBand = before.rateBands.find(({ publicId }) => publicId === bandPublicId);

    if (beforeBand === undefined) {
      throw new NotFoundException("Interest rate band was not found.");
    }

    return this.connection.database.transaction(async (transaction) => {
      const versionRows = await transaction
        .update(depositOfferVersions)
        .set({
          publicationStatus: "draft",
          reviewComment: null,
          reviewedAt: null,
          reviewedBy: null,
          revision: sql`${depositOfferVersions.revision} + 1`,
          submittedAt: null,
          submittedBy: null,
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(
          and(
            eq(depositOfferVersions.id, before.version.id),
            eq(depositOfferVersions.revision, versionRevision),
            inArray(depositOfferVersions.publicationStatus, editableStatuses)
          )
        )
        .returning();
      const version = versionRows[0];

      if (version === undefined) {
        throw new ConflictException(
          "The offer version was changed by another user. Reload and try again."
        );
      }

      const deleted = await transaction
        .delete(interestRateBands)
        .where(
          and(
            eq(interestRateBands.publicId, bandPublicId),
            eq(interestRateBands.offerVersionId, version.id),
            eq(interestRateBands.revision, bandRevision)
          )
        )
        .returning({ id: interestRateBands.id });

      if (deleted[0] === undefined) {
        throw new ConflictException(
          "The rate band was changed by another user. Reload and try again."
        );
      }

      await transaction.insert(auditLogs).values({
        action: "catalog.rate_band.deleted",
        actorUserId: auth.user.id,
        beforeState: beforeBand,
        entityId: deleted[0].id,
        entityPublicId: bandPublicId,
        entityType: "catalog.interest_rate_band",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });

      return versionView(
        version,
        { publicId: before.offer.publicId, slug: before.offer.slug },
        before.rateBands.filter(({ publicId }) => publicId !== bandPublicId),
        before.conditions ?? []
      );
    });
  }

  async submit(
    offerPublicId: string,
    versionNumber: number,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositOfferVersion> {
    const before = await this.requireVersion(offerPublicId, versionNumber);

    if (before.version.publicationStatus !== "draft") {
      throw new ConflictException("Only a draft version can be submitted for review.");
    }

    if (before.rateBands.length === 0) {
      throw new ConflictException("Add at least one interest rate band before review.");
    }

    if (before.version.sourceUrl === null || before.version.sourceCheckedAt === null) {
      throw new ConflictException("Source URL and source check time are required before review.");
    }

    assertUnambiguousRates(before.rateBands);
    assertPublicationTerms(before);

    return this.transition(
      before,
      revision,
      "in_review",
      {
        reviewComment: null,
        reviewedAt: null,
        reviewedBy: null,
        submittedAt: new Date(),
        submittedBy: auth.user.id
      },
      "catalog.version.submitted",
      auth,
      metadata
    );
  }

  async approve(
    offerPublicId: string,
    versionNumber: number,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositOfferVersion> {
    const before = await this.requireVersion(offerPublicId, versionNumber);

    if (before.version.publicationStatus !== "in_review") {
      throw new ConflictException("Only a version in review can be approved.");
    }

    return this.transition(
      before,
      revision,
      "approved",
      {
        reviewComment: null,
        reviewedAt: new Date(),
        reviewedBy: auth.user.id
      },
      "catalog.version.approved",
      auth,
      metadata
    );
  }

  async reject(
    offerPublicId: string,
    versionNumber: number,
    revision: bigint,
    comment: string,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositOfferVersion> {
    const before = await this.requireVersion(offerPublicId, versionNumber);

    if (before.version.publicationStatus !== "in_review") {
      throw new ConflictException("Only a version in review can be rejected.");
    }

    return this.transition(
      before,
      revision,
      "rejected",
      {
        reviewComment: comment,
        reviewedAt: new Date(),
        reviewedBy: auth.user.id
      },
      "catalog.version.rejected",
      auth,
      metadata
    );
  }

  async publish(
    offerPublicId: string,
    versionNumber: number,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositOfferVersion> {
    const before = await this.requireVersion(offerPublicId, versionNumber);

    if (
      before.version.publicationStatus === "published" &&
      before.offer.currentPublishedVersionId === before.version.id
    ) {
      return this.toView(before);
    }

    if (before.version.publicationStatus !== "approved") {
      throw new ConflictException("Only an approved version can be published.");
    }

    if (before.version.sourceUrl === null || before.version.sourceCheckedAt === null) {
      throw new ConflictException("Source URL and source check time are required for publication.");
    }

    if (before.rateBands.length === 0) {
      throw new ConflictException("At least one interest rate band is required for publication.");
    }

    assertUnambiguousRates(before.rateBands);
    assertPublicationTerms(before);

    const now = new Date();

    return this.connection.database.transaction(async (transaction) => {
      await transaction.execute(
        sql`select id from catalog.deposit_offer where id = ${before.offer.id} for update`
      );
      const lockedOffers = await transaction
        .select({ currentPublishedVersionId: depositOffers.currentPublishedVersionId })
        .from(depositOffers)
        .where(eq(depositOffers.id, before.offer.id))
        .limit(1);
      const currentPublishedVersionId = lockedOffers[0]?.currentPublishedVersionId ?? null;

      if (currentPublishedVersionId !== null && currentPublishedVersionId !== before.version.id) {
        const supersededRows = await transaction
          .update(depositOfferVersions)
          .set({
            publicationStatus: "archived",
            revision: sql`${depositOfferVersions.revision} + 1`,
            updatedAt: now,
            updatedBy: auth.user.id,
            validTo: now
          })
          .where(
            and(
              eq(depositOfferVersions.id, currentPublishedVersionId),
              eq(depositOfferVersions.publicationStatus, "published"),
              isNull(depositOfferVersions.validTo)
            )
          )
          .returning({
            id: depositOfferVersions.id,
            versionNumber: depositOfferVersions.versionNumber
          });
        const superseded = supersededRows[0];

        if (superseded !== undefined) {
          await transaction.insert(auditLogs).values({
            action: "catalog.version.superseded",
            actorUserId: auth.user.id,
            afterState: {
              publicationStatus: "archived",
              supersededByVersionNumber: before.version.versionNumber,
              versionNumber: superseded.versionNumber
            },
            entityId: superseded.id,
            entityPublicId: before.offer.publicId,
            entityType: "catalog.deposit_offer_version",
            ipAddress: metadata.ipAddress,
            requestId: metadata.requestId,
            userAgent: metadata.userAgent
          });
        }
      }

      const publishedRows = await transaction
        .update(depositOfferVersions)
        .set({
          publicationStatus: "published",
          publishedAt: now,
          publishedBy: auth.user.id,
          revision: sql`${depositOfferVersions.revision} + 1`,
          updatedAt: now,
          updatedBy: auth.user.id,
          validFrom: now,
          validTo: null
        })
        .where(
          and(
            eq(depositOfferVersions.id, before.version.id),
            eq(depositOfferVersions.revision, revision),
            eq(depositOfferVersions.publicationStatus, "approved")
          )
        )
        .returning();
      const version = publishedRows[0];

      if (version === undefined) {
        throw new ConflictException(
          "The offer version was changed by another user. Reload and try again."
        );
      }

      const snapshot = productDraft(version.extraConditions);
      if (snapshot) {
        const { revision: productRevision, ...fields } = snapshot;
        const products = await transaction.update(depositProducts).set({
          ...fields, status: "active", revision: sql`${depositProducts.revision} + 1`,
          updatedAt: now, updatedBy: auth.user.id
        }).where(and(eq(depositProducts.id, before.offer.depositProductId),
          eq(depositProducts.revision, productRevision), isNull(depositProducts.archivedAt))).returning();
        if (!products.length) throw new ConflictException("Product details changed. Reload the product before publishing.");
      }

      await transaction
        .update(depositOffers)
        .set({
          currentPublishedVersionId: version.id,
          revision: sql`${depositOffers.revision} + 1`,
          status: "active",
          updatedAt: now,
          updatedBy: auth.user.id
        })
        .where(eq(depositOffers.id, before.offer.id));

      const view = versionView(
        version,
        { publicId: before.offer.publicId, slug: before.offer.slug },
        before.rateBands,
        before.conditions ?? []
      );
      await transaction.insert(auditLogs).values({
        action: "catalog.version.published",
        actorUserId: auth.user.id,
        afterState: view,
        beforeState: this.toView(before),
        entityId: version.id,
        entityPublicId: before.offer.publicId,
        entityType: "catalog.deposit_offer_version",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });

      return view;
    });
  }

  async archive(
    offerPublicId: string,
    versionNumber: number,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositOfferVersion> {
    const before = await this.requireVersion(offerPublicId, versionNumber);

    if (before.version.publicationStatus === "archived") {
      return this.toView(before);
    }

    const now = new Date();

    return this.connection.database.transaction(async (transaction) => {
      await transaction.execute(
        sql`select id from catalog.deposit_offer where id = ${before.offer.id} for update`
      );
      const lockedOffers = await transaction
        .select({ currentPublishedVersionId: depositOffers.currentPublishedVersionId })
        .from(depositOffers)
        .where(eq(depositOffers.id, before.offer.id))
        .limit(1);
      const currentPublishedVersionId = lockedOffers[0]?.currentPublishedVersionId ?? null;
      const versionRows = await transaction
        .update(depositOfferVersions)
        .set({
          publicationStatus: "archived",
          revision: sql`${depositOfferVersions.revision} + 1`,
          updatedAt: now,
          updatedBy: auth.user.id,
          validTo:
            before.version.validFrom === null
              ? before.version.validTo
              : (before.version.validTo ?? now)
        })
        .where(
          and(
            eq(depositOfferVersions.id, before.version.id),
            eq(depositOfferVersions.revision, revision),
            sql`${depositOfferVersions.publicationStatus} <> 'archived'`
          )
        )
        .returning();
      const version = versionRows[0];

      if (version === undefined) {
        throw new ConflictException(
          "The offer version was changed by another user. Reload and try again."
        );
      }

      if (currentPublishedVersionId === version.id) {
        await transaction
          .update(depositOffers)
          .set({
            currentPublishedVersionId: null,
            revision: sql`${depositOffers.revision} + 1`,
            status: "draft",
            updatedAt: now,
            updatedBy: auth.user.id
          })
          .where(
            and(
              eq(depositOffers.id, before.offer.id),
              eq(depositOffers.currentPublishedVersionId, version.id)
            )
          );
      }

      const view = versionView(
        version,
        { publicId: before.offer.publicId, slug: before.offer.slug },
        before.rateBands,
        before.conditions ?? []
      );
      await transaction.insert(auditLogs).values({
        action: "catalog.version.archived",
        actorUserId: auth.user.id,
        afterState: view,
        beforeState: this.toView(before),
        entityId: version.id,
        entityPublicId: before.offer.publicId,
        entityType: "catalog.deposit_offer_version",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });

      return view;
    });
  }

  private async transition(
    before: VersionRecord,
    revision: bigint,
    status: string,
    fields: Partial<typeof depositOfferVersions.$inferInsert>,
    action: string,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositOfferVersion> {
    const expectedStatus = before.version.publicationStatus;
    const updated = await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .update(depositOfferVersions)
        .set({
          ...fields,
          publicationStatus: status,
          revision: sql`${depositOfferVersions.revision} + 1`,
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(
          and(
            eq(depositOfferVersions.id, before.version.id),
            eq(depositOfferVersions.revision, revision),
            eq(depositOfferVersions.publicationStatus, expectedStatus)
          )
        )
        .returning();
      const version = rows[0];

      if (version === undefined) {
        return undefined;
      }

      const view = versionView(
        version,
        { publicId: before.offer.publicId, slug: before.offer.slug },
        before.rateBands,
        before.conditions ?? []
      );
      await transaction.insert(auditLogs).values({
        action,
        actorUserId: auth.user.id,
        afterState: view,
        beforeState: this.toView(before),
        entityId: version.id,
        entityPublicId: before.offer.publicId,
        entityType: "catalog.deposit_offer_version",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });

      return view;
    });

    if (updated === undefined) {
      throw new ConflictException(
        "The offer version was changed by another user. Reload and try again."
      );
    }

    return updated;
  }

  private async requireEditableVersion(
    offerPublicId: string,
    versionNumber: number
  ): Promise<VersionRecord> {
    const record = await this.requireVersion(offerPublicId, versionNumber);

    if (!editableStatuses.includes(record.version.publicationStatus)) {
      throw new ConflictException("Rate bands can only be changed in draft or rejected versions.");
    }

    return record;
  }

  private async requireVersion(
    offerPublicId: string,
    versionNumber: number
  ): Promise<VersionRecord> {
    const record = await this.findVersion(offerPublicId, versionNumber);

    if (record === undefined) {
      throw new NotFoundException("Deposit offer version was not found.");
    }

    return record;
  }

  private async findVersion(
    offerPublicId: string,
    versionNumber: number
  ): Promise<VersionRecord | undefined> {
    const rows = await this.connection.database
      .select({ offer: depositOffers, version: depositOfferVersions })
      .from(depositOfferVersions)
      .innerJoin(depositOffers, eq(depositOffers.id, depositOfferVersions.depositOfferId))
      .where(
        and(
          eq(depositOffers.publicId, offerPublicId),
          isNull(depositOffers.archivedAt),
          eq(depositOfferVersions.versionNumber, versionNumber)
        )
      )
      .limit(1);
    const row = rows[0];

    if (row === undefined) {
      return undefined;
    }

    const rateMap = await this.loadRateBands([row.version.id]);
    const condMap = await this.loadConditions([row.version.id]);

    return {
      offer: row.offer,
      rateBands: rateMap.get(row.version.id.toString()) ?? [],
      conditions: condMap.get(row.version.id.toString()) ?? [],
      version: row.version
    };
  }

  private async loadRateBands(versionIds: bigint[]): Promise<Map<string, CrmInterestRateBand[]>> {
    if (versionIds.length === 0) {
      return new Map();
    }

    const rows = await this.connection.database
      .select()
      .from(interestRateBands)
      .where(inArray(interestRateBands.offerVersionId, versionIds))
      .orderBy(
        asc(interestRateBands.displayPriority),
        asc(interestRateBands.termFromDays),
        asc(interestRateBands.amountFrom)
      );
    const result = new Map<string, CrmInterestRateBand[]>();

    for (const row of rows) {
      const key = row.offerVersionId.toString();
      const current = result.get(key) ?? [];
      current.push(rateBandView(row));
      result.set(key, current);
    }

    return result;
  }

  private async loadConditions(
    versionIds: bigint[]
  ): Promise<Map<string, (typeof depositOfferConditions.$inferSelect)[]>> {
    if (versionIds.length === 0) {
      return new Map();
    }

    const rows = await this.connection.database
      .select()
      .from(depositOfferConditions)
      .where(inArray(depositOfferConditions.offerVersionId, versionIds))
      .orderBy(
        asc(depositOfferConditions.displayPriority),
        asc(depositOfferConditions.createdAt)
      );
    const result = new Map<string, (typeof depositOfferConditions.$inferSelect)[]>();

    for (const row of rows) {
      const key = row.offerVersionId.toString();
      const current = result.get(key) ?? [];
      current.push(row);
      result.set(key, current);
    }

    return result;
  }

  private toView(record: VersionRecord): CrmDepositOfferVersion {
    return versionView(
      record.version,
      { publicId: record.offer.publicId, slug: record.offer.slug },
      record.rateBands,
      record.conditions ?? []
    );
  }
}
