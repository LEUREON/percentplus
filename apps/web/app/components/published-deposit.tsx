"use client";

import { MoneyInput } from "@bank-scanner/ui/money-input";
import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PublicDepositOfferListItem } from "@bank-scanner/contracts/catalog";
import type { ProductEditorValues, ProductRateRow } from "@bank-scanner/contracts/product-editor";
import {
  normalizeProductEditorValues,
  groupProductRates,
  productModalPath,
  productRateKind,
  visibleProductActionLinks
} from "@bank-scanner/contracts/product-editor";
import {
  editorEstimate as editorCalculation,
  rateAccrualRules,
  accrualBalanceLabel,
  followingRateLabel,
  matchingEditorRows,
  minimumRateAmount,
  headlineRate,
  rateDurationMode,
  rowTitle,
  earlyClosureText,
  effectiveOpeningChannel,
  formatCbrFormula,
  rateConditionContent
} from "@bank-scanner/contracts/product-editor-public";
import {
  currentOpeningDate,
  calculationDayLabel,
  formatPeriodDurationText,
  calculationHorizon,
  rateCanChange,
  calculationRateCanChange
} from "@bank-scanner/contracts/product-editor-periods";
import { formatCurrency } from "../../lib/currency";
import {
  operationContent,
  interestContent,
  descriptionLines
} from "../../lib/product-detail-content";
import { publishedCalculation } from "../../lib/published-deposit";
import { DepositTaxNote } from "./deposit-tax-note";
import { SummaryItem, DetailCard, DepositSecondaryActions } from "./deposit-detail-presentation";
import type { SystemIconName } from "./system-icon";
import { BankMark } from "./bank-mark";
import { SystemIcon } from "./system-icon";
import { Button } from "./ui/button";
import "./published-deposit.css";
type Item = PublicDepositOfferListItem;
const percentage = (n: number) =>
  new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 4 }).format(n);
const rowDays = (v: ProductEditorValues, r: ProductRateRow) =>
  v.productType === "savings_account"
    ? 30
    : r.termMode === "exact"
      ? (r.termFromDays ?? 30)
      : (r.calculationDays ?? r.termFromDays ?? 30);
const channelLabel = (c: string) =>
  c === "online" ? "Онлайн" : c === "branch" ? "В отделении" :
    c === "atm" ? "В банкомате" : "Онлайн и в отделении";
const amountLabel = (amount: number | null, currency: string) =>
  amount === null || !Number.isFinite(amount) ? "Не указана" : formatCurrency(amount, currency);
