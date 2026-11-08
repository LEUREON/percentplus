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
const channel = choice("any", "online", "branch", "atm");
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
const operations = object({ replenishment: operation, withdrawal: operation, renewal: operation });
export const PRODUCT_OPERATIONS_REPAIR_SCHEMA = object({
  operations: { ...operations, nullable: true }
});
const sourceId = choice("S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8");
const evidenceQuote: DraftResponseSchema = { type: "STRING", minLength: "8", maxLength: "2000" };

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
    minAmountAtm: amount,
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
        interestPayment: object(payment),
        customRateDescription: text
      }),
      200
    ),
    accrualRules: accrual,
    interestPayment: object({
      ...payment,
      destination: choice("", "separate_account", "capitalize", "choice", "custom"),
      destinationDescription: text
    }),
    operations,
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
      sourceId,
      quote: evidenceQuote
    }),
    1000
  )
});

const values = PRODUCT_DRAFT_RESPONSE_SCHEMA.properties!.values!;
const rates = values.properties!.rates!;
const rate = rates.items!;
export const DRAFT_SHARED_RATE_FIELDS = Object.keys(rate.properties!).filter((key) => key !== "id");
export const COMPACT_PRODUCT_DRAFT_RESPONSE_SCHEMA: DraftResponseSchema = {
  ...PRODUCT_DRAFT_RESPONSE_SCHEMA,
  properties: {
    ...PRODUCT_DRAFT_RESPONSE_SCHEMA.properties,
    values: {
      ...values,
      properties: {
        ...values.properties,
        rates: { ...rates, items: { ...rate, required: ["id"] } }
      }
    },
    commonRateFields: object(
      Object.fromEntries(DRAFT_SHARED_RATE_FIELDS.map((key) => [key, rate.properties![key]!])),
      []
    ),
    rateEvidenceGroups: list(object({ rowIds: list(id, 200), sourceId, quote: evidenceQuote }), 200)
  }
};

export function productDraftResponseSchema(
  compact: boolean,
  sourceIds?: string[]
): DraftResponseSchema {
  const base = compact ? COMPACT_PRODUCT_DRAFT_RESPONSE_SCHEMA : PRODUCT_DRAFT_RESPONSE_SCHEMA;
  if (!sourceIds?.length) return base;
  const schema = structuredClone(base);
  const sources = choice(...sourceIds);
  schema.properties!.evidence!.items!.properties!.sourceId = sources;
  const groups = schema.properties!.rateEvidenceGroups;
  if (groups) groups.items!.properties!.sourceId = sources;
  return schema;
}
