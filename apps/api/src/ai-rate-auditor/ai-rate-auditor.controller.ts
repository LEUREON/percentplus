import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  UseGuards
} from "@nestjs/common";
import type {
  AiAuditorSettings,
  AiAuditStatusResponse,
  AiAuditVerdict,
  DepositAiConfig,
  TestConnectionRequest,
  TestConnectionResponse,
  UpdateDepositAiConfigRequest,
  VerifySingleDepositRequest
} from "@bank-scanner/contracts/ai-rate-auditor";
import { CrmAuthGuard } from "../auth/crm-auth.guard.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { RequirePermissions } from "../auth/require-permissions.decorator.js";
import { AiRateAuditorService } from "./ai-rate-auditor.service.js";

@Controller("crm/ai-rate-auditor")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class AiRateAuditorController {
  constructor(
    @Inject(AiRateAuditorService)
    private readonly service: AiRateAuditorService
  ) {}

  @Get("status")
  @RequirePermissions("catalog.read")
  getStatus(): Promise<AiAuditStatusResponse> {
    return this.service.getStatus();
  }

  @Patch("settings")
  @RequirePermissions("catalog.offer.write")
  updateSettings(@Body() body: Partial<AiAuditorSettings>): Promise<AiAuditorSettings> {
    return this.service.updateSettings(body);
  }

  @Post("test-connection")
  @RequirePermissions("catalog.offer.write")
  testConnection(@Body() body: TestConnectionRequest): Promise<TestConnectionResponse> {
    return this.service.testConnection(body);
  }

  @Patch("deposits/:offerPublicId")
  @RequirePermissions("catalog.offer.write")
  updateDepositConfig(
    @Param("offerPublicId") offerPublicId: string,
    @Body() body: UpdateDepositAiConfigRequest
  ): Promise<DepositAiConfig> {
    return this.service.updateDepositConfig(offerPublicId, body);
  }

  @Post("verify-single")
  @RequirePermissions("catalog.offer.write")
  verifySingle(@Body() body: VerifySingleDepositRequest): Promise<AiAuditVerdict> {
    return this.service.verifySingleDeposit(body);
  }

  @Post("run-all")
  @RequirePermissions("catalog.offer.write")
  runAll(): Promise<{ runId: string }> {
    return this.service.runAllBatch("manual_batch");
  }

  @Get("run-progress")
  @RequirePermissions("catalog.read")
  getRunProgress() {
    return {
      activeRun: this.service.getActiveRunProgress()
    };
  }

  @Delete("logs")
  @RequirePermissions("catalog.offer.write")
  async clearLogs(): Promise<{ success: boolean }> {
    await this.service.clearLogs();
    return { success: true };
  }
}
