"use client";
import type { ProductRateRow, ProductRateTier } from "@bank-scanner/contracts/product-editor";
import { PercentInput, WholeNumberInput, AmountInput } from "./product-rate-inputs";
import { dimensions, durationMode, rowTier, type Dimensions } from "../lib/product-rate-variants";
import { safeRandomUUID } from "../lib/safe-uuid";
import { CrmSelect } from "./crm-select";

export function RateDimensions({
  value,
  onChange
}: {
  value: Dimensions;
  onChange: (value: Dimensions) => void;
}) {
  return (
    <div className="rate-dimensions">
      {(
        [
          ["amount", "Зависит от суммы"],
          ["term", "Зависит от срока"],
          ["channel", "Разная онлайн и в отделении"]
        ] as const
      ).map(([key, label]) => (
        <label className="product-rate-capitalization" key={key}>
          <input
            type="checkbox"
            checked={value[key]}
            onChange={(e) => onChange({ ...value, [key]: e.target.checked })}
          />
          <span>{label}</span>
        </label>
      ))}
    </div>
  );
}
export function RateTierFields({
  tier,
  dims,
  currency,
  label,
  onChange,
  showRate = true
}: {
  tier: ProductRateTier;
  dims: Dimensions;
  currency: string;
  label: string;
  onChange: (patch: Partial<ProductRateTier>) => void;
  showRate?: boolean;
}) {
  return (
    <div className="rate-tier-fields">
      {dims.amount && (
        <>
          <label>
            <span>Сумма от, {currency}</span>
            <AmountInput
              label={`Сумма от — ${label}`}
              value={tier.amountFrom}
              placeholder="Без минимума"
              onChange={(amountFrom) => onChange({ amountFrom })}
            />
          </label>
          <label>
            <span>Сумма до, {currency}</span>
            <AmountInput
              label={`Сумма до — ${label}`}
              value={tier.amountTo}
              placeholder="Без ограничения"
              onChange={(amountTo) => onChange({ amountTo })}
            />
          </label>
        </>
      )}
      {dims.term && (
        <>
          <label>
            <span>Срок от, дней</span>
            <WholeNumberInput
              label={`Срок от — ${label}`}
              value={tier.termFromDays}
              placeholder="Например, 90"
              onChange={(termFromDays) => onChange({ termFromDays })}
            />
          </label>
          <label>
            <span>Срок до, дней</span>
            <WholeNumberInput
              label={`Срок до — ${label}`}
              value={tier.termToDays}
              placeholder="Без ограничения"
              onChange={(termToDays) => onChange({ termToDays })}
            />
          </label>
        </>
      )}
      {dims.channel && (
        <label>
          <span>Способ открытия</span>
          <CrmSelect
            block
            aria-label={`Способ открытия — ${label}`}
            value={tier.openingChannel}
            onChange={(e) =>
              onChange({ openingChannel: e.target.value as ProductRateTier["openingChannel"] })
            }
          >
            <option value="any">Любым способом</option>
            <option value="online">Онлайн</option>
            <option value="branch">В отделении</option>
          </CrmSelect>
        </label>
      )}
      {showRate && (
        <label>
          <span>Ставка, % годовых</span>
          <PercentInput
            label={`Ставка — ${label}`}
            value={tier.ratePercent}
            onChange={(ratePercent) => onChange({ ratePercent })}
          />
        </label>
      )}
    </div>
  );
}
export function CustomRateBounds({
  row,
  currency,
  onChange
}: {
  row: ProductRateRow;
  currency: string;
  onChange: (patch: Partial<ProductRateRow>) => void;
}) {
  const dims = dimensions([row]);
  return (
    <div className="rate-custom-bounds">
      <RateDimensions
        value={dims}
        onChange={(value) =>
          onChange({
            amountEnabled: value.amount,
            termEnabled: value.term,
            channelEnabled: value.channel
          })
        }
      />
      {[rowTier(row), ...(row.tiers ?? [])].map((tier, index) => (
        <div className="rate-tier" key={tier.id}>
          <RateTierFields
            tier={tier}
            dims={dims}
            currency={currency}
            label={`свой диапазон ${index + 1}`}
            showRate={durationMode(row) === "all" || durationMode(row) === "intro"}
            onChange={(patch) =>
              index === 0
                ? onChange({ ...rowTier(row), ...patch, id: row.id, termMode: "range" })
                : onChange({
                    tiers: row.tiers!.map((t) => (t.id === tier.id ? { ...t, ...patch } : t))
                  })
            }
          />
          {index > 0 && (
            <button
              type="button"
              className="product-rate-remove"
              onClick={() => onChange({ tiers: row.tiers!.filter((t) => t.id !== tier.id) })}
            >
              Удалить диапазон
            </button>
          )}
        </div>
      ))}
      {(dims.amount || dims.term || dims.channel) && (
        <button
          type="button"
          className="product-rate-add"
          disabled={(row.tiers?.length ?? 0) >= 99}
          onClick={() =>
            onChange({
              tiers: [
                ...(row.tiers ?? []),
                {
                  ...rowTier(row),
                  id: safeRandomUUID(),
                  amountFrom: null,
                  amountTo: null,
                  termFromDays: null,
                  termToDays: null,
                  ratePercent: null
                }
              ]
            })
          }
        >
          + Добавить диапазон
        </button>
      )}
    </div>
  );
}
