// Keep editor checks in sync with the API's decimal and range constraints.
export interface EditorRateBand {
  amountFrom: string;
  amountTo: string;
  nominalRate: string;
  termFromDays: string;
  termToDays: string;
  rateKind: string;
  conditionGroup: string;
}

export function decimal(value: string): string {
  return value.replace(/\s/g, "").replace(",", ".");
}

const amountPattern = /^(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,2})?$/;
const ratePattern = /^(?:0|[1-9][0-9]{0,2})(?:\.[0-9]{1,4})?$/;
const cents = (value: string) => {
  const [whole = "0", fraction = ""] = decimal(value).split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
};

export function validAmount(value: string): boolean {
  return amountPattern.test(decimal(value));
}

export function validRate(value: string): boolean {
  return ratePattern.test(decimal(value)) && Number(decimal(value)) <= 100;
}

export function validHttpUrl(value: string): boolean {
  try {
    return ["http:", "https:"].includes(new URL(value.trim()).protocol);
  } catch {
    return false;
  }
}

export function rateBandsError(bands: EditorRateBand[]): string | null {
  if (bands.length === 0) return "Добавьте хотя бы один вариант ставки.";
  for (const [index, band] of bands.entries()) {
    const label = `Ставка ${index + 1}`;
    const from = Number(band.termFromDays);
    const to = Number(band.termToDays);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > 36500 || to < from) {
      return `${label}: срок — целое число от 1 до 36 500 дней; конец не раньше начала.`;
    }
    if (!validAmount(band.amountFrom) || (band.amountTo.trim() && !validAmount(band.amountTo))) {
      return `${label}: укажите сумму без знака валюты, не более двух знаков после запятой.`;
    }
    if (band.amountTo.trim() && cents(band.amountTo) < cents(band.amountFrom)) {
      return `${label}: максимальная сумма не может быть меньше минимальной.`;
    }
    if (!validRate(band.nominalRate))
      return `${label}: укажите процент от 0 до 100 (до четырёх знаков после запятой).`;
  }
  for (const [index, band] of bands.entries()) {
    for (let otherIndex = index + 1; otherIndex < bands.length; otherIndex++) {
      const other = bands[otherIndex]!;
      if (
        band.rateKind !== other.rateKind ||
        band.conditionGroup.trim() !== other.conditionGroup.trim()
      )
        continue;
      const amountsOverlap =
        (!band.amountTo.trim() || cents(other.amountFrom) <= cents(band.amountTo)) &&
        (!other.amountTo.trim() || cents(band.amountFrom) <= cents(other.amountTo));
      if (
        amountsOverlap &&
        Number(band.termFromDays) <= Number(other.termToDays) &&
        Number(other.termFromDays) <= Number(band.termToDays)
      ) {
        return `Ставки ${index + 1} и ${otherIndex + 1} пересекаются по сумме и сроку. Разделите диапазоны или укажите разные условия ставки.`;
      }
    }
  }
  return null;
}

// One source of truth: the overall bounds come from the actual rate table.
// Return null while typing incomplete data; never manufacture a zero amount.
export function rateBounds(bands: EditorRateBand[]) {
  if (
    bands.length === 0 ||
    bands.some(
      (band) =>
        !validAmount(band.amountFrom) ||
        (band.amountTo.trim() && !validAmount(band.amountTo)) ||
        !Number.isInteger(Number(band.termFromDays)) ||
        Number(band.termFromDays) < 1 ||
        !Number.isInteger(Number(band.termToDays)) ||
        Number(band.termToDays) < 1
    )
  )
    return null;
  const min = bands.reduce(
    (best, band) => (cents(band.amountFrom) < cents(best) ? band.amountFrom : best),
    bands[0]!.amountFrom
  );
  const max = bands.some((band) => !band.amountTo.trim())
    ? ""
    : bands.reduce(
        (best, band) => (cents(band.amountTo) > cents(best) ? band.amountTo : best),
        bands[0]!.amountTo
      );
  return {
    minAmount: decimal(min),
    maxAmount: decimal(max),
    minTermDays: String(Math.min(...bands.map((band) => Number(band.termFromDays)))),
    maxTermDays: String(Math.max(...bands.map((band) => Number(band.termToDays))))
  };
}

export function mergeEditorialDetails(previous: unknown, edited: Record<string, unknown>) {
  const record = (value: unknown): Record<string, unknown> =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const original = record(previous);
  return {
    ...original,
    ...edited,
    opening: { ...record(original.opening), ...record(edited.opening) },
    presentation: { ...record(original.presentation), ...record(edited.presentation) }
  };
}

export function revealInvalidField(event: { target: EventTarget }) {
  if (!(event.target instanceof HTMLElement)) return;
  let parent = event.target.parentElement;
  while (parent) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
    parent = parent.parentElement;
  }
}
