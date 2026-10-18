// The gateway constrains syntax and field types; source evidence is still verified locally.
export interface DraftResponseSchema {
  type: string;
  properties?: Record<string, DraftResponseSchema>;
  required?: string[];
  items?: DraftResponseSchema;
  enum?: string[];
  nullable?: boolean;
  minLength?: string;
  maxLength?: string;
  pattern?: string;
  maxItems?: string;
  minimum?: number;
  maximum?: number;
}
const bounded = (max: number): DraftResponseSchema => ({ type: "STRING", maxLength: String(max) });
const text = bounded(4000);
const id = { ...bounded(100), minLength: "1" };
const title = bounded(180);
const flag: DraftResponseSchema = { type: "BOOLEAN" };
const number: DraftResponseSchema = { type: "NUMBER", nullable: true, minimum: 0, maximum: 100 };
const integer: DraftResponseSchema = {
  type: "INTEGER",
  nullable: true,
  minimum: 0,
  maximum: Number.MAX_SAFE_INTEGER
};
const amount: DraftResponseSchema = { ...integer, type: "NUMBER" };
const choice = (...values: string[]): DraftResponseSchema => ({ type: "STRING", enum: values });
const list = (items: DraftResponseSchema, max: number): DraftResponseSchema => ({
  type: "ARRAY",
  items,
  maxItems: String(max)
});
const object = (
  properties: Record<string, DraftResponseSchema>,
  required = Object.keys(properties)
): DraftResponseSchema => ({ type: "OBJECT", properties, required });
const channel = choice("any", "online", "branch");
const kinds = ["base", "new_customer", "salary", "pensioner", "premium", "conditional", "custom"];
const dictionary = (keys: string[], max = 4000) =>
  object(Object.fromEntries(keys.map((key) => [key, bounded(max)])), []);
const condition = object({ id, title, description: text });
const accrual = object({
  balance: choice("daily", "minimum_monthly", "principal"),
  dayCount: choice("365", "actual"),
  openingMonth: choice("partial", "full_only"),
  start: choice("opening", "next_day"),
  capitalizationTiming: choice("anniversary", "month_end")
});
const payment = {
  frequency: choice(
    "",
    "at_maturity",
    "monthly",
    "calendar_monthly",
    "quarterly",
    "annually",
    "daily",
    "custom"
  ),
  frequencyDescription: text
};
const operation = object({
  enabled: flag,
  text: bounded(500),
  hasConditions: flag,
  conditions: text
});

export const PRODUCT_DRAFT_RESPONSE_SCHEMA = object({
  values: object({
    schemaVersion: { type: "INTEGER", minimum: 1, maximum: 1 },
    bankPublicId: bounded(36),
    name: bounded(500),
    productType: choice("deposit", "savings_account"),
    currencyCode: bounded(3),
    openingChannel: channel,
    residentOnly: flag,
    minAmountOnline: amount,
    minAmountBranch: amount,
    rates: list(
      object({
        id,
        variantName: title,
        variantDescription: bounded(2000),
        sectionTitle: title,
        rateKind: choice(...kinds),
        customTitle: title,
        titles: dictionary(kinds, 180),
        descriptions: dictionary(kinds),
        conditions: list(condition, 30),
        parameters: list(
          object({ id, name: title, value: bounded(1000), affectsReturn: flag }),
          30
        ),
        termMode: choice("exact", "range"),
        termFromDays: integer,
        termToDays: integer,
        amountFrom: amount,
        amountTo: amount,
        ratePercent: number,
        rateFixed: flag,
        rateMode: choice("single", "periods"),
        durationMode: choice("all", "intro", "periods", "custom", "cbr"),
        cbrOffset: { ...number, minimum: -100 },
        boundsMode: choice("inherit", "custom"),
        amountEnabled: flag,
        termEnabled: flag,
        channelEnabled: flag,
        openingChannel: channel,
        includeCapitalization: flag,
        capitalizationFrequency: choice("daily", "monthly", "quarterly", "annually"),
        calculationDays: integer,
        periods: list(
          object({
            id,
            unit: choice("days", "months", "calendar_months", "remainder"),
            duration: { ...integer, maximum: 36500 },
            ratePercent: number,
            countStartMonth: flag,
            bankCanChange: flag,
            rateSource: choice("fixed", "base", "row"),
            sourceRowId: bounded(100)
          }),
          30
        ),
        accrualRules: accrual,
        interestPayment: object(payment)
      }),
      200
    ),
    accrualRules: accrual,
    interestPayment: object({
      ...payment,
      destination: choice("", "separate_account", "capitalize", "choice", "custom"),
      destinationDescription: text
    }),
    operations: object({ replenishment: operation, withdrawal: operation, renewal: operation }),
    earlyClosure: object({
      kind: choice("recalculate", "keep", "conditional", "custom"),
      rate: number,
      rateInput: bounded(8),
      descriptions: dictionary(["recalculate", "keep", "conditional", "custom"])
    }),
    conditions: object({ enabled: flag, items: list(condition, 50) }),
    actionLinks: list(object({ id, label: title, url: bounded(8000), showOnCard: flag }), 20)
  }),
  warnings: list(bounded(2000), 300),
  evidence: list(
    object({
      section: {
        type: "STRING",
        pattern: "^(basics|payment|operations|closure|conditions|rates:.+)$"
      },
      sourceId: choice("S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"),
      quote: { type: "STRING", minLength: "8", maxLength: "2000" }
    }),
    1000
  )
});
