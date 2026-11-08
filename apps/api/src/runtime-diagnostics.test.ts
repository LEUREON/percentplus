import "reflect-metadata";
import { Controller, Get, Module, NotFoundException } from "@nestjs/common";
import { HttpAdapterHost, NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { expect, it, vi } from "vitest";
import {
  DiagnosticExceptionFilter,
  diagnosticFastifyOptions,
  registerDiagnosticHooks
} from "./runtime-diagnostics.js";

@Controller("diagnostic-test")
class TestController {
  @Get("failing/:id")
  fail() {
    throw Object.assign(new Error("SECRET_ERROR_TEXT"), { code: "ECONNREFUSED" });
  }

  @Get("missing")
  missing() {
    throw new NotFoundException();
  }
}

@Module({ controllers: [TestController] })
class TestModule {}

it("correlates a 500 with its exception using the response ID without logging inputs", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const adapter = new FastifyAdapter(diagnosticFastifyOptions);
  const app = await NestFactory.create<NestFastifyApplication>(TestModule, adapter, {
    logger: false
  });
  registerDiagnosticHooks(app.getHttpAdapter().getInstance());
  app.useGlobalFilters(new DiagnosticExceptionFilter(app.get(HttpAdapterHost)));
  try {
    await app.init();
    const response = await app.inject({
      method: "GET",
      url: "/diagnostic-test/failing/SECRET_ID?key=SECRET_QUERY",
      headers: { "request-id": "SECRET_HEADER", "x-request-id": "SECRET_HEADER" }
    });
    expect(response.statusCode).toBe(500);
    const id = response.headers["x-request-id"];
    expect(id).toMatch(/^[a-f0-9-]{36}$/);
    const records = log.mock.calls.map(([line]) => JSON.parse(String(line)));
    expect(records).toEqual([
      expect.objectContaining({
        event: "http_exception",
        requestId: id,
        errorCode: "ECONNREFUSED"
      }),
      expect.objectContaining({
        event: "http_failure",
        requestId: id,
        status: 500,
        durationMs: expect.any(Number)
      })
    ]);
    expect(records.every((record) => record.route === "/diagnostic-test/failing/:id")).toBe(true);
    expect(JSON.stringify(records)).not.toContain("SECRET");
    log.mockClear();
    const missing = await app.inject({ method: "GET", url: "/diagnostic-test/missing" });
    expect(missing.statusCode).toBe(404);
    expect(log).not.toHaveBeenCalled();
  } finally {
    await app.close();
    log.mockRestore();
  }
});
