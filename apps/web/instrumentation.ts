import type { Instrumentation } from "next";
import {
  diagnosticDigest,
  diagnosticError,
  diagnosticRoute
} from "@bank-scanner/contracts/diagnostics";
import { logWebDiagnostic } from "./lib/server-diagnostics";

export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  logWebDiagnostic("request_error", {
    route: diagnosticRoute(context.routePath),
    method: request.method,
    kind: context.routeType,
    digest: diagnosticDigest(
      error && typeof error === "object" && "digest" in error ? error.digest : undefined
    ),
    ...diagnosticError(error)
  });
};
