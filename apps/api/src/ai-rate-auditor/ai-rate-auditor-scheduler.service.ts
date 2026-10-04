import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { AiRateAuditorService } from "./ai-rate-auditor.service.js";

@Injectable()
export class AiRateAuditorSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiRateAuditorSchedulerService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(@Inject(AiRateAuditorService) private readonly auditorService: AiRateAuditorService) {}

  onModuleInit() {
    this.logger.log("AI Rate Auditor background scheduler initialized");
    // Run tick every 60 seconds
    this.timer = setInterval(() => {
      void this.checkScheduleTick();
    }, 60000);
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async checkScheduleTick(): Promise<void> {
    try {
      const status = await this.auditorService.getStatus();
      const sched = status.settings?.schedule;
      if (!sched || !sched.enabled) return;

      const now = new Date();
      // Format as YYYY-MM-DD
      const dateKey = now.toISOString().slice(0, 10);

      // Check time match: schedule.timeOfDay (e.g. "04:00")
      const [hStr, mStr] = (sched.timeOfDay || "04:00").split(":");
      const schedHour = parseInt(hStr || "4", 10);
      const schedMinute = parseInt(mStr || "0", 10);

      const currentHour = now.getHours();
      const currentMinute = now.getMinutes();

      // Check if current hour and minute match (within same minute)
      if (currentHour === schedHour && currentMinute === schedMinute) {
        const lastChecked = await this.auditorService.getLastScheduledRunDateKey();
        if (lastChecked === dateKey) {
          // Already triggered today
          return;
        }

        // Check frequency rules
        if (sched.frequency === "weekly") {
          const isoDay = now.getDay() === 0 ? 7 : now.getDay();
          const allowedDays = sched.daysOfWeek?.length ? sched.daysOfWeek : [1, 2, 3, 4, 5];
          if (!allowedDays.includes(isoDay)) return;
        } else if (sched.frequency === "monthly") {
          const dayOfMonth = Math.min(Math.max(sched.dayOfMonth || 1, 1), 28);
          if (now.getDate() !== dayOfMonth) return;
        }

        await this.auditorService.setLastScheduledRunDateKey(dateKey);
        this.logger.log(`Triggering scheduled rate audit according to schedule (${sched.frequency} at ${sched.timeOfDay})`);
        await this.auditorService.runAllBatch("schedule");
      }
    } catch (err) {
      this.logger.error(`Error in scheduler tick: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
