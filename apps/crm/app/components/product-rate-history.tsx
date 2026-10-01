"use client";
import { useState } from "react";
import type { ProductRateRow } from "@bank-scanner/contracts/product-editor";
import { apiRequest } from "../lib/api";
import { ProductRatesTable } from "./product-rates-table";
interface Entry {
  revision: string;
  savedAt: string;
  rates: ProductRateRow[];
  currencyCode: string;
  productType: string;
}
interface History {
  items: Entry[];
  nextCursor: string | null;
}
export function ProductRateHistory({ publicId, bankName }: { publicId: string; bankName: string }) {
  const [items, setItems] = useState<Entry[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Entry | null>(null);
  async function load(more = false) {
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<History>(
        `/crm/product-editor-drafts/${publicId}/rate-history${more && cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`
      );
      setItems((old) => (more ? [...old, ...result.items] : result.items));
      setCursor(result.nextCursor);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось загрузить историю.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="rate-history deposit-panel"
      onToggle={(e) => {
        if (e.currentTarget.open && !items.length && !busy) void load();
      }}
    >
      <summary>История изменений ставок</summary>
      <p className="product-rate-card-hint">
        Снимки автосохранения. Открытие прошлой версии не меняет текущую карточку.
      </p>
      <button
        type="button"
        className="secondary-button"
        disabled={busy}
        onClick={() => void load()}
      >
        Обновить историю
      </button>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Загружаем историю…</p>}
      <div className="rate-history-list">
        {items.map((item) => (
          <button
            type="button"
            key={item.revision}
            className="secondary-button"
            onClick={() => setSelected(item)}
          >
            Версия {item.revision} · {new Date(item.savedAt).toLocaleString("ru-RU")}
          </button>
        ))}
      </div>
      {cursor && (
        <button
          type="button"
          disabled={busy}
          className="secondary-button"
          onClick={() => void load(true)}
        >
          Более ранние изменения
        </button>
      )}
      {selected && (
        <section aria-label={`История: версия ${selected.revision}`}>
          <h3>Версия {selected.revision} · Только просмотр</h3>
          <button type="button" className="secondary-button" onClick={() => setSelected(null)}>
            Закрыть просмотр версии
          </button>
          <ProductRatesTable
            rows={selected.rates}
            disabled
            onRowsChange={() => {}}
            bankName={bankName}
            currencyCode={selected.currencyCode}
            isDeposit={selected.productType === "deposit"}
          />
        </section>
      )}
    </details>
  );
}
