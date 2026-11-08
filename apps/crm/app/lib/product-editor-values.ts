import type { ProductEditorValues, ProductOperation } from "@bank-scanner/contracts/product-editor";
import type {
  CrmDepositProduct,
  CrmDepositOfferVersion
} from "@bank-scanner/contracts/crm-catalog";
import { emptyProductRateRow } from "./product-rate-rows";
import { newTableRow } from "./rate-table-model";

export function initialProductEditorValues(
  product?: CrmDepositProduct | null,
  version?: CrmDepositOfferVersion | null
): ProductEditorValues {
  const numeric = (v: string | null | undefined) => (v == null || v === "" ? null : Number(v));
  const operation = (
    enabled = false,
    text: string | null = null,
    hasConditions = false,
    fallback = "Доступно"
  ): ProductOperation => ({
    enabled,
    text: text ?? fallback,
    hasConditions,
    conditions: hasConditions ? (text ?? "") : ""
  });
  return {
    schemaVersion: 1,
    residentOnly: version?.residentOnly ?? true,
    currencyCode: version?.currencyCode ?? "RUB",
    interestPayment: {
      frequency:
        version &&
        ["at_maturity", "monthly", "quarterly", "annually", "daily"].includes(
          version.interestPaymentFrequency
        )
          ? (version.interestPaymentFrequency as ProductEditorValues["interestPayment"]["frequency"])
          : "",
      frequencyDescription: "",
      destination: "",
      destinationDescription: version?.capitalizationConditionText ?? ""
    },
    actionLinks: version?.productLinks.length
      ? version.productLinks.map((link, index) => ({
          id: `legacy-link-${index}`,
          label: link.label,
          url: link.url,
          showOnCard:
            link.showOnCard ??
            (version.productLinks.some((item) => item.isPrimary) ? !!link.isPrimary : index === 0)
        }))
      : [{ id: "main", label: "На сайт банка", url: version?.sourceUrl ?? "", showOnCard: true }],
    bankPublicId: product?.bank.publicId ?? "",
    name: product?.name ?? "",
    productType: product?.productType ?? "deposit",
    openingChannel:
      version?.openingChannel === "branch" || version?.openingChannel === "atm"
        ? version.openingChannel
        : ["online", "mobile"].includes(version?.openingChannel ?? "")
          ? "online"
          : "any",
    minAmountOnline: numeric(version?.minAmount),
    minAmountBranch: numeric(version?.minAmountOffline),
    minAmountAtm: version?.openingChannel === "atm" ? numeric(version.minAmount) : null,
    rates: version?.rateBands.length
      ? version.rateBands.map((band) => ({
          ...emptyProductRateRow(band.publicId),
          termMode: band.termFromDays === band.termToDays ? "exact" : "range",
          termFromDays: band.termFromDays,
          termToDays: band.termToDays,
          amountFrom: numeric(band.amountFrom),
          amountTo: numeric(band.amountTo),
          ratePercent: Number(band.nominalRate),
          rateKind: band.rateKind === "promotional" ? "custom" : band.rateKind,
          customTitle: band.rateKind === "promotional" ? "Специальная ставка" : "",
          descriptions:
            band.conditionGroup &&
            !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(band.conditionGroup.trim())
              ? {
                  [band.rateKind === "promotional" ? "custom" : band.rateKind]: band.conditionGroup
                }
              : {},
          manualReturn:
            band.effectiveRate === null
              ? null
              : { value: Number(band.effectiveRate), input: band.effectiveRate.replace(".", ",") },
          includeCapitalization: version.includeCapitalizationInRate ?? false,
          capitalizationFrequency: ["daily", "monthly", "quarterly", "annually"].includes(
            version.interestPaymentFrequency
          )
            ? (version.interestPaymentFrequency as "monthly")
            : "monthly"
        }))
      : [newTableRow("first-rate")],
    operations: {
      replenishment: operation(
        version?.replenishmentAvailable,
        version?.replenishmentConditionText,
        version?.replenishmentHasAddl
      ),
      withdrawal: operation(
        version?.partialWithdrawalAvailable,
        version?.partialWithdrawalConditionText,
        version?.partialWithdrawalHasAddl
      ),
      renewal: operation(
        version?.autoRenewalAvailable,
        version?.autoRenewalConditionText,
        version?.autoRenewalHasAddl,
        "Предусмотрена"
      )
    },
    conditions: {
      enabled: !!version?.conditions.length,
      items: (version?.conditions ?? []).map((condition, index) => ({
        id: `legacy-condition-${index}`,
        title: condition.title,
        description: condition.description
      }))
    },
    earlyClosure: {
      kind: version && version.earlyTerminationRule !== "demand_rate" ? "custom" : "recalculate",
      rate: numeric(version?.earlyTerminationRate) ?? 0.01,
      rateInput: (version?.earlyTerminationRate ?? "0.01").replace(".", ","),
      descriptions: version?.earlyTerminationText
        ? {
            [version.earlyTerminationRule === "demand_rate" ? "recalculate" : "custom"]:
              version.earlyTerminationText
          }
        : {}
    }
  };
}

export { normalizeProductEditorValues } from "@bank-scanner/contracts/product-editor";
