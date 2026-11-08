import type { PublicDepositOfferListItem } from "@bank-scanner/contracts/catalog";
import {
  normalizeProductEditorValues,
  rateSectionTitles
} from "@bank-scanner/contracts/product-editor";
import {
  headlineRate,
  rateDurationMode,
  rowTitle,
  rateAccrualRules,
  rateInterestPayment,
  rateConditionContent
} from "@bank-scanner/contracts/product-editor-public";

export function depositStructuredData(item: PublicDepositOfferListItem, siteUrl: string) {
  const base = siteUrl.replace(/\/$/, "");
  const url = `${base}/deposits/${encodeURIComponent(item.publicId)}`;
  const provider = {
    "@type": "BankOrCreditUnion",
    name: item.bank.name,
    url: `${base}/banks/${encodeURIComponent(item.bank.slug)}`
  };
  const values = item.offer.editorValues
    ? normalizeProductEditorValues(item.offer.editorValues)
    : null;
  const common = {
    "@type": "FinancialProduct",
    name: item.product.name,
    provider,
    category: item.product.productType === "savings_account" ? "Накопительный счёт" : "Вклад",
    url
  };
  const sections = rateSectionTitles(values?.rates ?? []);
  const variants = values
    ? values.rates.map((row) => {
        const mode = rateDurationMode(row);
        const rate = headlineRate(row);
        const content = rateConditionContent(row, values.conditions);
        const conditions =
          [
            ...new Set(
              [
                ...content.conditions.map((c) =>
                  [c.title.trim(), c.description.trim()].filter(Boolean).join(": ")
                ),
                ...content.parameters.map((p) =>
                  [p.name.trim(), p.value.trim()].filter(Boolean).join(". ")
                ),
                content.description
              ].filter(Boolean)
            )
          ].join(". ") || "Дополнительные условия не указаны";
        return {
          "@type": "Offer",
          name: rowTitle(row),
          url,
          priceCurrency: values.currencyCode,
          itemOffered: {
            ...common,
            ...(sections.get(row.id) ? { disambiguatingDescription: sections.get(row.id) } : {}),
            name: `${item.product.name} — ${rowTitle(row)}`,
            ...((mode === "all" || mode === "cbr") && rate !== null ? { interestRate: rate } : {}),
            description: `${conditions}. Валюта: ${values.currencyCode}. ${mode === "cbr" || row.rateFixed === false ? "Ставка может меняться. " : ""}${mode === "periods" || mode === "intro" ? "Ставка зависит от периода. " : ""}`,
            feesAndCommissionsSpecification: JSON.stringify({
              conditions: content.conditions,
              parameters: content.parameters,
              openingChannel: row.openingChannel ?? values.openingChannel,
              termMode: row.termMode,
              termFromDays: row.termFromDays,
              termToDays: row.termToDays,
              amountFrom: row.amountFrom,
              amountTo: row.amountTo,
              durationMode: mode,
              periods: row.periods ?? [],
              cbrOffset: row.cbrOffset,
              rateFixed: row.rateFixed,
              includeCapitalization: row.includeCapitalization,
              capitalizationFrequency: row.capitalizationFrequency,
              accrualRules: rateAccrualRules(values, row),
              interestPayment: rateInterestPayment(values, row),
              earlyClosure: values.earlyClosure,
              operations: values.operations
            })
          }
        };
      })
    : item.offer.rates.map((band) => ({
        "@type": "Offer",
        name: band.variantName ?? band.rateKind,
        url,
        priceCurrency: item.offer.currencyCode,
        itemOffered: {
          ...common,
          interestRate: Number(band.nominalRate),
          description:
            (band.conditions ?? item.offer.conditions)
              .map((c) => `${c.title}: ${c.description}`)
              .join("; ") ||
            item.offer.specialConditions ||
            "Без доп условий",
          feesAndCommissionsSpecification: JSON.stringify({
            amountFrom: band.amountFrom,
            amountTo: band.amountTo,
            termFromDays: band.termFromDays,
            termToDays: band.termToDays
          })
        }
      }));
  return {
    "@context": "https://schema.org",
    ...common,
    description:
      item.product.seoDescription ||
      `${item.product.name}: ставки, сроки, суммы и условия ${item.bank.name}.`,
    offers: variants,
    subjectOf: {
      "@type": "CreativeWork",
      url: item.offer.sourceUrl,
      description: `Дата проверки источника: ${item.offer.checkedAt}. ${
        item.offer.sourceNeedsReview ? "Условия требуют проверки у банка" : "Источник условий банка"
      }`
    }
  };
}
