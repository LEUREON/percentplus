"use client";

import { useState } from "react";
import { DIAGNOSTICS_SCHEMA, diagnosticDigest } from "@bank-scanner/contracts/diagnostics";

const staticRoutes = new Set([
  "/",
  "/account",
  "/auth",
  "/banks",
  "/consultation",
  "/cookies",
  "/deposits",
  "/favorites",
  "/financial-consultation",
  "/financial-selection",
  "/privacy",
  "/rates"
]);

function publicRoute(path: string) {
  if (staticRoutes.has(path)) return path;
  if (/^\/deposits\/[^/]+\/?$/.test(path)) return "/deposits/[publicId]";
  if (/^\/banks\/[^/]+\/?$/.test(path)) return "/banks/[slug]";
  return "unknown";
}

export function DownloadSiteDiagnostics({
  digest,
  reason = "page_failed"
}: {
  digest?: string | undefined;
  reason?: "page_failed" | "catalog_unavailable";
}) {
  const code = diagnosticDigest(digest);
  const [observedAt] = useState(() => new Date().toISOString());
  function download() {
    const at = new Date().toISOString();
    const report = {
      schema: DIAGNOSTICS_SCHEMA,
      at,
      observedAt,
      component: "web-browser",
      event: reason,
      route: publicRoute(window.location.pathname),
      ...(code ? { digest: code } : {})
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(report, null, 2)], {
        type: "application/json"
      })
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `procentplus-error-${at.slice(0, 10)}.json`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <button type="button" onClick={download}>
      Скачать диагностику
    </button>
  );
}

export function SiteErrorReport({
  digest,
  reset
}: {
  digest: string | undefined;
  reset: () => void;
}) {
  const code = diagnosticDigest(digest);
  return (
    <main style={{ maxWidth: 560, margin: "12vh auto", padding: 24, fontFamily: "system-ui" }}>
      <h1>Страница не загрузилась</h1>
      <p>Попробуйте открыть её ещё раз. Если ошибка повторяется, скачайте файл диагностики.</p>
      {code && (
        <p>
          Код ошибки <code>{code}</code>
        </p>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        <button type="button" onClick={reset}>
          Попробовать снова
        </button>
        <DownloadSiteDiagnostics digest={code} />
      </div>
    </main>
  );
}
