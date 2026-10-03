"use client";

import {
  productActionUrl,
  visibleProductActionLinks,
  type ProductActionLink
} from "@bank-scanner/contracts/product-editor";
import { safeRandomUUID } from "../lib/safe-uuid";
import "./product-payment-fields.css";

export function ProductActionLinks({
  value,
  onChange,
  disabled
}: {
  value: ProductActionLink[];
  onChange: (value: ProductActionLink[]) => void;
  disabled: boolean;
}) {
  function update(id: string, patch: Partial<ProductActionLink>) {
    onChange(value.map((link) => (link.id === id ? { ...link, ...patch } : link)));
  }
  const cardLinks = visibleProductActionLinks(value, "card");
  const detailLinks = visibleProductActionLinks(value, "details");
  return (
    <fieldset className="deposit-product-type product-action-links" disabled={disabled}>
      <legend>Ссылки и кнопки</legend>
      <div className="product-payment-body">
        {value.map((link, index) => (
          <section
            key={link.id}
            className="product-action-link"
            aria-label={index === 0 ? "Основная кнопка" : "Дополнительная кнопка"}
          >
            <div className="product-action-heading">
              <h3>{index === 0 ? "Основная кнопка" : "Дополнительная кнопка"}</h3>
              {index > 0 && (
                <button
                  type="button"
                  className="product-condition-remove"
                  onClick={() => onChange(value.filter((item) => item.id !== link.id))}
                >
                  Удалить кнопку
                </button>
              )}
            </div>
            <label className="deposit-field">
              <span>Текст кнопки</span>
              <input
                value={link.label}
                maxLength={180}
                placeholder="Например, Подробнее об акции"
                onChange={(event) => update(link.id, { label: event.target.value })}
              />
            </label>
            <label className="deposit-field">
              <span>Ссылка</span>
              <input
                type="url"
                value={link.url}
                maxLength={8000}
                placeholder="https://…"
                onChange={(event) => update(link.id, { url: event.target.value })}
              />
            </label>
            {link.url && !productActionUrl(link.url) && (
              <p className="product-link-hint">
                Укажите полную ссылку, начиная с https:// или http://.
              </p>
            )}
            <label className="product-link-checkbox">
              <input
                type="checkbox"
                checked={link.showOnCard}
                onChange={(event) => update(link.id, { showOnCard: event.target.checked })}
              />
              <span>Показывать на карточке</span>
            </label>
          </section>
        ))}
        {value.length < 2 && (
          <button
            type="button"
            className="secondary-button product-link-add"
            onClick={() =>
              onChange([
                ...value,
                {
                  id: safeRandomUUID(),
                  label: value.length ? "" : "На сайт банка",
                  url: "",
                  showOnCard: value.length === 0
                }
              ])
            }
          >
            + {value.length ? "Добавить ещё одну кнопку" : "Добавить кнопку"}
          </button>
        )}
        <p className="product-link-hint">
          В полной информации показываются все заполненные кнопки.
        </p>
        {detailLinks.length > 0 && (
          <div className="product-link-preview" aria-label="Предпросмотр кнопок">
            {(
              [
                ["На карточке", cardLinks],
                ["В полной информации", detailLinks]
              ] as const
            ).map(([title, links]) => (
              <div key={title}>
                <h3>{title}</h3>
                <div className="product-link-preview-buttons">
                  {links.length ? (
                    links.map((link) => (
                      <span className="product-link-preview-button" key={link.id}>
                        {link.label}
                      </span>
                    ))
                  ) : (
                    <span className="product-link-hint">Кнопки не выбраны</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </fieldset>
  );
}
