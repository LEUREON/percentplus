import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { BankReviewsResponse, CustomerBankReview } from "@bank-scanner/contracts/reviews";

import { parseSlug } from "../catalog/catalog-query.js";
import { CustomerAuthGuard } from "../customer-auth/customer-auth.guard.js";
import type { CustomerAuthenticatedRequest } from "../customer-auth/customer-auth.types.js";
import { CustomerCsrfGuard } from "../customer-auth/customer-csrf.guard.js";
import { parseBankReview } from "./bank-reviews.input.js";
import { BankReviewsService } from "./bank-reviews.service.js";

function userAgent(request: FastifyRequest): string | undefined {
  const value = request.headers["user-agent"];
  return typeof value === "string" ? value : undefined;
}

@Controller("banks/:bankSlug/reviews")
export class BankReviewsController {
  constructor(
    @Inject(BankReviewsService)
    private readonly reviewsService: BankReviewsService
  ) {}

  @Get()
  list(@Param("bankSlug") bankSlug: string): Promise<BankReviewsResponse> {
    return this.reviewsService.list(parseSlug(bankSlug, "Bank"));
  }

  @Get("mine")
  @UseGuards(CustomerAuthGuard)
  mine(
    @Param("bankSlug") bankSlug: string,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<CustomerBankReview | null> {
    return this.reviewsService.mine(parseSlug(bankSlug, "Bank"), request.customerAuth!);
  }

  @Post()
  @UseGuards(CustomerAuthGuard, CustomerCsrfGuard)
  create(
    @Param("bankSlug") bankSlug: string,
    @Body() body: unknown,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<CustomerBankReview> {
    const agent = userAgent(request);
    return this.reviewsService.create(
      parseSlug(bankSlug, "Bank"),
      parseBankReview(body),
      request.customerAuth!,
      {
        ipAddress: request.ip,
        requestId: request.id,
        ...(agent === undefined ? {} : { userAgent: agent })
      }
    );
  }
}
