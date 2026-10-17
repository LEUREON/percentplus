/** Shared by the URL reader and the form: no hidden default for zero or invalid amounts. */
export function readDepositAmount(value: string): number | null {
  const raw = value.replace(/\s/g, "").replace(",", ".");
  if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/.test(raw)) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount > 0 && amount <= 100_000_000 ? amount : null;
}

export function depositBankSlugs(values: string[]): string[] {
  return [
    ...new Set(
      values.flatMap((value) => value.split(",").map((slug) => slug.trim())).filter(Boolean)
    )
  ];
}
