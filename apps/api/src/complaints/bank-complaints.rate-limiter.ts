import { HttpException, Injectable } from "@nestjs/common";

interface Counter {
  count: number;
  expiresAt: number;
}

@Injectable()
export class BankComplaintRateLimiterService {
  private readonly counters = new Map<string, Counter>();
  private readonly maximumRequests = 3;
  private readonly windowMilliseconds = 24 * 60 * 60 * 1_000;

  consume(ipAddress: string, phoneHash: string): void {
    this.consumeKey(`ip:${ipAddress}`);
    this.consumeKey(`phone:${phoneHash}`);
  }

  private consumeKey(key: string): void {
    const now = Date.now();
    const current = this.counters.get(key);
    if (current !== undefined && current.expiresAt > now) {
      if (current.count >= this.maximumRequests) {
        throw new HttpException(
          { detail: "Too many complaints. Please try again tomorrow.", status: 429 },
          429
        );
      }
      current.count += 1;
      return;
    }
    this.counters.set(key, { count: 1, expiresAt: now + this.windowMilliseconds });
  }
}
