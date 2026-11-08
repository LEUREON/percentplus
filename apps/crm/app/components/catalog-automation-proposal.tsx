import type {
  AiProductDraftEvidence,
  AiProductDraftResponse,
  ProductEditorValues,
  ProductRateRow
} from "@bank-scanner/contracts/product-editor";
import type { AiAuditVerdict } from "@bank-scanner/contracts/ai-rate-auditor";
import { AiConditionReport } from "./ai-condition-report";
import {
  formatCbrFormula,
  accrualBalanceLabel
} from "@bank-scanner/contracts/product-editor-public";

const channelNames = { any: "Любой", online: "Онлайн", branch: "В отделении", atm: "В банкомате" };
const paymentNames = {
  "": "Не указано",
  at_maturity: "В конце срока",
  monthly: "Ежемесячно",
  calendar_monthly: "Ежемесячно по календарю",
  quarterly: "Ежеквартально",
  annually: "Ежегодно",
  daily: "Ежедневно",
  custom: "Особый порядок"
};
const periodNames = {
  days: "дн.",
  months: "мес.",
  calendar_months: "календарных мес.",
  remainder: "Оставшийся срок"
};
const formatNumber = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value)
    ? value.toLocaleString("ru-RU", { maximumFractionDigits: 4 })
    : "Не указано";
