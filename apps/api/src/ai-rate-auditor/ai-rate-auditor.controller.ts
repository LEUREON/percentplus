import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Query,
  Req,
  Patch,
  Post,
  UseGuards
} from "@nestjs/common";
import type {
  ApplyAiRateRequest,
  ApplyAiCardRequest,
  DismissAiComparisonRequest,
  RemoveAiConditionRequest,
  AiAuditorSettings,
  AiAuditStatusResponse,
  AiAuditVerdict,
  DepositAiConfig,
  TestConnectionRequest,
  TestConnectionResponse,
  UpdateDepositAiConfigRequest,
  VerifySingleDepositRequest
} from "@bank-scanner/contracts/ai-rate-auditor";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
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
  @UseGuards(CsrfGuard)
  @RequirePermissions("site.settings.manage")
  updateSettings(
    @Body() body: Partial<AiAuditorSettings>,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<AiAuditorSettings> {
    return this.service.updateSettings(body, request);
  }

  @Post("apply-rate")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.product.write", "catalog.version.publish")
  applyRate(@Body() body: ApplyAiRateRequest, @Req() request: CrmAuthenticatedRequest) {
    return this.service.applyRate(body, request);
  }

  @Post("apply-changes")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.product.write", "catalog.version.publish")
  applyChanges(@Body() body: ApplyAiCardRequest, @Req() request: CrmAuthenticatedRequest) {
    return this.service.applyChanges(body, request);
  }

  @Post("remove-condition")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.product.write", "catalog.version.publish")
  removeCondition(@Body() body: RemoveAiConditionRequest, @Req() request: CrmAuthenticatedRequest) {
    return this.service.removeCondition(body, request);
  }

  @Post("dismiss-comparison")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  dismissComparison(
    @Body() body: DismissAiComparisonRequest,
    @Req() request: CrmAuthenticatedRequest
  ) {
    return this.service.dismissComparison(body, request);
  }

  @Post("test-connection")
  @UseGuards(CsrfGuard)
  @RequirePermissions("site.settings.manage")
  testConnection(@Body() body: TestConnectionRequest): Promise<TestConnectionResponse> {
    return this.service.testConnection(body);
  }

  @Patch("deposits/:offerPublicId")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  updateDepositConfig(
    @Param("offerPublicId") offerPublicId: string,
    @Body() body: UpdateDepositAiConfigRequest
  ): Promise<DepositAiConfig> {
    return this.service.updateDepositConfig(offerPublicId, body);
  }

  @Post("verify-single")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  verifySingle(@Body() body: VerifySingleDepositRequest): Promise<AiAuditVerdict> {
    return this.service.verifySingleDeposit(body);
  }

  @Post("start-single")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  startSingle(@Body() body: VerifySingleDepositRequest): Promise<{ runId: string }> {
    return this.service.startSingleDeposit(body);
  }

  @Post("run-all")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  runAll(): Promise<{ runId: string }> {
    return this.service.runAllBatch("manual_batch");
  }

  @Post("start-bank")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  startBank(@Body() body: unknown): Promise<{ runId: string }> {
    return this.service.startBank(body);
  }

  @Post("retry-errors")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  retryErrors() {
    return this.service.runAllBatch("manual_batch", true);
  }

  @Get("run-progress")
  @RequirePermissions("catalog.read")
  async getRunProgress() {
    return {
      activeRun: await this.service.getActiveRunProgress()
    };
  }

  @Get("documents")
  @RequirePermissions("catalog.read")
  listDocuments(@Query("q") query?: string) {
    return this.service.listDocuments(query);
  }

  @Delete("documents/:publicId")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  async deleteDocument(@Param("publicId") id: string) {
    await this.service.deleteDocument(id);
    return { success: true };
  }

  @Post("documents")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  uploadDocument(@Body() body: unknown) {
    return this.service.uploadDocument(body);
  }

  @Post("cancel")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  async cancel() {
    await this.service.cancelRun();
    return { success: true };
  }

  @Delete("logs")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  async clearLogs(): Promise<{ success: boolean }> {
    await this.service.clearLogs();
    return { success: true };
  }

  @Delete("history")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  async clearHistory(): Promise<{ success: boolean }> {
    await this.service.clearHistory();
    return { success: true };
  }

  @Delete("results")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  async clearAllResults(): Promise<{ success: boolean }> {
    await this.service.clearAllResults();
    return { success: true };
  }

  @Delete("deposits/:offerPublicId/result")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  async clearDepositResult(
    @Param("offerPublicId") offerPublicId: string
  ): Promise<{ success: boolean }> {
    await this.service.clearDepositResult(offerPublicId);
    return { success: true };
  }

  @Post("deposits/:offerPublicId/clear-result")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.offer.write")
  async clearDepositResultPost(
    @Param("offerPublicId") offerPublicId: string
  ): Promise<{ success: boolean }> {
    await this.service.clearDepositResult(offerPublicId);
    return { success: true };
  }
}
