export type HealthStatus = "ok" | "error";
export type DependencyStatus = "up" | "down";

export interface HealthCheck {
  latencyMs: number;
  status: DependencyStatus;
}

export interface HealthResponse {
  checks: Record<string, HealthCheck>;
  service: string;
  status: HealthStatus;
  timestamp: string;
  uptimeSeconds: number;
}
