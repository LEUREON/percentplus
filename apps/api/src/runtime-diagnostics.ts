import { BaseExceptionFilter, type HttpAdapterHost } from "@nestjs/core";
import { Catch, HttpException, type ArgumentsHost } from "@nestjs/common";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { randomUUID } from "node:crypto";
import {
  DIAGNOSTICS_SCHEMA,
  diagnosticError,
  diagnosticRoute
} from "@bank-scanner/contracts/diagnostics";

export const diagnosticFastifyOptions = {
  requestIdHeader: false as const,
  genReqId: () => randomUUID()
};

export function logDiagnostic(
  component: "api" | "automation",
  event: string,
  fields: Record<string, string | number | undefined>
) {
  console.error(
    JSON.stringify({
      schema: DIAGNOSTICS_SCHEMA,
      at: new Date().toISOString(),
      component,
      event,
      ...fields
    })
  );
}

type RequestWithRoute = { id: string; method: string; routeOptions?: { url?: string | undefined } };

function requestContext(request: RequestWithRoute) {
  return {
    requestId: request.id,
    method: request.method,
    route: diagnosticRoute(request.routeOptions?.url)
  };
}

export function registerDiagnosticHooks(
  fastify: ReturnType<ReturnType<NestFastifyApplication["getHttpAdapter"]>["getInstance"]>
) {
  fastify.addHook("onRequest", (request, reply, done) => {
    reply.header("x-request-id", request.id);
    done();
  });
  fastify.addHook("onResponse", (request, reply, done) => {
    if (reply.statusCode >= 500) {
      logDiagnostic("api", "http_failure", {
        ...requestContext(request),
        status: reply.statusCode,
        durationMs: Math.round(reply.elapsedTime)
      });
    }
    done();
  });
}

@Catch()
export class DiagnosticExceptionFilter extends BaseExceptionFilter {
  constructor(host: HttpAdapterHost) {
    super(host.httpAdapter);
  }

  override catch(error: unknown, host: ArgumentsHost) {
    const legacy = error as { statusCode?: unknown; message?: unknown } | null;
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : typeof legacy?.statusCode === "number" && typeof legacy.message === "string"
          ? legacy.statusCode
          : 500;
    if (status >= 500) {
      const request = host.switchToHttp().getRequest<RequestWithRoute>();
      logDiagnostic("api", "http_exception", {
        ...requestContext(request),
        status,
        ...diagnosticError(error)
      });
    }
    super.catch(error, host);
  }
}
