import { BadRequestException } from "@nestjs/common";
import {
  normalizeProductEditorValues,
  PRODUCT_OPENING_CHANNELS,
  type ProductEditorValues
} from "@bank-scanner/contracts/product-editor";

function fail(): never {
  throw new BadRequestException("Некорректные данные черновика.");
}
function object(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return fail();
  return v as Record<string, unknown>;
}
function text(v: unknown, max = 4000): void {
  if (typeof v !== "string" || v.length > max) fail();
}
function choice(v: unknown, options: readonly unknown[]): void {
  if (!options.includes(v)) fail();
}
function number(v: unknown, max = Number.MAX_SAFE_INTEGER, integer = false): void {
  if (
    v !== null &&
    (typeof v !== "number" ||
      !Number.isFinite(v) ||
      v < 0 ||
      v > max ||
      (integer && !Number.isSafeInteger(v)))
  )
    fail();
}
function amount(v: unknown): void {
  number(v);
  // Check decimal notation, avoiding floating-point errors such as 0.29 * 100.
  if (v !== null && !/^\d+(?:\.\d{1,2})?$/.test(String(v))) fail();
}
function signedNumber(v: unknown, min = -100, max = 100): void {
  if (v !== null && (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max)) fail();
}
function bool(v: unknown): void {
  if (typeof v !== "boolean") fail();
}
function texts(v: unknown, keys: string[], max: number): void {
  for (const [key, value] of Object.entries(object(v))) {
    choice(key, keys);
    text(value, max);
  }
}
function accrualRules(v: unknown): void {
  const rules = object(v);
  choice(rules.balance, ["daily", "minimum_monthly", "principal"]);
  choice(rules.dayCount, ["365", "actual"]);
  choice(rules.openingMonth, ["partial", "full_only"]);
  choice(rules.start, ["opening", "next_day"]);
  choice(rules.capitalizationTiming, ["anniversary", "month_end"]);
}
function paymentSchedule(v: unknown): void {
  const payment = object(v);
  choice(payment.frequency, [
    "",
    "at_maturity",
    "monthly",
    "calendar_monthly",
    "quarterly",
    "annually",
    "daily",
    "custom"
  ]);
  text(payment.frequencyDescription);
}
export function parseEditorValues(value: unknown): ProductEditorValues {
  const v = object(value);
  if (JSON.stringify(v).length > 300_000) fail();
  choice(v.schemaVersion, [1]);
  if (v.residentOnly !== undefined) bool(v.residentOnly);
  text(v.bankPublicId, 36);
  if (
    v.bankPublicId !== "" &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v.bankPublicId))
  )
    fail();
  text(v.name, 500);
  choice(v.productType, ["deposit", "savings_account"]);
  choice(v.openingChannel, PRODUCT_OPENING_CHANNELS);
  amount(v.minAmountOnline);
  amount(v.minAmountBranch);
  if (v.minAmountAtm !== undefined) amount(v.minAmountAtm);
  if (!Array.isArray(v.rates) || v.rates.length > 200) fail();
  const kinds = ["base", "new_customer", "salary", "pensioner", "premium", "conditional", "custom"];
  const ids = new Set<string>();
  for (const raw of v.rates) {
    const r = object(raw);
    if (r.accrualRules !== undefined) accrualRules(r.accrualRules);
    if (r.interestPayment !== undefined) paymentSchedule(r.interestPayment);
    text(r.id, 100);
    if (!r.id || ids.has(String(r.id))) fail();
    ids.add(String(r.id));
    if (r.tableVersion !== undefined) choice(r.tableVersion, [1]);
    if (r.variantName !== undefined) text(r.variantName, 180);
    if (r.variantDescription !== undefined) text(r.variantDescription, 2000);
    if (r.sectionTitle !== undefined) text(r.sectionTitle, 180);
    for (const key of ["conditions", "parameters"]) {
      if (r[key] === undefined) continue;
      if (!Array.isArray(r[key]) || r[key].length > 30) fail();
      const itemIds = new Set<string>();
      for (const rawItem of r[key]) {
        const item = object(rawItem);
        text(item.id, 100);
        if (!item.id || itemIds.has(String(item.id))) fail();
        itemIds.add(String(item.id));
        if (key === "conditions") {
          text(item.title, 180);
          text(item.description);
          if (item.buttonLabel !== undefined && item.buttonLabel !== null)
            text(item.buttonLabel, 180);
          if (item.buttonUrl !== undefined && item.buttonUrl !== null) text(item.buttonUrl, 8000);
          if (item.actionLabel !== undefined && item.actionLabel !== null)
            text(item.actionLabel, 180);
          if (item.actionUrl !== undefined && item.actionUrl !== null) text(item.actionUrl, 8000);
        } else {
          text(item.name, 180);
          text(item.value, 1000);
          bool(item.affectsReturn);
        }
      }
    }
    choice(r.termMode, ["exact", "range"]);
    for (const field of ["termFromDays", "termToDays", "calculationDays"])
      number(r[field], undefined, true);
    amount(r.amountFrom);
    amount(r.amountTo);
    number(r.ratePercent, 100);
    for (const key of ["amountEnabled", "termEnabled", "channelEnabled", "rateFixed"])
      if (r[key] !== undefined) bool(r[key]);
    if (r.durationMode !== undefined)
      choice(r.durationMode, ["all", "intro", "periods", "custom", "cbr"]);
    if (r.cbrOffset !== undefined) signedNumber(r.cbrOffset, -100, 100);
    if (r.boundsMode !== undefined) choice(r.boundsMode, ["inherit", "custom"]);
    for (const key of ["openingChannel", "checkChannel"])
      if (r[key] !== undefined) choice(r[key], PRODUCT_OPENING_CHANNELS);
    if (r.checkAmount !== undefined) amount(r.checkAmount);
    if (r.customRateDescription !== undefined) text(r.customRateDescription);
    if (r.tiers !== undefined) {
      if (!Array.isArray(r.tiers) || r.tiers.length > 100) fail();
      const tierIds = new Set<string>();
      for (const rawTier of r.tiers) {
        const tier = object(rawTier);
        text(tier.id, 100);
        if (!tier.id || tierIds.has(String(tier.id))) fail();
        tierIds.add(String(tier.id));
        amount(tier.amountFrom);
        amount(tier.amountTo);
        for (const key of ["termFromDays", "termToDays"]) number(tier[key], undefined, true);
        number(tier.ratePercent, 100);
        choice(tier.openingChannel, PRODUCT_OPENING_CHANNELS);
      }
    }
    if (r.rateMode !== undefined) choice(r.rateMode, ["single", "periods"]);
    if (r.openingDate !== undefined) {
      text(r.openingDate, 10);
      if (r.openingDate !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(String(r.openingDate))) fail();
    }
    if (r.periodDescription !== undefined && r.periodDescription !== null)
      text(r.periodDescription);
    if (r.periods !== undefined) {
      if (!Array.isArray(r.periods) || r.periods.length > 30) fail();
      const periodIds = new Set<string>();
      for (const [index, rawPeriod] of r.periods.entries()) {
        const period = object(rawPeriod);
        text(period.id, 100);
        if (!period.id || periodIds.has(String(period.id))) fail();
        periodIds.add(String(period.id));
        choice(period.unit, ["days", "months", "calendar_months", "remainder"]);
        if (period.unit === "remainder" && index !== r.periods.length - 1) fail();
        number(period.duration, 36500, true);
        number(period.ratePercent, 100);
        bool(period.countStartMonth);
        bool(period.bankCanChange);
        if (period.rateSource !== undefined) choice(period.rateSource, ["fixed", "base", "row"]);
        if (period.sourceRowId !== undefined) text(period.sourceRowId, 100);
      }
    }
    bool(r.includeCapitalization);
    choice(r.capitalizationFrequency, ["daily", "monthly", "quarterly", "annually"]);
    choice(r.rateKind, kinds);
    text(r.customTitle, 180);
    texts(r.titles, kinds, 180);
    texts(r.descriptions, kinds, 4000);
    if (r.manualReturn !== null) {
      const m = object(r.manualReturn);
      number(m.value);
      text(m.input, 20);
    }
  }
  const ops = object(v.operations);
  for (const key of ["replenishment", "withdrawal", "renewal"]) {
    const o = object(ops[key]);
    bool(o.enabled);
    bool(o.hasConditions);
    text(o.text, 500);
    text(o.conditions);
  }
  const c = object(v.earlyClosure);
  const rules = ["recalculate", "keep", "conditional", "custom"];
  choice(c.kind, rules);
  number(c.rate, 100);
  text(c.rateInput, 8);
  texts(c.descriptions, rules, 4000);
  const conditions = object(
    v.conditions === undefined ? { enabled: false, items: [] } : v.conditions
  );
  bool(conditions.enabled);
  if (!Array.isArray(conditions.items) || conditions.items.length > 50) fail();
  const conditionIds = new Set<string>();
  for (const raw of conditions.items) {
    const item = object(raw);
    text(item.id, 100);
    if (!item.id || conditionIds.has(String(item.id))) fail();
    conditionIds.add(String(item.id));
    text(item.title, 180);
    text(item.description, 4000);
    if (item.buttonLabel !== undefined && item.buttonLabel !== null) text(item.buttonLabel, 180);
    if (item.buttonUrl !== undefined && item.buttonUrl !== null) text(item.buttonUrl, 8000);
    if (item.actionLabel !== undefined && item.actionLabel !== null) text(item.actionLabel, 180);
    if (item.actionUrl !== undefined && item.actionUrl !== null) text(item.actionUrl, 8000);
  }
  if (v.accrualRules !== undefined) {
    accrualRules(v.accrualRules);
  }
  if (v.currencyCode !== undefined) {
    text(v.currencyCode, 3);
    if (!/^[A-Z]{0,3}$/.test(String(v.currencyCode))) fail();
  }
  if (v.interestPayment !== undefined) {
    const payment = object(v.interestPayment);
    paymentSchedule(payment);
    choice(payment.destination, ["", "separate_account", "capitalize", "choice", "custom"]);
    text(payment.frequencyDescription);
    text(payment.destinationDescription);
  }
  if (v.actionLinks !== undefined) {
    if (!Array.isArray(v.actionLinks) || v.actionLinks.length > 20) fail();
    const linkIds = new Set<string>();
    for (const raw of v.actionLinks) {
      const link = object(raw);
      text(link.id, 100);
      if (!link.id || linkIds.has(String(link.id))) fail();
      linkIds.add(String(link.id));
      text(link.label, 180);
      // Drafts accept unfinished URLs; only complete HTTP(S) URLs become links.
      text(link.url, 8000);
      bool(link.showOnCard);
    }
  }
  return normalizeProductEditorValues({ ...v, conditions } as unknown as ProductEditorValues);
}
