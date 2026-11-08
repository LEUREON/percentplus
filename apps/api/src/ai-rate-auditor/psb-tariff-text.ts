const normalizedName = (text: string) => text.normalize("NFKC").replace(/\s+/g, " ").trim()
  .replace(/[.]+$/, "").toLocaleLowerCase("ru-RU").replace(/ё/g, "е");

export function psbTariffModelText(url: string, text: string, productName: string): string | undefined {
  const address = URL.parse(url);
  if (!address || address.protocol !== "https:" || !["psbank.ru", "www.psbank.ru"].includes(address.hostname) ||
      address.pathname !== "/qpstorage/psb/images/conditionsterms.pdf") return;
  const lines = text.split(/\r?\n/);
  const contents = lines.findIndex((line) => /^1\.\s+Условия привлечения и пролонгации срочных банковских вкладов:$/iu.test(line.trim()));
  if (contents < 0) return;
  const heading = /^«([^»]+)»$/u;
  const first = lines.findIndex((line, index) => index > contents && heading.test(line.trim()));
  if (first <= contents + 1) return;
  const names = new Set([...lines.slice(contents + 1, first).join(" ").matchAll(/«([^»]+)»/gu)]
    .map((match) => normalizedName(match[1]!)));
  const target = normalizedName(/«([^»]+)»/u.exec(productName)?.[1] ?? productName);
  if (!names.has(target) || names.size < 4) return;
  const sections = lines.flatMap((line, index) => {
    const title = index >= first ? heading.exec(line.trim())?.[1] : undefined;
    const name = title ? normalizedName(title) : "";
    return names.has(name) ? [{ index, name }] : [];
  });
  if (sections.length < 4 || sections.filter(({ name }) => name === target).length !== 1) return;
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
