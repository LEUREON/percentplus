import type { ProductEditorValues, ProductRateRow } from "@bank-scanner/contracts/product-editor";
import { publicAccrualDefaults } from "@bank-scanner/contracts/product-editor-public";
const operation = { enabled: false, text: "Доступно", hasConditions: false, conditions: "" };
export function transferValues(bankPublicId: string, deposit = false): ProductEditorValues {
  const base: ProductRateRow = {
    id: "daily",
    tableVersion: 1,
    variantName: "Базовая",
    variantDescription: "Краткий текст",
    rateKind: "base",
    termMode: "exact",
    termFromDays: 180,
    termToDays: null,
    amountFrom: 10000,
    amountTo: 1000000,
    ratePercent: 11.75,
    openingChannel: "any",
    includeCapitalization: true,
    capitalizationFrequency: "monthly",
    calculationDays: 180,
    manualReturn: null,
    titles: {},
    descriptions: {},
    customTitle: "",
    conditions: [],
    accrualRules: {
      ...publicAccrualDefaults,
      dayCount: "actual",
      capitalizationTiming: "month_end"
    },
    interestPayment: {
      frequency: "calendar_monthly",
      frequencyDescription: "В первый рабочий день месяца"
    }
  };
  const minimum: ProductRateRow = {
    ...base,
    id: "minimum",
    ratePercent: 12.75,
    accrualRules: { ...base.accrualRules!, balance: "minimum_monthly", openingMonth: "full_only" }
  };
  const promo: ProductRateRow = {
    ...base,
    id: "promo",
    variantName: "Новые клиенты",
    rateKind: "new_customer",
    ratePercent: 13,
    durationMode: "periods",
    variantDescription: "Приветственная ставка",
    customRateDescription: "Полное описание",
    conditions: [
      {
        id: "new",
        title: "Новым клиентам",
        description: "Не было счёта за последние 90 дней",
        buttonLabel: "Условия",
        buttonUrl: "https://bank.example/conditions?ref=one",
        actionLabel: "Условия",
        actionUrl: "https://bank.example/conditions?ref=one"
      }
    ],
    periods: [
      {
        id: "first",
        unit: "calendar_months",
        duration: 2,
        ratePercent: 13,
        countStartMonth: true,
        bankCanChange: true,
        rateSource: "fixed"
      },
      {
        id: "tail",
        unit: "remainder",
        duration: null,
        ratePercent: null,
        countStartMonth: false,
        bankCanChange: true,
        rateSource: "row",
        sourceRowId: "daily"
      }
    ]
  };
  const cbr: ProductRateRow = {
    ...base,
    id: "cbr",
    durationMode: "cbr",
    cbrOffset: -0.4,
    ratePercent: 13.6,
    rateFixed: false
  };
  return {
    schemaVersion: 1,
    bankPublicId,
    name: deposit ? "Тестовый вклад" : "Тестовый счёт",
    productType: deposit ? "deposit" : "savings_account",
    openingChannel: "any",
    minAmountOnline: 10000,
    minAmountBranch: 50000,
    currencyCode: "RUB",
    interestPayment: {
      frequency: "",
      frequencyDescription: "",
      destination: "choice",
      destinationDescription: "На счёт или капитализация"
    },
    rates: deposit
      ? [
          {
            ...base,
            id: "principal",
            accrualRules: { ...publicAccrualDefaults, balance: "principal" },
            interestPayment: {
              frequency: "at_maturity",
              frequencyDescription: "В день закрытия вклада"
            }
          }
        ]
      : [base, minimum, promo, cbr],
    operations: {
      replenishment: { ...operation },
      withdrawal: { ...operation },
      renewal: { ...operation }
    },
    earlyClosure: { kind: "recalculate", rate: 0.01, rateInput: "0,01", descriptions: {} },
    conditions: { enabled: false, items: [] },
    actionLinks: [
      {
        id: "open",
        label: "На сайт банка",
        url: "https://bank.example/open?ref=a%2Bb&campaign=crm",
        showOnCard: true
      }
    ]
  };
}
