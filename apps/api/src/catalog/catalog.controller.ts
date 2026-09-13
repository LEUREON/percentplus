import { Controller, Get, Inject, NotFoundException, Param, Query } from "@nestjs/common";
import type {
  CursorPage,
  PublicBankDirectoryItem,
  PublicBankDetails,
  PublicDepositOfferDetails,
  PublicDepositOfferListItem,
  PublicDepositProductDetails,
  PublicInvestmentProduct
} from "@bank-scanner/contracts/catalog";

import {
  parseBankListQuery,
  parseDepositListQuery,
  parseInvestmentListQuery,
  parsePublicId,
  parseSlug
} from "./catalog-query.js";
import { CatalogService } from "./catalog.service.js";

@Controller()
export class CatalogController {
  constructor(@Inject(CatalogService) private readonly catalogService: CatalogService) {}

  @Get("banks")
  listBanks(@Query() query: Record<string, unknown>): Promise<CursorPage<PublicBankDirectoryItem>> {
    return this.catalogService.listBanks(parseBankListQuery(query));
  }

  @Get("banks/:bankSlug")
  async getBank(@Param("bankSlug") bankSlug: string): Promise<PublicBankDetails> {
    const bank = await this.catalogService.getBank(parseSlug(bankSlug, "Bank"));

    if (bank === undefined) {
      throw new NotFoundException("Bank was not found.");
    }

    return bank;
  }

  @Get("banks/:bankSlug/deposits")
  listBankDeposits(
    @Param("bankSlug") bankSlug: string,
    @Query() query: Record<string, unknown>
  ): Promise<CursorPage<PublicDepositOfferListItem>> {
    const parsedQuery = parseDepositListQuery(query);

    return this.catalogService.listDepositOffers({
      ...parsedQuery,
      bankSlugs: [parseSlug(bankSlug, "Bank")]
    });
  }

  @Get("deposits")
  listDeposits(
    @Query() query: Record<string, unknown>
  ): Promise<CursorPage<PublicDepositOfferListItem>> {
    return this.catalogService.listDepositOffers(parseDepositListQuery(query));
  }

  @Get("deposit-currencies")
  listDepositCurrencies(): Promise<string[]> {
    return this.catalogService.listDepositCurrencies();
  }

  @Get("deposits/:bankSlug/:depositSlug")
  async getDepositProduct(
    @Param("bankSlug") bankSlug: string,
    @Param("depositSlug") depositSlug: string
  ): Promise<PublicDepositProductDetails> {
    const product = await this.catalogService.getDepositProduct(
      parseSlug(bankSlug, "Bank"),
      parseSlug(depositSlug, "Deposit")
    );

    if (product === undefined) {
      throw new NotFoundException("Deposit product was not found.");
    }

    return product;
  }

  @Get("deposit-offers/:publicId")
  async getDepositOffer(@Param("publicId") publicId: string): Promise<PublicDepositOfferDetails> {
    const offer = await this.catalogService.getDepositOffer(parsePublicId(publicId));

    if (offer === undefined) {
      throw new NotFoundException("Deposit offer was not found.");
    }

    return offer;
  }

  @Get("investments")
  listInvestments(
    @Query() query: Record<string, unknown>
  ): Promise<CursorPage<PublicInvestmentProduct>> {
    return this.catalogService.listInvestmentProducts(parseInvestmentListQuery(query));
  }

  @Get("investments/:publicId")
  async getInvestment(@Param("publicId") publicId: string): Promise<PublicInvestmentProduct> {
    const product = await this.catalogService.getInvestmentProduct(parsePublicId(publicId));

    if (product === undefined) {
      throw new NotFoundException("Investment product was not found.");
    }

    return product;
  }
}
