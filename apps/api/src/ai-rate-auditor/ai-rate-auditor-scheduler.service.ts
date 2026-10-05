import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit
} from "@nestjs/common";
import { AiRateAuditorService } from "./ai-rate-auditor.service.js";
@Injectable()
export class AiRateAuditorSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiRateAuditorSchedulerService.name);
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;
  constructor(
    @Inject(AiRateAuditorService) private readonly auditorService: AiRateAuditorService
  ) {}
  onModuleInit() {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), 30000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  private async tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.auditorService.recoverInterruptedRuns();
      await this.auditorService.checkSchedule();
    } catch {
      this.logger.error(
        "Не удалось выполнить расписание ИИ анализа: проверьте БД, миграции и настройки"
      );
    } finally {
      this.ticking = false;
    }
  }
}
