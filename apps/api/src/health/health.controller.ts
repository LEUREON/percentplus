import { Controller, Get, Inject, ServiceUnavailableException } from "@nestjs/common";
import type { HealthResponse } from "@bank-scanner/contracts/health";

import { DATABASE_CONNECTION } from "../database/database.tokens.js";

interface DatabaseProbe {
  check(): Promise<void>;
}

function baseHealthResponse(service: string): Omit<HealthResponse, "checks" | "status"> {
  return {
    service,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime())
  };
}

@Controller("health")
export class HealthController {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly database: DatabaseProbe
  ) {}

  @Get("live")
  liveness(): HealthResponse {
    return {
      ...baseHealthResponse("api"),
      checks: {},
      status: "ok"
    };
  }

  @Get("ready")
  async readiness(): Promise<HealthResponse> {
    const startedAt = performance.now();

    try {
      await this.database.check();

      return {
        ...baseHealthResponse("api"),
        checks: {
          database: {
            latencyMs: Math.round((performance.now() - startedAt) * 100) / 100,
            status: "up"
          }
        },
        status: "ok"
      };
    } catch {
      const response: HealthResponse = {
        ...baseHealthResponse("api"),
        checks: {
          database: {
            latencyMs: Math.round((performance.now() - startedAt) * 100) / 100,
            status: "down"
          }
        },
        status: "error"
      };

      throw new ServiceUnavailableException(response);
    }
  }
}
