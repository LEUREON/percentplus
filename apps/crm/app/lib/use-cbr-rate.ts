"use client";
import { useEffect, useState } from "react";

export interface CbrRateInfo {
  keyRate: number;
  asOf: string | null;
  isOverride: boolean;
  loading: boolean;
}

let cachedCbrRate: CbrRateInfo = {
  keyRate: 14,
  asOf: null,
  isOverride: false,
  loading: true
};

let fetchPromise: Promise<void> | null = null;

export function useCbrRate(): CbrRateInfo {
  const [data, setData] = useState<CbrRateInfo>(cachedCbrRate);

  useEffect(() => {
    if (!fetchPromise) {
      fetchPromise = fetch("/api/market-rates")
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (json?.keyRate?.value) {
            cachedCbrRate = {
              keyRate: Number(json.keyRate.value),
              asOf: json.keyRate.asOf ?? null,
              isOverride: Boolean(json.isOverride),
              loading: false
            };
          } else {
            cachedCbrRate = { ...cachedCbrRate, loading: false };
          }
        })
        .catch(() => {
          cachedCbrRate = { ...cachedCbrRate, loading: false };
        });
    }

    void fetchPromise.then(() => {
      setData({ ...cachedCbrRate });
    });
  }, []);

  return data;
}
