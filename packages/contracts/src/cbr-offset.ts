/** Verify a signed additive formula or one identified table cell with a sourced CBR definition. */
export function cbrOffsetEvidence(
  quote: string,
  expected: number,
  table?: { context: string; formulaQuote: string }
): boolean {
  const text = quote
    .toLowerCase()
    .replace(/[−–—]/g, "-")
    .replace(/[\u00a0\u202f]/g, " ");
  if (/не\s+(?:более|менее|выше|ниже)|умнож|делит|максимум|минимум/.test(text)) return false;
  const key =
    "(?:ключев(?:ая|ой|ую)\\s+ставк(?:а|и|у|е)(?:\\s+(?:банка\\s+россии|цб(?:\\s+рф)?|бр))?|ставк(?:а|и|у|е)\\s+цб(?:\\s+рф)?|кс)";
  const formula = new RegExp(
    `(?<![а-яa-z])${key}\\s*\\*?\\s*([+-]|плюс|минус)\\s*(\\d+(?:[.,]\\d+)?)\\s*(?:%|п\\.?\\s*п\\.?|процентн(?:ых|ый|ого)\\s+пункт(?:а|ов)?)`,
    "g"
  );
  const matches = [...text.matchAll(formula)];
  if (
    matches.some(
      (match) =>
        /(?:[*×/+]|плюс|минус)\s*\(*\s*$/.test(text.slice(0, match.index)) ||
        /^\s*\)*\s*(?:[*×/]|[+-]\s*\d|плюс|минус)/.test(text.slice(match.index! + match[0].length))
    )
  )
    return false;
  const offsets = matches.map(
    (match) =>
      (match[1] === "-" || match[1] === "минус" ? -1 : 1) * Number(match[2]!.replace(",", "."))
  );
  const direct =
    Number.isFinite(expected) &&
    offsets.length > 0 &&
    offsets.every((offset) => Math.abs(offset - expected) < 0.000001);
  return direct || (!!table && cbrOffsetTableEvidence(quote, expected, table));
}

const normalize = (text: string) =>
  text.toLowerCase().replace(/[−–—]/g, "-").replace(/\s+/g, " ").trim();
const restricted = /не\s+(?:более|менее|выше|ниже)|умнож|делит|максимум|минимум|[*×/]/;

/** Return a verbatim definition from the source; never use the editor's formula as proof. */
export function cbrOffsetDefinition(text: string): string | null {
  for (const sentence of text.split(/(?<=[.!?])\s+|\n\s*\n/)) {
    const quote = sentence.trim();
    const normalized = normalize(quote);
    if (
      quote.length > 600 ||
      restricted.test(normalized) ||
      /(?<![а-яa-z])минус(?![а-яa-z])/.test(normalized) ||
      (normalized.match(/\+|(?<![а-яa-z])плюс(?![а-яa-z])/g)?.length ?? 0) !== 1
    )
      continue;
    if (
      /(?:ключев(?:ая|ой|ую)\s+ставк(?:а|и|у|е)|ставк(?:а|и|у|е)\s+цб|(?<![а-яa-z])кс(?![а-яa-z]))[^=+%;.!?]{0,180}(?:\+|плюс)\s*(?:фиксированн(?:ое\s+значение|ая\s+надбавка)|надбавка|маржа|поправка)(?:[.\s]|$)/i.test(
        normalized
      )
    )
      return quote;
  }
  return null;
}

function cbrOffsetTableEvidence(
  quote: string,
  expected: number,
  proof: { context: string; formulaQuote: string }
): boolean {
  if (!Number.isFinite(expected) || !cbrOffsetDefinition(proof.formulaQuote)) return false;
  let context: Record<string, unknown>;
  try {
    context = JSON.parse(proof.context);
  } catch {
    return false;
  }
  if (
    !context ||
    context.durationMode !== "cbr" ||
    typeof context.termFromDays !== "number" ||
    context.termFromDays !== context.termToDays ||
    typeof context.amountFrom !== "number" ||
    typeof context.amountTo !== "number" ||
    typeof context.currency !== "string" ||
    !/^[A-Z]{3}$/.test(context.currency)
  )
    return false;
  const lines = quote.split(/\r?\n/);
  const first = lines.findIndex((line) => line.trim().startsWith("|"));
  if (
    first < 1 ||
    !/(?:фиксированн(?:ое|ого)\s+значени[ея]|надбавк[аи]|марж[аи]|поправк[аи])/.test(
      normalize(lines.slice(0, first).join(" "))
    )
  )
    return false;
  const cells = (line: string) =>
    line
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|")
      .map(normalize);
  const headers = cells(lines[first]!);
  const separator = cells(lines[first + 1] ?? "");
  if (separator.length !== headers.length || !separator.every((cell) => /^:?-{3,}:?$/.test(cell)))
    return false;
  const columns = headers.flatMap((cell, index) => {
    const days = cell.match(/^(\d+)\s*(?:день|дня|дней|дн\.?)$/);
    return days && Number(days[1]) === context.termFromDays ? [index] : [];
  });
  if (columns.length !== 1) return false;
  const symbols: Record<string, string> = {
    RUB: "₽|руб(?:лей|ля|ль)?\\.?",
    USD: "\\$",
    EUR: "€",
    CNY: "¥|юан(?:ь|я|ей)"
  };
  const currency = new RegExp(
    `(?:${context.currency.toLowerCase()}${symbols[context.currency] ? `|${symbols[context.currency]}` : ""})`,
    "g"
  );
  const values: number[] = [];
  for (const line of lines.slice(first + 2)) {
    if (!line.trim().startsWith("|")) break;
    const row = cells(line);
    if (row.length !== headers.length) return false;
    // Exactly one row and one term column must correspond to the published bounds.
    if (!currency.test(row[0]!)) continue;
    currency.lastIndex = 0;
    const range = row[0]!
      .replace(currency, "")
      .trim()
      .match(/^(?:от\s*)?([\d\s]+)\s*(?:до|-)\s*([\d\s]+)$/);
    if (
      !range ||
      Number(range[1]!.replace(/\s/g, "")) !== context.amountFrom ||
      Number(range[2]!.replace(/\s/g, "")) !== context.amountTo
    )
      continue;
    const value = row[columns[0]!]!.match(/^([+-]?\d+(?:[.,]\d+)?)\s*(?:%|п\.?\s*п\.?)$/);
    if (!value) return false;
    values.push(Number(value[1]!.replace(",", ".")));
  }
  return values.length === 1 && Math.abs(values[0]! - expected) < 0.000001;
}
