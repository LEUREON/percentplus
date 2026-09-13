import { createHash } from "node:crypto";

import { HttpException, Injectable } from "@nestjs/common";

interface AttemptWindow {
  count: number;
  resetAt: number;
}

@Injectable()
export class CustomerAuthRateLimiter {
  private readonly attempts = new Map<string, AttemptWindow>();
  private readonly limit = 8;
  private readonly maximumEntries = 20_000;
  private readonly windowMilliseconds = 15 * 60 * 1_000;

  consume(ipAddress: string, email: string): void {
    const now = Date.now();
    const key = createHash("sha256").update(`${ipAddress}\0${email}`).digest("hex");
    const current = this.attempts.get(key);

    if (current === undefined || current.resetAt <= now) {
      if (this.attempts.size >= this.maximumEntries) {
        const oldest = this.attempts.keys().next().value as string | undefined;
        if (oldest !== undefined) this.attempts.delete(oldest);
      }
      this.attempts.set(key, { count: 1, resetAt: now + this.windowMilliseconds });
      return;
    }

    if (current.count >= this.limit) {
      throw new HttpException("Too many authentication attempts. Try again later.", 429);
    }

    current.count += 1;
  }

  reset(ipAddress: string, email: string): void {
    const key = createHash("sha256").update(`${ipAddress}\0${email}`).digest("hex");
    this.attempts.delete(key);
  }
}
