const normalizedName = (text: string) => text.normalize("NFKC").replace(/\s+/g, " ").trim()
  .replace(/[.]+$/, "").toLocaleLowerCase("ru-RU").replace(/ё/g, "е");

export function psbTariffModelText(url: string, text: string, productName: string): string | undefined {
  const address = URL.parse(url);
  if (!address || address.protocol !== "https:" || !["psbank.ru", "www.psbank.ru"].includes(address.hostname)) return;
  const savingsTariff = address.pathname === "/qpstorage/psb/images/personal/savingsaccount/full_terms_ns.pdf";
  if (!savingsTariff && address.pathname !== "/qpstorage/psb/images/conditionsterms.pdf") return;
  const contentsHeading = savingsTariff
    ? /^Условия привлечения денежных средств на накопительные счета:$/iu
    : /^1\.\s+Условия привлечения и пролонгации срочных банковских вкладов:$/iu;
  const minimumSections = savingsTariff ? 3 : 4;
  const lines = text.split(/\r?\n/);
  const contents = lines.findIndex((line) => contentsHeading.test(line.trim()));
  if (contents < 0) return;
  const heading = /^«([^»]+)»$/u;
  const first = lines.findIndex((line, index) => index > contents && heading.test(line.trim()));
  if (first <= contents + 1) return;
  const names = new Set([...lines.slice(contents + 1, first).join(" ").matchAll(/«([^»]+)»/gu)]
    .map((match) => normalizedName(match[1]!)));
  const target = normalizedName(/«([^»]+)»/u.exec(productName)?.[1] ?? productName);
  if (!names.has(target) || names.size < minimumSections) return;
  const sections = lines.flatMap((line, index) => {
    const title = index >= first ? heading.exec(line.trim())?.[1] : undefined;
    const name = title ? normalizedName(title) : "";
    return names.has(name) ? [{ index, name }] : [];
  });
  if (sections.length < minimumSections || sections.filter(({ name }) => name === target).length !== 1) return;
  const ranges = [{ start: 0, end: first }];
  for (const [position, { index, name }] of sections.entries()) {
    const next = sections[position + 1];
    const section = lines.slice(index, next?.index).join("\n");
    // The final block is retained with the entire suffix, including shared rules and annexes.
    if (!next || name === target || [...section.matchAll(/«([^»]+)»/gu)]
      .some((match) => normalizedName(match[1]!) === target)) {
      const end = next?.index ?? lines.length;
      const last = ranges.at(-1)!;
      if (last.end === index) last.end = end;
      else ranges.push({ start: index, end });
    }
  }
  const excerpt = ranges.map(({ start, end }) => lines.slice(start, end).join("\n"))
    .join("\n\n[Пропущены разделы других продуктов]\n\n");
  return excerpt.length < text.length ? excerpt : undefined;
}
