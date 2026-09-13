import { createHash } from "node:crypto";

import { HttpException, Injectable } from "@nestjs/common";

interface AttemptWindow {
  count: number;
  resetAt: number;
}

@Injectable()
export class LoginRateLimiter {
  private readonly attempts = new Map<string, AttemptWindow>();
  private readonly limit = 5;
  private readonly windowMilliseconds = 15 * 60 * 1_000;

  private key(ipAddress: string, email: string): string {
    return createHash("sha256").update(`${ipAddress}\0${email}`).digest("hex");
  }

  consume(ipAddress: string, email: string): void {
    const now = Date.now();
    const key = this.key(ipAddress, email);
    const current = this.attempts.get(key);

    if (current === undefined || current.resetAt <= now) {
      this.attempts.set(key, { count: 1, resetAt: now + this.windowMilliseconds });
      return;
    }

    if (current.count >= this.limit) {
      throw new HttpException("Too many login attempts. Try again later.", 429);
    }

    current.count += 1;
  }

  reset(ipAddress: string, email: string): void {
    this.attempts.delete(this.key(ipAddress, email));
  }
}
