import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { parseApiEnvironment } from "@bank-scanner/config/runtime";

import { constantTimeHashEquals } from "./auth-crypto.js";
import { isAllowedOrigin } from "./origin-utils.js";
import type { CrmAuthenticatedRequest } from "./auth.types.js";

@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly allowedOrigin: string;

  constructor(@Inject(ConfigService) configService: ConfigService) {
    this.allowedOrigin = parseApiEnvironment({
      ...process.env,
      CRM_ORIGIN: configService.get<string>("CRM_ORIGIN")
    }).CRM_ORIGIN;
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<CrmAuthenticatedRequest>();
    let origin = request.headers.origin;
    if (!origin && request.headers.referer) {
      try {
        origin = new URL(request.headers.referer).origin;
      } catch {
        // ignore invalid referer
      }
    }
    const csrfToken = request.headers["x-csrf-token"];
    const expectedHash = request.crmAuth?.csrfTokenHash;

    if (!isAllowedOrigin(origin, this.allowedOrigin)) {
      console.error(`CSRF failed: origin mismatch. Expected ${this.allowedOrigin}, got ${origin}`);
      throw new ForbiddenException({
        code: "CSRF_ORIGIN_MISMATCH",
        message: "Адрес открытой CRM не совпадает с настройками сервера. Проверьте адрес CRM."
      });
    }
    if (typeof csrfToken !== "string") {
      console.error(`CSRF failed: missing token header`);
      throw new ForbiddenException({
        code: "CSRF_TOKEN_MISSING",
        message:
          "Не удалось подтвердить сессию CRM. Войдите в CRM в другой вкладке и повторите сохранение здесь."
      });
    }
    if (expectedHash === undefined) {
      console.error(`CSRF failed: missing expected hash in session`);
      throw new ForbiddenException({
        code: "CSRF_SESSION_MISSING",
        message:
          "Сессия CRM недоступна. Войдите в CRM в другой вкладке и повторите сохранение здесь."
      });
    }
    if (!constantTimeHashEquals(csrfToken, expectedHash)) {
      console.error(`CSRF failed: token hash mismatch`);
      throw new ForbiddenException({
        code: "CSRF_TOKEN_MISMATCH",
        message:
          "Сессия CRM изменилась. Войдите в CRM в другой вкладке и повторите сохранение здесь."
      });
    }

    return true;
  }
}
