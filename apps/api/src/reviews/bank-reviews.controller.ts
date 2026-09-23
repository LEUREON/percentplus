import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { BankReviewsResponse, CustomerBankReview } from "@bank-scanner/contracts/reviews";

import { parseSlug } from "../catalog/catalog-query.js";
import { CustomerAuthGuard } from "../customer-auth/customer-auth.guard.js";
import type { CustomerAuthenticatedRequest } from "../customer-auth/customer-auth.types.js";
import { CustomerCsrfGuard } from "../customer-auth/customer-csrf.guard.js";
import {
  parseBankReview,
  parseBankReviewUpdate,
  parseReviewListQuery,
  parseReaction,
  parseComment
} from "./bank-reviews.input.js";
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
  list(
    @Param("bankSlug") bankSlug: string,
    @Query("sort") sort?: string,
    @Query("page") page?: string
  ): Promise<BankReviewsResponse> {
    return this.reviewsService.list(parseSlug(bankSlug, "Bank"), parseReviewListQuery(sort, page));
  }

  @Get("mine")
  @UseGuards(CustomerAuthGuard)
  mine(
    @Param("bankSlug") bankSlug: string,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<CustomerBankReview | null> {
    return this.reviewsService.mine(parseSlug(bankSlug, "Bank"), request.customerAuth!);
  }

  @Get("activity")
  @UseGuards(CustomerAuthGuard)
  activity(@Param("bankSlug") bankSlug: string, @Req() request: CustomerAuthenticatedRequest) {
    return this.reviewsService.activity(parseSlug(bankSlug, "Bank"), request.customerAuth!);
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

  @Patch(":publicId")
  @UseGuards(CustomerAuthGuard, CustomerCsrfGuard)
  update(
    @Param("bankSlug") bankSlug: string,
    @Param("publicId", new ParseUUIDPipe()) publicId: string,
    @Body() body: unknown,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<CustomerBankReview> {
    return this.reviewsService.updateOwn(
      parseSlug(bankSlug, "Bank"),
      publicId,
      parseBankReviewUpdate(body),
      request.customerAuth!,
      { ipAddress: request.ip, requestId: request.id }
    );
  }

  @Delete(":publicId")
  @HttpCode(204)
  @UseGuards(CustomerAuthGuard, CustomerCsrfGuard)
  deleteOwn(
    @Param("bankSlug") bankSlug: string,
    @Param("publicId", new ParseUUIDPipe()) publicId: string,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<void> {
    return this.reviewsService.deleteOwn(
      parseSlug(bankSlug, "Bank"),
      publicId,
      request.customerAuth!,
      { ipAddress: request.ip, requestId: request.id }
    );
  }

  @Post(":publicId/reactions")
  @HttpCode(204)
  @UseGuards(CustomerAuthGuard, CustomerCsrfGuard)
  setReviewReaction(
    @Param("publicId", new ParseUUIDPipe()) publicId: string,
    @Param("bankSlug") bankSlug: string,
    @Body() body: unknown,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<void> {
    return this.reviewsService.setReviewReaction(
      parseSlug(publicId, "Review"),
      parseReaction(body),
      request.customerAuth!,
      parseSlug(bankSlug, "Bank")
    );
  }

  @Post(":publicId/comments")
  @HttpCode(204)
  @UseGuards(CustomerAuthGuard, CustomerCsrfGuard)
  addComment(
    @Param("publicId", new ParseUUIDPipe()) publicId: string,
    @Param("bankSlug") bankSlug: string,
    @Body() body: unknown,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<void> {
    return this.reviewsService.addComment(
      parseSlug(publicId, "Review"),
      parseComment(body),
      request.customerAuth!,
      parseSlug(bankSlug, "Bank")
    );
  }

  @Delete("comments/:commentPublicId")
  @HttpCode(204)
  @UseGuards(CustomerAuthGuard, CustomerCsrfGuard)
  deleteComment(
    @Param("bankSlug") bankSlug: string,
    @Param("commentPublicId", new ParseUUIDPipe()) commentPublicId: string,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<void> {
    return this.reviewsService.deleteComment(
      parseSlug(bankSlug, "Bank"),
      commentPublicId,
      request.customerAuth!
    );
  }

  @Post("comments/:commentPublicId/reactions")
  @HttpCode(204)
  @UseGuards(CustomerAuthGuard, CustomerCsrfGuard)
  setCommentReaction(
    @Param("commentPublicId", new ParseUUIDPipe()) commentPublicId: string,
    @Param("bankSlug") bankSlug: string,
    @Body() body: unknown,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<void> {
    return this.reviewsService.setCommentReaction(
      parseSlug(commentPublicId, "Comment"),
      parseReaction(body),
      request.customerAuth!,
      parseSlug(bankSlug, "Bank")
    );
  }
}