function initialRow(item: Item, amount: number) {
  return (
    publishedCalculation(item, amount)?.row ??
    item.offer.editorValues?.rates.find((row) => item.offer.editorRateIds?.includes(row.id)) ??
    null
  );
}
function rateCaption(r: ProductRateRow) {
  return rateDurationMode(r) === "periods"
    ? "годовых сначала"
    : rateDurationMode(r) === "custom"
      ? "по условиям"
      : "годовых";
}
function PublicLinks({
  values,
  surface
}: {
  values: ProductEditorValues;
  surface: "card" | "details";
}) {
  return (
    <div className="deposit-public-links">
      {visibleProductActionLinks(values.actionLinks, surface).map((l, index) => (
        <Button
          key={l.id}
          href={l.url}
          rel="nofollow noreferrer"
          target="_blank"
          variant={surface === "card" || index > 0 ? "secondary" : "primary"}
          className={surface === "card" ? "deposit-bank-link" : "deposit-details-primary-action"}
        >
          {l.label}
        </Button>
      ))}
    </div>
  );
}
function Feature({
  title,
  text,
  description,
  warning = false
}: {
  title: string;
  text: string;
  description?: string;
  warning?: boolean;
}) {
  const icons: Record<string, SystemIconName> = {
    "Где открыть": "bank",
    Валюта: "wallet",
    "Минимальная сумма онлайн": "wallet",
    "Минимальная сумма в отделении": "wallet",
    Пополнение: "refresh",
    "Частичное снятие": "wallet",
    Пролонгация: "refresh",
    "Начисление процентов": "calendar",
    "Куда поступают": "wallet"
  };
  return (
    <DetailCard
      item={{
        label: title,
        value: text || "Не указано",
        description,
        icon: icons[title] ?? (warning ? "warning" : "info"),
        tone: warning ? "warning" : "info"
      }}
    />
  );
}
function PeriodDescription({ row, values }: { row: ProductRateRow; values: ProductEditorValues }) {
  return (
    <>
      {(row.periods ?? []).map((p, i) => (
        <span key={p.id}>
          {i > 0 ? " → " : ""}
          {formatPeriodDurationText(p.duration, p.unit, i)}:{" "}
          {p.rateSource === "base"
            ? "базовая ставка"
            : p.rateSource === "row"
              ? rowTitle(values.rates.find((r) => r.id === p.sourceRowId) ?? row)
              : p.ratePercent === null
                ? "не указана"
                : `${percentage(p.ratePercent)}%`}
          {p.unit === "calendar_months"
            ? p.countStartMonth
              ? " (месяц открытия — первый)"
              : " (остаток месяца + полные месяцы)"
            : ""}
        </span>
      ))}
    </>
  );
}
function Info({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="deposit-details-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}
function RateChoiceDescription({
  row,
  common
}: {
  row: ProductRateRow;
  common: ProductEditorValues["conditions"];
}) {
  const { summary } = rateConditionContent(row, common);
  return summary ? <small>{summary}</small> : null;
}
export function PublishedDepositInformation({
  item,
  amount = 500000,
  onClose
}: {
  item: Item;
  amount?: number;
  onClose?: () => void;
}) {
  const v = normalizeProductEditorValues(item.offer.editorValues!);
  const first = initialRow(item, amount) ?? v.rates[0]!;
  const isDeposit = v.productType === "deposit";
  const [money, setMoney] = useState(amount);
  const [rowId, setRowId] = useState(first.id);
  const [requestedDays, setDays] = useState(
    !isDeposit ? 30 : (item.offer.editorTermDays ?? rowDays(v, first))
  );
  const [openingDate, setOpeningDate] = useState(currentOpeningDate);
  useEffect(() => {
    const refresh = () => setOpeningDate(currentOpeningDate());
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const channel = item.offer.editorChannel ?? v.openingChannel;
  const selected = v.rates.find((r) => r.id === rowId) ?? v.rates[0]!;
  const selectedChannel = effectiveOpeningChannel(v, selected);
  const horizon = calculationHorizon(
    selected,
    v.productType === "deposit",
    openingDate,
    v.accrualRules ?? { start: "opening" },
    v.interestPayment.frequency
  );
  const days = !isDeposit ? (horizon?.days ?? 30) : (horizon?.days ?? requestedDays);
  const following = followingRateLabel(selected, v.rates);
  const changing = calculationRateCanChange(selected, v.productType === "deposit");
  const eligible = matchingEditorRows(v, money, days, channel);
  const available = eligible.some((r) => r.id === selected.id);
  const result = available ? editorCalculation(v, selected, days, openingDate, money) : null;
  const rate = headlineRate(selected);
  const choose = (r: ProductRateRow) => {
    setRowId(r.id);
    if (!isDeposit) setDays(30);
    else if (r.termMode === "exact") setDays(r.termFromDays ?? days);
  };
  const formatTerm = (n: number) =>
    n >= 28 ? `${Math.max(1, Math.round(n / 30.4))} мес.` : `${n} дн.`;
  const nominal = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
  const incomeLabel =
    result?.value == null
      ? "Не рассчитан"
      : `${result.approximate ? "≈ " : ""}${formatCurrency((money * result.value) / 100, v.currencyCode)}`;
  const favoriteItem = {
    bankName: item.bank.name,
    href: `/deposits/${item.publicId}`,
    kind: "deposit" as const,
    name: v.name,
    publicId: item.publicId
  };
  const secondary = (
    <DepositSecondaryActions
      bank={item.bank.name}
      title={v.name}
      favoriteItem={favoriteItem}
      shareHref={productModalPath(item.publicId, {
        variantId: selected.id,
        amount: money,
        termDays: days,
        currency: v.currencyCode,
        bankSlug: item.bank.slug
      })}
    />
  );
  const termRows = [
    ...new Map(
      v.rates.map((r) => [
        `${r.termFromDays}-${r.termMode === "exact" ? r.termFromDays : r.termToDays}`,
        r
      ])
    ).values()
  ];
  const currentRows = matchingEditorRows(v, undefined, isDeposit ? days : undefined, channel);
  const sectionStarts = new Map(
    groupProductRates(v.rates, currentRows)
      .filter((group) => group.title)
      .map((group) => [group.rows[0]!.id, group.title])
  );
  const conditionContent = rateConditionContent(selected, v.conditions);
  const conditions = conditionContent.conditions;
  const calculationScope = conditionContent.hasConditions
    ? "Расчёт предполагает выполнение условий выбранной ставки. Бонусы сверх этой ставки в сумму дохода не входят."
    : "";
  const interest = interestContent(v, selected);
  const renewal = operationContent(v.operations.renewal, true);
  const closure = earlyClosureText(v);
  const eligibleAmounts = new Set(matchingEditorRows(v, money).map((row) => row.id));
  const capitalizationDescription = selected.includeCapitalization
    ? `Капитализация: ${{ daily: "ежедневно", monthly: "ежемесячно", quarterly: "ежеквартально", annually: "ежегодно" }[selected.capitalizationFrequency]}.${["monthly", "quarterly", "annually"].includes(selected.capitalizationFrequency) ? (rateAccrualRules(v, selected).capitalizationTiming === "month_end" ? " В конце календарного периода." : " В дату, соответствующую дате открытия.") : ""}`
    : "";
  return (
    <div
      className={`published-information${onClose ? "" : " is-page"}`}
      data-brand={productRateKind(selected) === "premium" ? "premium" : undefined}
    >
      <header className="deposit-details-header">
        <div className="deposit-details-bank">
          <BankMark
            className="deposit-bank-mark"
            logoUrl={item.bank.logoUrl}
            name={item.bank.name}
          />
          <span>{item.bank.name}</span>
        </div>
        <div className="deposit-details-product">
          <h2>{v.name}</h2>
        </div>
        {onClose && (
          <button
            className="deposit-details-close"
            aria-label="Закрыть полную информацию"
            type="button"
            onClick={onClose}
          >
            <SystemIcon name="close" size="md" />
          </button>
        )}
      </header>
      <div className="deposit-details-layout">
        <aside className="deposit-details-summary" aria-label="Расчёт вклада">
          <div className="deposit-details-summary-grid">
            <SummaryItem
              accent
              icon="spark"
              label="Ставка"
              note={
                rateDurationMode(selected) === "cbr" || changing ? (
                  <div className="deposit-details-rate-badges">
                    {rateDurationMode(selected) === "cbr" && (
                      <span
                        className="cbr-rate-badge"
                        title="Ставка привязана к ключевой ставке Банка России и меняется при её изменении"
                      >
                        {formatCbrFormula(selected.cbrOffset)}
                      </span>
                    )}
                    {changing && <span className="changing-rate-badge">Может меняться</span>}
                  </div>
                ) : undefined
              }
            >
              {rate === null ? "По условиям" : `${nominal.format(rate)}%`}{" "}
              <small>{rateCaption(selected)}</small>
            </SummaryItem>
            <SummaryItem
              icon="spark"
              label={!isDeposit && !horizon ? "Доходность за 1 месяц" : "Доходность за срок"}
            >
              {result?.value == null
                ? "—"
                : `${result.approximate ? "≈ " : ""}${nominal.format(result.value)}%`}
            </SummaryItem>
            <SummaryItem icon="calendar" label={isDeposit ? "Срок" : "Период расчёта"}>
              {horizon ? `${days} дн.` : formatTerm(days)}
            </SummaryItem>
            <SummaryItem icon="wallet" label={isDeposit ? "Сумма вклада" : "Сумма на счёте"}>
              {formatCurrency(money, v.currencyCode)}
            </SummaryItem>
            <SummaryItem
              accent
              icon="chart"
              label={!isDeposit && !horizon ? "Доход за 1 месяц" : "Доход за срок"}
            >
              {incomeLabel} <small>до налога</small>
            </SummaryItem>
          </div>
          <p className="deposit-details-calculation-note">
            <SystemIcon name="info" size="xs" />
            {result?.approximate
              ? `≈ — ориентировочный расчёт. ${result.assumptions?.join(" ") ?? "При неизменной сумме и выполнении условий."}`
              : "Расчёт при неизменной сумме, без пополнений и снятий."}
          </p>
          <div className="deposit-details-desktop-action">
            <PublicLinks values={v} surface="details" />
            {secondary}
          </div>
        </aside>
        <div className="deposit-details-content">
          <section className="deposit-details-section deposit-calculation-section">
            <div className="deposit-calculation-heading">
              <h3>Рассчитайте доход</h3>
              <p>
                {!isDeposit
                  ? "Выберите сумму и подходящий вариант ставки."
                  : horizon
                    ? "Выберите сумму и подходящий вариант ставки."
                    : "Выберите сумму, срок и подходящий вариант ставки."}
              </p>
            </div>
            <div className="deposit-calculator-surface">
              <div className="deposit-simple-controls">
                <div className="deposit-simple-step is-amount">
                  <div className="deposit-simple-step-title">
                    <span>1</span>
                    <strong>{isDeposit ? "Сумма вклада" : "Сумма на счёте"}</strong>
                  </div>
                  <label className="deposit-calculation-input">
                    <span className="catalog-filter-input deposit-calculation-field">
                      <MoneyInput
                        aria-label="Сумма для расчёта"
                        inputMode="numeric"
                        value={money || ""}
                        onValueChange={(raw) => setMoney(Number(raw))}
                      />
                      <i>{v.currencyCode === "RUB" ? "₽" : v.currencyCode}</i>
                    </span>
                  </label>
                </div>
                <div className="deposit-simple-step is-term">
                  <div className="deposit-simple-step-title">
                    <span>2</span>
                    <strong>{isDeposit ? "Срок вклада" : "Период расчёта"}</strong>
                  </div>
                  {horizon ? (
                    <div className="published-intro-period">
                      <strong>{horizon.label}</strong>
                      {horizon.days > 0 && (
                        <small>
                          С {horizon.from.split("-").reverse().join(".")} по{" "}
                          {horizon.through.split("-").reverse().join(".")}
                        </small>
                      )}
                      <small>
                        {calculationDayLabel(days)} начисления
                        {horizon.isIntroductory && ` · ${following.toLocaleLowerCase("ru-RU")}`}
                      </small>
                    </div>
                  ) : !isDeposit ? (
                    <div className="published-intro-period">
                      <strong>1 месяц</strong>
                      <small>30 дней начисления · ставка по счёту может меняться</small>
                    </div>
                  ) : isDeposit && termRows.every((r) => r.termMode === "exact") ? (
                    <div className="deposit-term-options" role="group" aria-label="Срок вклада">
                      {termRows.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          className={days === r.termFromDays ? "is-selected" : ""}
                          aria-pressed={days === r.termFromDays}
                          onClick={() => {
                            const target =
                              v.rates.find(
                                (x) =>
                                  x.termFromDays === r.termFromDays &&
                                  rowTitle(x) === rowTitle(selected)
                              ) ?? r;
                            choose(target);
                            setDays(r.termFromDays ?? 30);
                          }}
                        >
                          {formatTerm(r.termFromDays ?? 30)}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <label className="deposit-calculation-input">
                      <span className="catalog-filter-input deposit-calculation-field">
                        <input
                          aria-label="Срок расчёта в днях"
                          type="number"
                          min={1}
                          max={36500}
                          value={days}
                          onChange={(e) => setDays(Number(e.target.value))}
                        />
                        <i>дней</i>
                      </span>
                    </label>
                  )}
                </div>
              </div>
              <div className="deposit-simple-step is-rate">
                <div className="deposit-simple-step-title">
                  <span>3</span>
                  <strong>Вариант ставки</strong>
                </div>
                <div className="deposit-rate-choices" role="group" aria-label="Вариант ставки">
                  {currentRows.map((r) => (
                    <Fragment key={r.id}>
                      {sectionStarts.has(r.id) && (
                        <h4 className="deposit-rate-section-title">
                          <span>{sectionStarts.get(r.id)}</span>
                        </h4>
                      )}
                      <button
                        type="button"
                        aria-pressed={r.id === selected.id}
                        className={`ui-theme deposit-rate-choice${r.id === selected.id ? " is-selected" : ""}`}
                        data-brand={productRateKind(r) === "premium" ? "premium" : undefined}
                        onClick={() => choose(r)}
                      >
                        <span className="deposit-rate-choice-radio" aria-hidden="true" />
                        <span className="deposit-rate-choice-copy">
                          <strong>{rowTitle(r)}</strong>
                          {!isDeposit && (
                            <span className="deposit-accrual-badge">
                              {accrualBalanceLabel(rateAccrualRules(v, r).balance)}
                            </span>
                          )}
                          <RateChoiceDescription row={r} common={v.conditions} />
                          {rateDurationMode(r) === "periods" && (
                            <small>
                              <PeriodDescription row={r} values={v} />
                            </small>
                          )}
                        </span>
                        <span className="deposit-rate-choice-value">
                          <strong>
                            {headlineRate(r) === null
                              ? "По условиям"
                              : `${nominal.format(headlineRate(r)!)}%`}
                          </strong>
                          <small>{rateCaption(r)}</small>
                          {(rateDurationMode(r) === "cbr" ||
                            calculationRateCanChange(r, isDeposit)) && (
                            <div className="deposit-rate-choice-badges">
                              {rateDurationMode(r) === "cbr" && (
                                <span
                                  className="cbr-rate-badge"
                                  title="Ставка привязана к ключевой ставке Банка России и меняется при её изменении"
                                >
                                  {formatCbrFormula(r.cbrOffset)}
                                </span>
                              )}
                              {calculationRateCanChange(r, isDeposit) && (
                                <span className="changing-rate-badge">Может меняться</span>
                              )}
                            </div>
                          )}
                        </span>
                      </button>
                    </Fragment>
                  ))}
                </div>
                {(!available || result?.error) && (
                  <p role="status" className="published-warning">
                    {!available
                      ? "Этот вариант не подходит для выбранной суммы, срока или способа открытия. Выберите другой вариант или измените параметры."
                      : result?.error}
                  </p>
                )}
              </div>
              <div className="deposit-simple-result" aria-live="polite">
                <div className="deposit-simple-result-main">
                  <span>{!isDeposit && !horizon ? "Доход за 1 месяц" : "Ваш доход"}</span>
                  <strong>{incomeLabel}</strong>
                  <small>
                    {!isDeposit && !horizon
                      ? `За 1 месяц${rate === null ? "" : ` по ставке ${nominal.format(rate)}%`}`
                      : horizon
                        ? `${horizon.label} · ${calculationDayLabel(days)} начисления`
                        : `За ${formatTerm(days)}${rate === null ? "" : ` по ставке ${nominal.format(rate)}%`}`}
                  </small>
                </div>
                <div className="deposit-simple-result-total">
                  <span>{isDeposit ? "Получите в конце срока" : "Сумма с процентами"}</span>
                  <strong>
                    {result?.value == null
                      ? "Не рассчитана"
                      : `${result.approximate ? "≈ " : ""}${formatCurrency(money * (1 + result.value / 100), v.currencyCode)}`}
                  </strong>
                  <small>Сумма и начисленный доход до налога</small>
                </div>
                <DepositTaxNote
                  income={result?.value == null ? null : (money * result.value) / 100}
                  currencyCode={v.currencyCode}
                  nominalRate={rate}
                  fixedRate={rateDurationMode(selected) === "all" && !changing}
                  days={days}
                  openingDate={openingDate}
                  frequency={v.interestPayment.frequency}
                />
                {result?.value != null && calculationScope && (
                  <p className="published-calculation-scope">{calculationScope}</p>
                )}
              </div>
            </div>
          </section>
          <Info title={isDeposit ? "Условия вклада" : "Условия счёта"}>
            <div className="deposit-condition-group">
              <div className="deposit-detail-card-grid is-conditions">
                {conditions.map((c, i) => (
                  <article
                    key={`${i}:${c.id}`}
                    className="deposit-detail-card is-conditional deposit-condition-card"
                  >
                    <span className="deposit-detail-card-icon deposit-condition-card-number">
                      {i + 1}
                    </span>
                    <div className="deposit-detail-card-copy">
                      <span>Условие {i + 1}</span>
                      <strong>{c.title}</strong>
                      <p>{c.description}</p>
                    </div>
                    {(c.buttonUrl || c.actionUrl) && (c.buttonLabel || c.actionLabel) ? (
                      <div className="deposit-condition-card-action">
                        <a
                          className="deposit-condition-card-link ui-button button-primary"
                          href={c.buttonUrl || c.actionUrl}
                          target="_blank"
                          rel="nofollow noopener noreferrer"
                        >
                          <span>{c.buttonLabel || c.actionLabel}</span>
                          <SystemIcon name="externalLink" size="xs" />
                        </a>
                      </div>
                    ) : null}
                  </article>
                ))}
                {conditionContent.parameters.map((parameter) => (
                  <Feature
                    key={`parameter:${parameter.id}`}
                    title="Дополнительный параметр"
                    text={parameter.name}
                    description={descriptionLines(
                      parameter.value,
                      parameter.affectsReturn
                        ? "Для этого условия нужна отдельная формула расчёта дохода."
                        : ""
                    )}
                    warning={parameter.affectsReturn}
                  />
                ))}
                {conditionContent.description && (
                  <DetailCard
                    item={{
                      label: "Условия ставки",
                      value: rowTitle(selected),
                      description: conditionContent.description,
                      icon: "warning",
                      tone: "conditional"
                    }}
                  />
                )}
                {!conditionContent.hasConditions && (
                  <DetailCard
                    item={{
                      label: "Ставка",
                      value: "Дополнительные условия не указаны",
                      icon: "info",
                      tone: "info"
                    }}
                  />
                )}
              </div>
            </div>
          </Info>
          <Info title="Таблица ставок">
            <details className="published-rate-details">
              <summary>
                Все варианты и ограничения ставок
                <SystemIcon name="chevronDown" size="xs" />
              </summary>
              <div className="published-rate-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Вариант</th>
                      <th>Срок</th>
                      <th>Сумма</th>
                      <th>Открытие</th>
                      <th>Ставка</th>
                      <th>{!isDeposit ? "Доходность за 1 месяц" : "Доходность за срок"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.rates.map((r) => {
                      const n = rowDays(v, r);
                      const rowConditions = rateConditionContent(r);
                      const rowMinimum = minimumRateAmount(v, r);
                      const calc = eligibleAmounts.has(r.id)
                        ? editorCalculation(v, r, n, openingDate, money)
                        : null;
                      return (
                        <Fragment key={r.id}>
                          {r.sectionTitle?.trim() && (
                            <tr className="published-rate-section">
                              <th colSpan={6} scope="rowgroup">
                                {r.sectionTitle.trim()}
                              </th>
                            </tr>
                          )}
                          <tr>
                            <td>
                              <strong>{rowTitle(r)}</strong>
                              {r.periodDescription && <p>{r.periodDescription}</p>}
                              {rowConditions.conditions.map((c) => (
                                <p key={c.id}>
                                  {c.title}: {c.description}
                                </p>
                              ))}
                              {rowConditions.parameters.map((parameter) => (
                                <p key={`parameter:${parameter.id}`}>
                                  <strong>{parameter.name}.</strong> {parameter.value}
                                </p>
                              ))}
                            </td>
                            <td>
                              {v.productType === "savings_account"
                                ? "Бессрочно"
                                : r.termMode === "exact"
                                  ? `${r.termFromDays} дней`
                                  : `${r.termFromDays}–${r.termToDays} дней`}
                            </td>
                            <td>
                              {Number.isFinite(rowMinimum)
                                ? `От ${formatCurrency(rowMinimum, v.currencyCode)}`
                                : "Минимум не указан"}
                              {r.amountEnabled !== false && r.amountTo !== null
                                ? ` до ${formatCurrency(r.amountTo, v.currencyCode)}`
                                : ""}
                            </td>
                            <td>{channelLabel(effectiveOpeningChannel(v, r))}</td>
                            <td>
                              {rateDurationMode(r) === "custom" ? (
                                r.customRateDescription
                              ) : rateDurationMode(r) === "cbr" ? (
                                <div className="published-rate-cbr-cell">
                                  <span>
                                    {r.ratePercent === null
                                      ? "Не указана"
                                      : `${percentage(r.ratePercent)}% годовых`}
                                  </span>
                                  <span
                                    className="cbr-rate-badge"
                                    title="Ставка привязана к ключевой ставке Банка России и меняется при её изменении"
                                  >
                                    {formatCbrFormula(r.cbrOffset)}
                                  </span>
                                </div>
                              ) : rateDurationMode(r) === "all" ? (
                                r.ratePercent === null ? (
                                  "Не указана"
                                ) : (
                                  `${percentage(r.ratePercent)}% годовых`
                                )
                              ) : (
                                <PeriodDescription row={r} values={v} />
                              )}
                              {rateCanChange(r, isDeposit) ? (
                                <small>
                                  <span className="changing-rate-badge">Может меняться</span>
                                </small>
                              ) : (
                                <small>Фиксированная</small>
                              )}
                            </td>
                            <td>
                              {calc?.value == null
                                ? "Не рассчитана"
                                : `${calc.approximate ? "≈ " : ""}${percentage(calc.value)}%`}
                              {calc?.value != null && <small>за {calc.days ?? n} дней</small>}
                              {calc?.approximate && (
                                <small>{calc.assumptions?.join(" ") || "Ориентировочно"}</small>
                              )}
                              {r.manualReturn && <small>Указана вручную</small>}
                              {r.includeCapitalization && (
                                <small>
                                  Капитализация:{" "}
                                  {
                                    {
                                      daily: "ежедневно",
                                      monthly: "ежемесячно",
                                      quarterly: "ежеквартально",
                                      annually: "ежегодно"
                                    }[r.capitalizationFrequency]
                                  }
                                </small>
                              )}
                            </td>
                          </tr>
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          </Info>
          <Info title={isDeposit ? "Оформление вклада" : "Оформление счёта"}>
            <div className="deposit-detail-card-grid is-opening">
              <Feature title="Где открыть" text={channelLabel(selectedChannel)} />
              <Feature title="Валюта" text={v.currencyCode} />
              {(selectedChannel === "online" || selectedChannel === "any") && (
                <Feature
                  title="Минимальная сумма онлайн"
                  text={amountLabel(minimumRateAmount(v, selected, "online"), v.currencyCode)}
                />
              )}{" "}
              {(selectedChannel === "branch" || selectedChannel === "any") && (
                <Feature
                  title="Минимальная сумма в отделении"
                  text={amountLabel(minimumRateAmount(v, selected, "branch"), v.currencyCode)}
                />
              )}
              {selectedChannel === "atm" && (
                <Feature
                  title="Минимальная сумма в банкомате"
                  text={amountLabel(minimumRateAmount(v, selected, "atm"), v.currencyCode)}
                />
              )}
              {v.residentOnly && <Feature title="Резидентство" text="Для резидентов" />}
            </div>
          </Info>
          <Info title="Как распоряжаться деньгами">
            <div className="deposit-detail-card-grid is-money">
              {(["replenishment", "withdrawal"] as const).map((key) => {
                const content = operationContent(v.operations[key]);
                return (
                  <Feature
                    key={key}
                    title={key === "replenishment" ? "Пополнение" : "Частичное снятие"}
                    text={content.status}
                    description={content.description}
                    warning={content.warning}
                  />
                );
              })}
            </div>
          </Info>
          <Info title="Ставка">
            <div className="deposit-detail-card-grid is-rate">
              <Feature
                title="Фиксация ставки"
                text={rateCanChange(selected, isDeposit) ? "Может меняться" : "Фиксированная"}
                warning={rateCanChange(selected, isDeposit)}
                description={
                  horizon?.isIntroductory
                    ? `${changing ? "Банк может изменить ставку и в приветственный период. Расчёт ориентировочный, по текущей ставке." : "В приветственный период ставка фиксированная."} ${following}. Доход после приветственного периода не рассчитан.`
                    : rateCanChange(selected, isDeposit)
                      ? "Банк может изменить ставку. Расчёт ориентировочный, по текущей ставке."
                      : "Ставка сохраняется на указанный срок."
                }
              />
            </div>
          </Info>
          <Info title="Начисление и выплата процентов">
            <div className="deposit-detail-card-grid is-interest">
              <Feature
                title="Начисление процентов"
                text={interest.balance}
                description={interest.balanceDescription}
              />
              <Feature
                title="Выплата процентов"
                text={interest.frequency}
                description={interest.frequencyDescription}
              />
              <Feature
                title="Куда поступают"
                text={interest.destination}
                description={descriptionLines(
                  interest.destinationDescription,
                  capitalizationDescription
                )}
              />
            </div>
          </Info>
          {(isDeposit ||
            v.earlyClosure.rate !== null ||
            v.earlyClosure.descriptions[v.earlyClosure.kind]) && (
            <Info title={isDeposit ? "В конце срока" : "Закрытие счёта"}>
              <div className="deposit-detail-card-grid is-lifecycle">
                <DetailCard
                  item={{
                    label: isDeposit ? "Досрочное закрытие" : "Закрытие счёта",
                    value:
                      v.earlyClosure.kind === "recalculate"
                        ? v.earlyClosure.rate === null
                          ? "Пересчёт процентов"
                          : `По ставке до востребования ${percentage(v.earlyClosure.rate)}% годовых`
                        : v.earlyClosure.kind === "keep"
                          ? "Ставка сохраняется"
                          : "По условиям банка",
                    description: closure,
                    icon: "cashOut",
                    tone: v.earlyClosure.kind === "keep" ? "positive" : "warning"
                  }}
                />
                {isDeposit && (
                  <Feature
                    title="Пролонгация"
                    text={renewal.status}
                    description={renewal.description}
                    warning={renewal.warning}
                  />
                )}
              </div>
            </Info>
          )}
        </div>
      </div>
      <footer className="deposit-details-mobile-action">
        <PublicLinks values={v} surface="details" />
        {secondary}
      </footer>
    </div>
  );
}
export function PublishedDepositModals({
  item,
  amount,
  savedHref
}: {
  item: Item;
  amount: number;
  savedHref?: string | undefined;
}) {
  const [open, setOpen] = useState(false),
    [live, setLive] = useState(item),
    [loadError, setLoadError] = useState("");
  const dialog = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  function openModal() {
    setOpen(true);
    const url = new URL(window.location.href);
    url.searchParams.set("deposit", item.publicId);
    if (item.offer.primaryVariant === false && item.offer.variantKey) {
      url.searchParams.set("variant", item.offer.variantKey);
    }
    window.history.replaceState(window.history.state, "", url.href);
  }
  function closeModal() {
    setOpen(false);
    const url = new URL(window.location.href);
    if ([url.searchParams.get("modal"), url.searchParams.get("deposit")].includes(item.publicId)) {
      url.searchParams.delete("modal");
      url.searchParams.delete("deposit");
      url.searchParams.delete("variant");
      window.history.replaceState(
        window.history.state,
        "",
        `${url.pathname}${url.search}${url.hash}`
      );
    }
  }
  useEffect(() => {
    if (
      (new URLSearchParams(window.location.search).get("variant")
        ? new URLSearchParams(window.location.search).get("variant") === item.offer.variantKey
        : item.offer.primaryVariant !== false) &&
      [
        new URLSearchParams(window.location.search).get("deposit"),
        new URLSearchParams(window.location.search).get("modal")
      ].includes(item.publicId)
    ) {
      const frame = requestAnimationFrame(() => setOpen(true));
      return () => cancelAnimationFrame(frame);
    }
  }, [item.publicId, item.offer.variantKey, item.offer.primaryVariant, savedHref]);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null,
      overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        const url = new URL(window.location.href);
        if (
          [url.searchParams.get("modal"), url.searchParams.get("deposit")].includes(item.publicId)
        ) {
          url.searchParams.delete("modal");
          url.searchParams.delete("deposit");
          url.searchParams.delete("variant");
          window.history.replaceState(
            window.history.state,
            "",
            `${url.pathname}${url.search}${url.hash}`
          );
        }
      }
      if (e.key === "Tab") {
        const focusables = dialog.current?.querySelectorAll<HTMLElement>(
          'a[href],button,input,select,[tabindex="0"]'
        );
        if (!focusables?.length) return;
        const first = focusables[0]!,
          last = focusables[focusables.length - 1]!;
        if (
          e.shiftKey &&
          (document.activeElement === first || document.activeElement === dialog.current)
        ) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const abort = new AbortController();
    fetch(`/api/deposits/${item.publicId}`, { cache: "no-store", signal: abort.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error("Не удалось загрузить актуальные условия.");
        return r.json() as Promise<Item>;
      })
      .then((data) => {
        if (!data.offer.editorValues)
          throw new Error("Формат условий изменился. Откройте страницу заново.");
        setLive({
          ...data,
          offer: {
            ...data.offer,
            ...(item.offer.variantKey ? { variantKey: item.offer.variantKey } : {}),
            ...(item.offer.variantRateKind ? { variantRateKind: item.offer.variantRateKind } : {}),
            premium: item.offer.premium,
            ...(item.offer.editorRateIds ? { editorRateIds: item.offer.editorRateIds } : {}),
            ...(item.offer.editorChannel ? { editorChannel: item.offer.editorChannel } : {}),
            ...(item.offer.editorTermDays !== undefined
              ? { editorTermDays: item.offer.editorTermDays }
              : {})
          }
        });
        setLoadError("");
      })
      .catch((e) => {
        if (e.name !== "AbortError") setLoadError(e.message);
      });
    return () => {
      abort.abort();
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [
    open,
    item.publicId,
    item.offer.variantKey,
    item.offer.variantRateKind,
    item.offer.premium,
    item.offer.editorRateIds,
    item.offer.editorChannel,
    item.offer.editorTermDays
  ]);
  return (
    <>
      <Button
        ref={trigger}
        className="deposit-details-button"
        aria-haspopup="dialog"
        onClick={openModal}
      >
        Подробнее
      </Button>
      <PublicLinks values={item.offer.editorValues!} surface="card" />
      {open &&
        createPortal(
          <div className="deposit-details-overlay">
            <div className="deposit-details-backdrop" onMouseDown={closeModal} />
            <div
              className="deposit-details-dialog"
              ref={dialog}
              role="dialog"
              aria-modal="true"
              aria-label={item.product.name}
              tabIndex={-1}
            >
              {loadError ? (
                <div className="published-info">
                  <p role="alert">{loadError}</p>
                  <Button onClick={closeModal}>Закрыть</Button>
                </div>
              ) : (
                <PublishedDepositInformation
                  key={JSON.stringify(live.offer.editorValues)}
                  item={live}
                  amount={amount}
                  onClose={closeModal}
                />
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
