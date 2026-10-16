const nullableText = { type: ["string", "null"] };
const condition = {
  type: "object",
  properties: {
    id: { type: "string" },
    title: { type: "string" },
    description: { type: "string" },
    required: { type: "boolean" },
    affectsRate: { type: "boolean" },
    buttonLabel: { type: "string" },
    buttonUrl: { type: "string", format: "uri" },
    actionLabel: { type: "string" },
    actionUrl: { type: "string", format: "uri" }
  },
  required: ["title", "description"]
};
const conditions = {
  type: "array",
  items: { $ref: "#/components/schemas/RateCondition" },
  description:
    "Structured conditions of this rate only. Also read the matching editorValues rate's customRateDescription before concluding there are no additional conditions."
};
const decimal = { type: "string", pattern: "^[0-9]+(?:\\.[0-9]+)?$" };
export const depositApiSchemas = {
  PaymentSchedule: {
    type: "object",
    properties: {
      frequency: {
        type: "string",
        enum: [
          "",
          "daily",
          "monthly",
          "calendar_monthly",
          "quarterly",
          "annually",
          "at_maturity",
          "custom"
        ]
      },
      frequencyDescription: { type: "string" }
    },
    required: ["frequency", "frequencyDescription"]
  },
  AccrualRules: {
    type: "object",
    properties: {
      balance: { type: "string", enum: ["daily", "minimum_monthly", "principal"] },
      dayCount: { type: "string", enum: ["365", "actual"] },
      openingMonth: { type: "string", enum: ["partial", "full_only"] },
      start: { type: "string", enum: ["opening", "next_day"] },
      capitalizationTiming: { type: "string", enum: ["anniversary", "month_end"] }
    },
    required: ["balance", "dayCount", "openingMonth", "start", "capitalizationTiming"]
  },
  RateCondition: condition,
  PageInfo: {
    type: "object",
    properties: {
      hasNextPage: { type: "boolean" },
      nextCursor: nullableText
    },
    required: ["hasNextPage", "nextCursor"]
  },
  PublicRateBand: {
    type: "object",
    properties: {
      interestPayment: {
        $ref: "#/components/schemas/PaymentSchedule",
        description: "Resolved payment schedule of this variant."
      },
      accrualRules: {
        $ref: "#/components/schemas/AccrualRules",
        description: "Resolved rules of this variant, including legacy defaults."
      },
      conditionGroup: { ...nullableText, description: "Related editorValues.rates[].id" },
      variantName: { type: "string" },
      sectionTitle: { type: "string", description: "Заголовок группы ставок; не условие ставки" },
      conditions,
      nominalRate: {
        ...decimal,
        description: "Annual nominal percentage, not CBR offset or term return"
      },
      effectiveRate: nullableText,
      rateKind: { type: "string" },
      amountFrom: decimal,
      amountTo: nullableText,
      termFromDays: { type: "integer" },
      termToDays: { type: "integer" }
    },
    required: [
      "nominalRate",
      "conditionGroup",
      "rateKind",
      "amountFrom",
      "amountTo",
      "termFromDays",
      "termToDays"
    ]
  },
  EditorRateRow: {
    type: "object",
    description:
      "Full saved rules for a single rate. Read periods, amount and term bounds, channel, CBR offset, capitalization and manual calculation together.",
    properties: {
      interestPayment: {
        $ref: "#/components/schemas/PaymentSchedule",
        description:
          "Optional per-variant payment frequency and description; legacy product schedule is the fallback."
      },
      accrualRules: {
        $ref: "#/components/schemas/AccrualRules",
        description:
          "Optional variant override. Otherwise use product accrualRules, then daily defaults."
      },
      id: { type: "string" },
      variantName: { type: "string" },
      variantDescription: {
        type: "string",
        description:
          "Optional display text for the rate selector (step 3), independent of rate conditions. Not a requirement or calculation rule."
      },
      conditions,
      ratePercent: { type: ["number", "null"] },
      cbrOffset: {
        type: ["number", "null"],
        description: "Offset from CBR key rate in percentage points"
      },
      rateFixed: { type: "boolean" },
      durationMode: { type: "string", enum: ["all", "intro", "periods", "custom", "cbr"] },
      periods: { type: "array", items: { type: "object", additionalProperties: true } },
      customRateDescription: {
        type: "string",
        description: "Full condition or calculation text, independent of variantDescription."
      }
    },
    required: ["id"]
  },
  PublicDepositItem: {
    type: "object",
    properties: {
      publicId: { type: "string" },
      bank: { type: "object" },
      product: { type: "object" },
      offer: {
        type: "object",
        properties: {
          matchedRate: { ...decimal, description: "Selected nominal annual rate" },
          matchedRateId: { type: "string" },
          matchedTermDays: { type: "integer" },
          currencyCode: { type: "string" },
          termReturnPercent: {
            ...nullableText,
            description:
              "Total return percent for the selected term; not annual APR; null if unknown"
          },
          effectiveRate: {
            ...nullableText,
            description:
              "Legacy field: on editor-backed offers this is term return percent. Prefer termReturnPercent; never assume annual APR."
          },
          conditions,
          rates: { type: "array", items: { $ref: "#/components/schemas/PublicRateBand" } },
          checkedAt: { type: "string", format: "date-time" },
          sourceUrl: { type: "string", format: "uri" },
          sourceNeedsReview: { type: "boolean" },
          editorValues: {
            type: "object",
            properties: {
              rates: { type: "array", items: { $ref: "#/components/schemas/EditorRateRow" } }
            },
            additionalProperties: true
          }
        },
        required: [
          "matchedRate",
          "matchedTermDays",
          "currencyCode",
          "conditions",
          "rates",
          "checkedAt",
          "sourceUrl"
        ]
      }
    },
    required: ["publicId", "bank", "product", "offer"]
  },
  DepositCatalogResponse: {
    type: "object",
    properties: {
      canonical: { type: "string", format: "uri" },
      generatedAt: { type: "string", format: "date-time" },
      data: {
        type: "object",
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/PublicDepositItem" } },
          pageInfo: { $ref: "#/components/schemas/PageInfo" }
        },
        required: ["items", "pageInfo"]
      }
    },
    required: ["canonical", "generatedAt", "data"]
  },
  DepositDetailResponse: {
    type: "object",
    properties: {
      canonical: { type: "string", format: "uri" },
      generatedAt: { type: "string", format: "date-time" },
      data: { $ref: "#/components/schemas/PublicDepositItem" }
    },
    required: ["canonical", "generatedAt", "data"]
  }
};
export const paginationParameters = [
  {
    in: "query",
    name: "cursor",
    description: "Use data.pageInfo.nextCursor with the same filters and sort",
    schema: { type: "string" }
  },
  {
    in: "query",
    name: "limit",
    schema: { type: "integer", minimum: 1, maximum: 100, default: 100 }
  }
];
export const extraDepositParameters = [
  ...paginationParameters,
  ...[
    "autoRenewal",
    "capitalization",
    "insuredOnly",
    "nonResident",
    "partialWithdrawal",
    "replenishment",
    "withoutSubscription",
    "withoutSpending",
    "withoutNewMoney",
    "withoutNewCustomer"
  ].map((name) => ({ in: "query", name, schema: { type: "boolean" } })),
  ...["termFromDays", "termToDays"].map((name) => ({
    in: "query",
    name,
    schema: { type: "integer", minimum: 1, maximum: 36500 }
  })),
  { in: "query", name: "rateTo", schema: { type: "number", minimum: 0, maximum: 100 } },
  {
    in: "query",
    name: "openingChannel",
    schema: { type: "string", enum: ["online", "mobile", "branch", "any"] }
  },
  {
    in: "query",
    name: "productType",
    schema: { type: "string", enum: ["deposit", "savings_account"] }
  },
  {
    in: "query",
    name: "earlyTerminationRule",
    schema: { type: "string", enum: ["demand_rate", "preferential", "custom"] }
  },
  {
    in: "query",
    name: "interestPaymentFrequency",
    description: "Filters the rate variant's payment schedule, independently of its balance basis.",
    schema: {
      type: "string",
      enum: [
        "daily",
        "monthly",
        "calendar_monthly",
        "quarterly",
        "annually",
        "at_maturity",
        "upfront"
      ]
    }
  },
  {
    in: "query",
    name: "accrualBalance",
    description:
      "Filter the selected rate variant by its interest calculation balance, using legacy product rules only as fallback.",
    schema: { type: "string", enum: ["daily", "minimum_monthly", "principal"] }
  }
];
