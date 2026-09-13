import { Body, Controller, Headers, HttpCode, Inject, Param, Post, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { BankComplaintAcceptedResponse } from "@bank-scanner/contracts/complaints";

import { parseSlug } from "../catalog/catalog-query.js";
import { parseBankComplaint, parseComplaintIdempotencyKey } from "./bank-complaints.input.js";
import { BankComplaintsService } from "./bank-complaints.service.js";

@Controller("banks/:bankSlug/complaints")
export class BankComplaintsController {
  constructor(@Inject(BankComplaintsService) private readonly service: BankComplaintsService) {}

  @Post()
  @HttpCode(202)
  submit(
    @Param("bankSlug") bankSlug: string,
    @Body() body: unknown,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Req() request: FastifyRequest
  ): Promise<BankComplaintAcceptedResponse> {
    const userAgent = request.headers["user-agent"];
    return this.service.submit(
      parseSlug(bankSlug, "Bank"),
      parseBankComplaint(body),
      parseComplaintIdempotencyKey(idempotencyKey),
      {
        ipAddress: request.ip,
        requestId: request.id,
        ...(typeof userAgent === "string" ? { userAgent: userAgent.slice(0, 2_000) } : {})
      }
    );
  }
}
