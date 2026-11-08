"use client";

import type {
  ProductEditorValues,
  ProductOperation,
  ProductOpeningChannel,
  ProductEarlyClosureValue
} from "@bank-scanner/contracts/product-editor";
import { useId, type ReactNode } from "react";
import type { CrmBank, CrmDepositProduct } from "@bank-scanner/contracts/crm-catalog";
import { ProductBankPicker } from "./product-bank-picker";
import { ProductRatesTable } from "./product-rates-table";
import { ProductEarlyClosure } from "./product-early-closure";
import { ProductCurrency, ProductInterestFields } from "./product-payment-fields";
import { ProductActionLinks } from "./product-action-links";
import { ProductOperations } from "./product-operations";
import { AmountInput } from "./product-rate-inputs";
import "./deposit-product-form.css";

export function DepositProductForm({
  aiFill,
  banks,
  currencyCode,
  onCurrencyChange,
  interestPayment,
  accrualRules,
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
  minAmountAtm,
  onMinAmountAtmChange,
  onMinAmountBranchChange,
  residentOnly,
  onResidentOnlyChange,
  disabled,
  rates,
  onRatesChange,
  operations,
  onOperationChange,
  earlyClosure,
  onEarlyClosureChange
}: {
  aiFill?: ReactNode;
  banks: CrmBank[];
  currencyCode: string;
  onCurrencyChange: (value: string) => void;
  interestPayment: ProductEditorValues["interestPayment"];
  accrualRules: ProductEditorValues["accrualRules"];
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
  minAmountAtm: number | null;
  onMinAmountAtmChange: (value: number | null) => void;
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
          {aiFill && <div className="product-ai-fill-slot">{aiFill}</div>}
          <fieldset className="deposit-product-type" disabled={disabled}>
            <legend>Способ открытия</legend>
            <div className="deposit-product-type-options deposit-opening-options">
              {(
                [
                  ["any", "Несколько способов"],
                  ["online", "Онлайн"],
                  ["branch", "В отделении"],
                  ["atm", "В банкомате"]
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
            {(openingChannel === "any" || openingChannel === "online") && (
              <label className="deposit-field">
                <span>Минимальная сумма онлайн{currencyCode ? `, ${currencyCode}` : ""}</span>
                <AmountInput
                  label="Минимальная сумма онлайн"
                  value={minAmountOnline}
                  onChange={onMinAmountOnlineChange}
                  placeholder="Например, 10 000"
                  disabled={disabled}
                />
              </label>
            )}
            {(openingChannel === "any" || openingChannel === "branch") && (
              <label className="deposit-field">
                <span>Минимальная сумма в отделении{currencyCode ? `, ${currencyCode}` : ""}</span>
                <AmountInput
                  label="Минимальная сумма в отделении"
                  value={minAmountBranch}
                  onChange={onMinAmountBranchChange}
                  placeholder="Например, 50 000"
                  disabled={disabled}
                />
              </label>
            )}
            {(openingChannel === "any" || openingChannel === "atm") && (
              <label className="deposit-field">
                <span>Минимальная сумма в банкомате{currencyCode ? `, ${currencyCode}` : ""}</span>
                <AmountInput
                  label="Минимальная сумма в банкомате"
                  value={minAmountAtm}
                  onChange={onMinAmountAtmChange}
                  placeholder="Например, 10 000"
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
        </div>
      </section>
      <ProductRatesTable
        interestPayment={interestPayment}
        {...(accrualRules ? { accrualRules } : {})}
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
