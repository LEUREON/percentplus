import { HttpException, Injectable } from "@nestjs/common";

interface Counter {
  count: number;
  expiresAt: number;
}

@Injectable()
export class ConsultationRateLimiterService {
  private readonly counters = new Map<string, Counter>();
  private readonly maximumEntries = 10_000;
  private readonly maximumRequests = 3;
  private readonly windowMilliseconds = 10 * 60 * 1_000;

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
          {
            detail: "Too many consultation requests. Please try again later.",
            status: 429,
            title: "Too many requests",
            type: "about:blank"
          },
          429
        );
      }
      current.count += 1;
      return;
    }

    if (this.counters.size >= this.maximumEntries) {
      for (const [storedKey, counter] of this.counters) {
        if (counter.expiresAt <= now) {
          this.counters.delete(storedKey);
        }
      }
      if (this.counters.size >= this.maximumEntries) {
        const oldest = this.counters.keys().next().value as string | undefined;
        if (oldest !== undefined) {
          this.counters.delete(oldest);
        }
      }
    }

    this.counters.set(key, { count: 1, expiresAt: now + this.windowMilliseconds });
  }
}