function range(from: number | null | undefined, to: number | null | undefined, unit: string) {
  if (from == null && to == null) return "Не указано";
  if (from === to || to == null) return `${to == null ? "от " : ""}${formatNumber(from)} ${unit}`;
  if (from == null) return `до ${formatNumber(to)} ${unit}`;
  return `${formatNumber(from)}–${formatNumber(to)} ${unit}`;
}
function safeSource(value: string) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}
function RateProposal({
  row,
  index,
  values
}: {
  row: ProductRateRow;
  index: number;
  values: ProductEditorValues;
}) {
  const entries = row.tiers?.length ? row.tiers : [row];
  const hasPeriods =
    row.rateMode === "periods" || row.durationMode === "periods" || row.durationMode === "intro";
  const payment = row.interestPayment ?? values.interestPayment;
  const accrual = row.accrualRules ?? values.accrualRules;
  return (
    <article className="automation-proposal-rate">
      {row.sectionTitle && <p className="automation-proposal-section">{row.sectionTitle}</p>}
      <h4>
        {row.variantName || row.customTitle || row.titles?.[row.rateKind] || `Вариант ${index + 1}`}
      </h4>
      {row.variantDescription && <p>{row.variantDescription}</p>}
      <div
        className="automation-proposal-table"
        tabIndex={0}
        role="region"
        aria-label={`Ставки варианта ${index + 1}`}
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Сумма</th>
              <th scope="col">Срок</th>
              <th scope="col">Годовых</th>
              <th scope="col">Открытие</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id}>
                <td>
                  {row.amountEnabled === false
                    ? "По общим условиям"
                    : range(entry.amountFrom, entry.amountTo, values.currencyCode)}
                </td>
                <td>
                  {values.productType === "savings_account"
                    ? "Бессрочно"
                    : !row.tiers?.length && row.termMode === "exact" && entry.termFromDays != null
                      ? `${formatNumber(entry.termFromDays)} дн.`
                      : range(entry.termFromDays, entry.termToDays, "дн.")}
                </td>
                <td>
                  {row.durationMode === "cbr"
                    ? row.cbrOffset == null
                      ? "Формула требует уточнения"
                      : formatCbrFormula(row.cbrOffset)
                    : hasPeriods
                      ? "По периодам"
                      : entry.ratePercent == null
                        ? "Не указано"
                        : `${formatNumber(entry.ratePercent)}%`}
                </td>
                <td>{channelNames[entry.openingChannel ?? values.openingChannel]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="automation-proposal-scrollhint">Таблицу можно прокрутить вправо.</p>
      {hasPeriods && row.periods?.length ? (
        <ol className="automation-proposal-periods">
          {row.periods.map((period) => (
            <li key={period.id}>
              {period.unit === "remainder"
                ? periodNames.remainder
                : `${formatNumber(period.duration)} ${periodNames[period.unit]}`}{" "}
              ·{" "}
              {period.rateSource === "base"
                ? "Базовая ставка"
                : period.rateSource === "row"
                  ? "Ставка связанного варианта"
                  : period.ratePercent == null
                    ? "Ставка не указана"
                    : `${formatNumber(period.ratePercent)}% годовых`}
              {period.countStartMonth ? " · включая месяц открытия" : ""}
              {period.bankCanChange ? " · банк может изменить ставку" : ""}
            </li>
          ))}
        </ol>
      ) : null}
      {row.customRateDescription && <p>{row.customRateDescription}</p>}
      {row.periodDescription && <p>{row.periodDescription}</p>}
      {row.conditions?.length ? (
        <ul>
          {row.conditions.map((condition) => (
            <li key={condition.id}>
              <strong>{condition.title}</strong>
              {condition.description && ` — ${condition.description}`}
            </li>
          ))}
        </ul>
      ) : null}
      {row.parameters?.length ? (
        <dl>
          {row.parameters.map((parameter) => (
            <div key={parameter.id}>
              <dt>{parameter.name}</dt>
              <dd>{parameter.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <p>
        {row.includeCapitalization ? "С капитализацией" : "Без капитализации"}
        {accrual ? ` · ${accrualBalanceLabel(accrual.balance)}` : ""}
        {payment
          ? ` · Выплата ${payment.frequencyDescription || paymentNames[payment.frequency]}`
          : ""}
      </p>
    </article>
  );
}

export function CatalogAutomationProposal({
  details
}: {
  details?: Record<string, unknown> | undefined;
}) {
  const proposed = details?.proposedValues;
  const candidate =
    proposed && typeof proposed === "object" && !Array.isArray(proposed)
      ? (proposed as ProductEditorValues)
      : null;
  const values =
    candidate && typeof candidate.name === "string" && Array.isArray(candidate.rates)
      ? candidate
      : null;
  const evidence = (
    Array.isArray(details?.evidence) ? details.evidence : []
  ) as AiProductDraftEvidence[];
  const sources = (
    Array.isArray(details?.sources) ? details.sources : []
  ) as AiProductDraftResponse["sources"];
  const verification = details?.conditionReview as AiAuditVerdict["conditionReview"];
  if (!values && !evidence.length && !sources.length) return null;
  return (
    <details className="automation-proposal">
      <summary>
        {values
          ? "Посмотреть предложенную карточку и подтверждения"
          : "Посмотреть подтверждения и источники"}
      </summary>
      <div className="automation-proposal-body">
        {Array.isArray(verification?.checks) && (
          <AiConditionReport review={verification} proposed />
        )}
        {values && (
          <>
            <h3>{values.name}</h3>
            <p>
              {values.productType === "deposit" ? "Вклад" : "Накопительный счёт"} ·{" "}
              {values.currencyCode} · Открытие {channelNames[values.openingChannel]}
            </p>
            <dl>
              {values.minAmountOnline != null && (
                <div>
                  <dt>Минимум онлайн</dt>
                  <dd>
                    {formatNumber(values.minAmountOnline)} {values.currencyCode}
                  </dd>
                </div>
              )}
              {values.minAmountBranch != null && (
                <div>
                  <dt>Минимум в отделении</dt>
                  <dd>
                    {formatNumber(values.minAmountBranch)} {values.currencyCode}
                  </dd>
                </div>
              )}
              {values.minAmountAtm != null && (
                <div>
                  <dt>Минимум в банкомате</dt>
                  <dd>{formatNumber(values.minAmountAtm)} {values.currencyCode}</dd>
                </div>
              )}
            </dl>
            {values.rates.map((row, index) => (
              <RateProposal row={row} index={index} values={values} key={row.id} />
            ))}
            {values.conditions?.enabled && values.conditions.items.length > 0 && (
              <section>
                <h4>Общие условия</h4>
                <ul>
                  {values.conditions.items.map((condition) => (
                    <li key={condition.id}>
                      <strong>{condition.title}</strong>
                      {condition.description && ` — ${condition.description}`}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h4>Операции и досрочное закрытие</h4>
              <dl>
                {(
                  [
                    ["replenishment", "Пополнение"],
                    ["withdrawal", "Снятие"],
                    ["renewal", "Продление"]
                  ] as const
                ).map(([key, label]) => {
                  const operation = values.operations?.[key];
                  return operation ? (
                    <div key={key}>
                      <dt>{label}</dt>
                      <dd>
                        {operation.enabled ? operation.text || "Доступно" : "Недоступно"}
                        {operation.enabled && operation.hasConditions && operation.conditions
                          ? ` · ${operation.conditions}`
                          : ""}
                      </dd>
                    </div>
                  ) : null;
                })}
                {values.earlyClosure && (
                  <div>
                    <dt>Досрочное закрытие</dt>
                    <dd>
                      {values.earlyClosure.descriptions?.[values.earlyClosure.kind] ||
                        (values.earlyClosure.kind === "keep"
                          ? "Проценты сохраняются"
                          : values.earlyClosure.kind === "recalculate"
                            ? values.earlyClosure.rate == null
                              ? "Ставка перерасчёта требует уточнения"
                              : `Перерасчёт по ставке ${formatNumber(values.earlyClosure.rate)}%`
                            : "Особые условия")}
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          </>
        )}
        <section>
          <h4>Подтверждения из источников</h4>
          {evidence.map((item, index) => {
            const source = sources.find((entry) => entry.id === item.sourceId);
            const url = source ? safeSource(source.url) : undefined;
            return (
              <figure key={`${item.sourceId}-${index}`}>
                <blockquote>{item.quote}</blockquote>
                <figcaption>
                  {url ? (
                    <a href={url} target="_blank" rel="noopener noreferrer">
                      {source?.title || "Источник банка"} ↗
                    </a>
                  ) : (
                    source?.title || item.sourceId
                  )}
                </figcaption>
              </figure>
            );
          })}
          {!evidence.length && <p>Подтверждающие цитаты в этом отчёте отсутствуют.</p>}
          {sources.length > 0 && (
            <ul>
              {sources.map((source) => (
                <li key={source.id}>
                  {safeSource(source.url) ? (
                    <a href={safeSource(source.url)} target="_blank" rel="noopener noreferrer">
                      {source.title || source.url} ↗
                    </a>
                  ) : (
                    source.title
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </details>
  );
}
