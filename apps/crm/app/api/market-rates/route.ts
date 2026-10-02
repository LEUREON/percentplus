export async function GET(): Promise<Response> {
  let overrideRate: number | null = null;
  try {
    const settingsRes = await fetch("http://127.0.0.1:4000/api/v1/site-settings/public", {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(2000)
    });
    if (settingsRes.ok) {
      const settingsData = await settingsRes.json();
      if (
        settingsData?.features?.cbrKeyRateOverride !== null &&
        settingsData?.features?.cbrKeyRateOverride !== undefined
      ) {
        overrideRate = Number(settingsData.features.cbrKeyRateOverride);
      }
    }
  } catch {}

  let marketData: { keyRate?: { asOf: string; value: number } | null } | null = null;
  try {
    const webRes = await fetch("http://127.0.0.1:3000/api/market-rates", {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(2000)
    });
    if (webRes.ok) {
      marketData = await webRes.json();
    }
  } catch {}

  const keyRate = overrideRate !== null
    ? { asOf: new Date().toISOString().slice(0, 10), value: overrideRate }
    : marketData?.keyRate ?? { asOf: new Date().toISOString().slice(0, 10), value: 14 };

  return Response.json({
    keyRate,
    isOverride: overrideRate !== null
  });
}
