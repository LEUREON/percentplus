"use client";

import { SiteErrorReport } from "./components/site-error-report";

export default function GlobalSiteError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="ru">
      <body>
        <SiteErrorReport digest={error.digest} reset={reset} />
      </body>
    </html>
  );
}
