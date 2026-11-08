"use client";

import { SiteErrorReport } from "./components/site-error-report";

export default function SiteError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <SiteErrorReport digest={error.digest} reset={reset} />;
}
