"use client";

import type {
  ProductEditorValues,
  ProductOperation,
  ProductEarlyClosureValue
} from "@bank-scanner/contracts/product-editor";
import { useId } from "react";
import type { CrmBank, CrmDepositProduct } from "@bank-scanner/contracts/crm-catalog";
import { ProductBankPicker } from "./product-bank-picker";
import { ProductRatesTable } from "./product-rates-table";
import { ProductEarlyClosure } from "./product-early-closure";
import { ProductCurrency, ProductInterestFields } from "./product-payment-fields";
import { ProductActionLinks } from "./product-action-links";
import { ProductConditions } from "./product-conditions";
import { ProductOperations } from "./product-operations";
import { parseWholeAmount } from "../lib/product-rate-rows";
import "./deposit-product-form.css";

export type ProductOpeningChannel = "any" | "online" | "branch";

function changeAmount(raw: string, onChange: (value: number | null) => void) {
  const amount = parseWholeAmount(raw);
  if (amount !== undefined) onChange(amount);
}

export function DepositProductForm({
  banks,
  currencyCode,
  onCurrencyChange,
  interestPayment,
  accrualRules,
  onAccrualRulesChange,
  onInterestPaymentChange,
  actionLinks,
  onActionLinksChange,
  bankPublicId,
  onBankChange,
  productType,
  onProductTypeChange,
  name,
  onNameChange,
  openingChannel,
  onOpeningChannelChange,
  minAmountOnline,
  onMinAmountOnlineChange,
  minAmountBranch,
  onMinAmountBranchChange,
  residentOnly,
  onResidentOnlyChange,
  disabled,
  rates,
  onRatesChange,
  operations,
  onOperationChange,
  earlyClosure,
  onEarlyClosureChange,
  conditions,
  onConditionsChange
}: {
  conditions: ProductEditorValues["conditions"];
  onConditionsChange: (value: ProductEditorValues["conditions"]) => void;
  banks: CrmBank[];
  currencyCode: string;
  onCurrencyChange: (value: string) => void;
  interestPayment: ProductEditorValues["interestPayment"];
  accrualRules: ProductEditorValues["accrualRules"];
  onAccrualRulesChange: (value: NonNullable<ProductEditorValues["accrualRules"]>) => void;
  onInterestPaymentChange: (value: ProductEditorValues["interestPayment"]) => void;
  actionLinks: ProductEditorValues["actionLinks"];
  onActionLinksChange: (value: ProductEditorValues["actionLinks"]) => void;
  bankPublicId: string;
  onBankChange: (value: string) => void;
  productType: CrmDepositProduct["productType"];
  onProductTypeChange: (value: CrmDepositProduct["productType"]) => void;
  name: string;
  onNameChange: (value: string) => void;
  openingChannel: ProductOpeningChannel;
  onOpeningChannelChange: (value: ProductOpeningChannel) => void;
  minAmountOnline: number | null;
  onMinAmountOnlineChange: (value: number | null) => void;
  minAmountBranch: number | null;
  onMinAmountBranchChange: (value: number | null) => void;
  residentOnly: boolean;
  onResidentOnlyChange: (value: boolean) => void;
  disabled: boolean;
  rates: ProductEditorValues["rates"];
  onRatesChange: (rows: ProductEditorValues["rates"]) => void;
  operations: ProductEditorValues["operations"];
  onOperationChange: (
    key: keyof ProductEditorValues["operations"],
    patch: Partial<ProductOperation>
  ) => void;
  earlyClosure: ProductEarlyClosureValue;
  onEarlyClosureChange: (patch: Partial<ProductEarlyClosureValue>) => void;
}) {
  const typeId = useId();
  const openingId = useId();
  const residentId = useId();
  const isDeposit = productType === "deposit";
  return (
    <>
      <section className="deposit-basics" aria-label="Информация о продукте">
        <div className="deposit-fields">
          <ProductBankPicker
            banks={banks}
            value={bankPublicId}
            onChange={onBankChange}
            disabled={disabled}
          />
          <fieldset className="deposit-product-type" disabled={disabled}>
            <legend>Тип продукта</legend>
            <div className="deposit-product-type-options">
              <label>
                <input
                  type="radio"
                  name={typeId}
                  value="deposit"
                  checked={isDeposit}
                  onChange={() => onProductTypeChange("deposit")}
                />
                <span>Вклад</span>
              </label>
              <label>
                <input
                  type="radio"
                  name={typeId}
                  value="savings_account"
                  checked={!isDeposit}
                  onChange={() => onProductTypeChange("savings_account")}
                />
                <span>Накопительный счёт</span>
              </label>
            </div>
          </fieldset>
          <label className="deposit-field">
            <span>{isDeposit ? "Название вклада" : "Название счёта"}</span>
            <input
              type="text"
              value={name}
              onChange={(event) => onNameChange(event.target.value)}
              placeholder={isDeposit ? "Например, Надёжный" : "Например, Накопительный"}
              maxLength={500}
              disabled={disabled}
            />
          </label>
          <fieldset className="deposit-product-type" disabled={disabled}>
            <legend>Способ открытия</legend>
            <div className="deposit-product-type-options deposit-opening-options">
              {(
                [
                  ["any", "Любым способом"],
                  ["online", "Онлайн"],
                  ["branch", "В отделении"]
                ] as const
              ).map(([value, label]) => (
                <label key={value}>
                  <input
                    type="radio"
                    name={openingId}
                    value={value}
                    checked={openingChannel === value}
                    onChange={() => onOpeningChannelChange(value)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <ProductCurrency value={currencyCode} onChange={onCurrencyChange} disabled={disabled} />
          <div className={`deposit-minimum-amounts${openingChannel === "any" ? " has-both" : ""}`}>
            {openingChannel !== "branch" && (
              <label className="deposit-field">
                <span>Минимальная сумма онлайн{currencyCode ? `, ${currencyCode}` : ""}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={minAmountOnline ?? ""}
                  onChange={(event) => changeAmount(event.target.value, onMinAmountOnlineChange)}
                  placeholder="Например, 10000"
                  maxLength={16}
                  disabled={disabled}
                />
              </label>
            )}
            {openingChannel !== "online" && (
              <label className="deposit-field">
                <span>Минимальная сумма в отделении{currencyCode ? `, ${currencyCode}` : ""}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={minAmountBranch ?? ""}
                  onChange={(event) => changeAmount(event.target.value, onMinAmountBranchChange)}
                  placeholder="Например, 50000"
                  maxLength={16}
                  disabled={disabled}
                />
              </label>
            )}
          </div>
          <ProductInterestFields
            value={interestPayment}
            onChange={onInterestPaymentChange}
            disabled={disabled}
          />
          <ProductOperations
            isDeposit={isDeposit}
            disabled={disabled}
            values={operations}
            onChange={onOperationChange}
          />
          <fieldset
            className={`deposit-product-type product-operation is-${!residentOnly ? "available" : "unavailable"}`}
            disabled={disabled}
          >
            <legend>Оформление нерезидентам</legend>
            <div className="deposit-product-type-options">
              <label>
                <input
                  type="radio"
                  name={residentId}
                  checked={residentOnly}
                  onChange={() => onResidentOnlyChange(true)}
                />
                <span>Не предусмотрено</span>
              </label>
              <label>
                <input
                  type="radio"
                  name={residentId}
                  checked={!residentOnly}
                  onChange={() => onResidentOnlyChange(false)}
                />
                <span>Доступно</span>
              </label>
            </div>
          </fieldset>
          <ProductEarlyClosure
            isDeposit={isDeposit}
            disabled={disabled}
            value={earlyClosure}
            onChange={onEarlyClosureChange}
          />
          <ProductActionLinks
            value={actionLinks}
            onChange={onActionLinksChange}
            disabled={disabled}
          />
          <ProductConditions value={conditions} onChange={onConditionsChange} disabled={disabled} />
        </div>
      </section>
      <ProductRatesTable
        {...(accrualRules ? { accrualRules } : {})}
        onAccrualRulesChange={onAccrualRulesChange}
        currencyCode={currencyCode}
        rows={rates}
        onRowsChange={onRatesChange}
        isDeposit={isDeposit}
        disabled={disabled}
        bankName={banks.find((bank) => bank.publicId === bankPublicId)?.name ?? ""}
      />
    </>
  );
}
