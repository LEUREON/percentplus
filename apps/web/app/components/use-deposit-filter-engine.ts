"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DepositFacetCatalog, FacetSelection } from "../../lib/deposit-facets";
import { DepositFilterIndex, type FilterInsight } from "../../lib/deposit-filter-index";
import type { DepositResultView } from "../../lib/deposit-result-view";

export function useDepositFilterEngine(
  catalog: DepositFacetCatalog,
  selection: FacetSelection,
  resultView: DepositResultView
) {
  const [failed, setFailed] = useState(false);
  const [response, setResponse] = useState<{
    key: string;
    catalog: DepositFacetCatalog;
    result: FilterInsight;
  } | null>(null);
  const worker = useRef<Worker | null>(null);
  const request = useRef(0);
  const currentKey = JSON.stringify([selection, resultView]);
  const useBackground = catalog.entries.length >= 2000 && !failed;
  const fallback = useMemo(
    () => (useBackground ? null : new DepositFilterIndex(catalog, resultView)),
    [catalog, useBackground, resultView]
  );
  const result = useMemo(() => fallback?.insights(selection) ?? null, [fallback, selection]);
  useEffect(() => {
    if (!useBackground) return;
    let instance: Worker;
    try {
      instance = new Worker(new URL("../../lib/deposit-filter.worker.ts", import.meta.url), {
        type: "module"
      });
    } catch {
      queueMicrotask(() => setFailed(true));
      return;
    }
    worker.current = instance;
    instance.onerror = () => {
      setFailed(true);
      instance.terminate();
    };
    return () => {
      instance.terminate();
      worker.current = null;
    };
  }, [catalog, useBackground, resultView]);
  useEffect(() => {
    if (!useBackground || !worker.current) return;
    const instance = worker.current;
    const requestId = ++request.current;
    instance.onmessage = (event: MessageEvent<{ requestId: number; result: FilterInsight }>) => {
      if (event.data.requestId === request.current)
        setResponse({ key: currentKey, catalog, result: event.data.result });
    };
    // Catalog is sent once per worker, selections afterwards are only a few bytes.
    const initialized = instance as Worker & { catalogInitialized?: boolean };
    instance.postMessage({
      ...(!initialized.catalogInitialized ? { catalog } : {}),
      requestId,
      resultView,
      selection
    });
    initialized.catalogInitialized = true;
  }, [catalog, selection, currentKey, useBackground, resultView]);
  return {
    result:
      result ??
      (response?.key === currentKey && response.catalog === catalog ? response.result : null),
    computing: !result && !(response?.key === currentKey && response.catalog === catalog)
  };
}
