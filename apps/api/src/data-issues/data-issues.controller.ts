import { Body, Controller, HttpCode, Inject, Param, Post, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";

import { parsePublicId } from "../catalog/catalog-query.js";
import { parseDepositOfferDataIssue } from "./data-issues.input.js";
import { DataIssuesService } from "./data-issues.service.js";

function metadata(request: FastifyRequest) {
  const userAgent = request.headers["user-agent"];
  return {
    ipAddress: request.ip,
    requestId: request.id,
    ...(typeof userAgent === "string" ? { userAgent } : {})
  };
}

@Controller("deposit-offers/:publicId/data-issues")
export class DataIssuesController {
  constructor(@Inject(DataIssuesService) private readonly service: DataIssuesService) {}

  @Post()
  @HttpCode(202)
  submit(@Param("publicId") publicId: string, @Body() body: unknown, @Req() request: FastifyRequest) {
    return this.service.submit(
      parsePublicId(publicId),
      parseDepositOfferDataIssue(body),
      metadata(request)
    );
  }
}
