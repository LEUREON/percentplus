import { ServiceUnavailableException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";

import { HealthController } from "./health.controller.js";

describe("HealthController", () => {
  it("reports liveness without touching PostgreSQL", () => {
    const check = vi.fn<() => Promise<void>>();
    const controller = new HealthController({ check });

    expect(controller.liveness()).toMatchObject({
      checks: {},
      service: "api",
      status: "ok"
    });
    expect(check).not.toHaveBeenCalled();
  });

  it("reports readiness when PostgreSQL responds", async () => {
    const controller = new HealthController({
      check: vi.fn().mockResolvedValue(undefined)
    });

    await expect(controller.readiness()).resolves.toMatchObject({
      checks: {
        database: {
          status: "up"
        }
      },
      status: "ok"
    });
  });

  it("returns a service unavailable error when PostgreSQL is down", async () => {
    const controller = new HealthController({
      check: vi.fn().mockRejectedValue(new Error("unavailable"))
    });

    try {
      await controller.readiness();
      throw new Error("Expected readiness to fail.");
    } catch (error) {
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as ServiceUnavailableException).getResponse()).toMatchObject({
        checks: {
          database: {
            status: "down"
          }
        },
        status: "error"
      });
    }
  });
});
