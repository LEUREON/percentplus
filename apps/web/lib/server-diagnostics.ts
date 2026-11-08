import {
  DIAGNOSTICS_SCHEMA,
  diagnosticError,
  diagnosticRequestId
} from "@bank-scanner/contracts/diagnostics";

export function logWebDiagnostic(
  event: string,
  fields: Record<string, string | number | undefined>
) {
  console.error(
    JSON.stringify({
      schema: DIAGNOSTICS_SCHEMA,
      at: new Date().toISOString(),
      component: "web",
      event,
      ...fields
    })
  );
}

export async function getPublicApiJson<T>(url: string, route: string): Promise<T | null> {
  let response: Response | undefined;
  const started = Date.now();
  try {
    response = await fetch(url, { cache: "no-store" });
    if (response.ok) return (await response.json()) as T;
    if (response.status >= 500)
      logWebDiagnostic("upstream_failure", {
        route,
        status: response.status,
        durationMs: Date.now() - started,
        requestId: diagnosticRequestId(response.headers?.get("x-request-id"))
      });
  } catch (error) {
    logWebDiagnostic("upstream_failure", {
      route,
      status: response?.status,
      durationMs: Date.now() - started,
      requestId: diagnosticRequestId(response?.headers?.get("x-request-id")),
      ...diagnosticError(error)
    });
  }
  return null;
}
