import { describe, expect, it } from "vitest";
import { DraftOperationsFormatError, parseProductDraft, replaceDraftOperations } from "./product-draft-response.js";
import { productDraftFixture } from "./fixtures/product-draft.js";
import { draftStyleExample } from "./product-draft-prompt.js";

describe("generated product draft validation", () => {
  const partialDraft = { clearUnverifiedRates: true, restoreUnverifiedSections: true };
  it("moves a long operation explanation without dropping any existing condition text", () => {
    const { original, doc, answer } = productDraftFixture();
    const text = "Ограничение действует со дня пополнения. ".repeat(16).trim();
    const conditions = "Лимит пополнения составляет 10 000 рублей.";
    answer.values.operations.replenishment = { enabled: true, hasConditions: true, text, conditions };
    answer.evidence.push({ section: "operations", sourceId: "S1", quote: doc.text });
    const result = parseProductDraft(JSON.stringify(answer), original, doc, { recoverEvidence: true });
    expect(result.values.operations.replenishment).toEqual({
      enabled: true, hasConditions: true, text: "", conditions: `${text}\n\n${conditions}`
    });
  });
  it("rejects a format repair that changes a known operation rule", () => {
    const { original, doc, answer } = productDraftFixture();
    const operations = structuredClone(answer.values.operations);
    operations.withdrawal.enabled = !operations.withdrawal.enabled;
    Object.assign(answer.values.operations.withdrawal, { text: null });
    try {
      parseProductDraft(JSON.stringify(answer), original, doc, { recoverEvidence: true });
      expect.unreachable("The malformed operation should be rejected");
    } catch (error) {
      expect(error).toBeInstanceOf(DraftOperationsFormatError);
      expect(() => replaceDraftOperations(error as DraftOperationsFormatError, JSON.stringify({ operations })))
        .toThrow("Операции");
    }
  });
  it("restores an unused editor title when the automation reply gives a valid variant name", () => {
    const { original, doc, answer } = productDraftFixture();
    const row = answer.values.rates[0]!;
    row.variantName = "На ежедневный остаток";
    Reflect.deleteProperty(row, "customTitle");
    const result = parseProductDraft(JSON.stringify(answer), original, doc, {
      recoverEvidence: true
    });
    expect(result.values.rates[0]).toMatchObject({
      variantName: row.variantName,
      ratePercent: row.ratePercent,
      customTitle: ""
    });
    Reflect.deleteProperty(row, "variantName");
    expect(() =>
      parseProductDraft(JSON.stringify(answer), original, doc, { recoverEvidence: true })
    ).toThrow("Название ставки");
  });
  it("preserves a sourced special rate formula without inventing an annual percentage", () => {
    const { original, doc, answer } = productDraftFixture();
    const row = answer.values.rates[0]!;
    const formula = "Надбавка применяется только к доле новых денег в общей сумме вклада.";
    row.durationMode = "custom";
    row.ratePercent = null;
    row.customRateDescription = formula;
    answer.evidence[0]!.quote = formula;
    answer.values.rates = [row];
    answer.evidence = [answer.evidence[0]!];
    const parsed = parseProductDraft(JSON.stringify(answer), original, {
      ...doc,
      text: `${doc.text} ${formula}`
    });
    expect(parsed.values.rates[0]).toMatchObject({
      durationMode: "custom",
      ratePercent: null,
      customRateDescription: formula
    });
    expect(parsed.warnings).not.toContain(
      `Ставка «${row.variantName || row.id}»: проверьте незаполненное числовое значение.`
    );
  });
  it("keeps verified rates when the sixth operations quote is invented, restoring the entire operations section", () => {
    const { original, doc, answer } = productDraftFixture();
    const before = structuredClone(original);
    answer.values.operations.replenishment.enabled = true;
    answer.values.operations.withdrawal.enabled = true;
    answer.values.operations.withdrawal.conditions = "Выдуманное условие снятия";
    answer.evidence.push({ section: "operations", sourceId: "S1", quote: "Пополнение доступно." });
    answer.evidence.push({
      section: "operations",
      sourceId: "S1",
      quote: "Пополнение и снятие всегда доступны без ограничений."
    });
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "Подтверждение №6"
    );
    const result = parseProductDraft(JSON.stringify(answer), original, doc, partialDraft);
    expect(result.values.operations).toEqual(before.operations);
    expect(result.values.rates.map(({ id, ratePercent }) => ({ id, ratePercent }))).toEqual(
      answer.values.rates.map(({ id, ratePercent }) => ({ id, ratePercent }))
    );
    expect(result.evidence.every((proof) => proof.section !== "operations")).toBe(true);
    expect(result.warnings.join(" ")).toContain("Подтверждение №6");
    expect(result.warnings.join(" ")).toContain("сохранены исходные настройки карточки");
    expect(original).toEqual(before);
    result.values.operations.withdrawal.conditions = "Ручное редактирование результата";
    expect(original.operations.withdrawal.conditions).toBe(before.operations.withdrawal.conditions);
  });
  it.each([
    ["payment", ["interestPayment", "accrualRules"]],
    ["closure", ["earlyClosure"]],
    ["conditions", ["conditions"]]
  ] as const)(
    "restores only the unverified %s section while retaining other verified changes",
    (section, keys) => {
      const { original, doc, answer } = productDraftFixture();
      answer.values.interestPayment.frequency = "annually";
      answer.values.accrualRules = {
        ...answer.values.rates[0]!.accrualRules!,
        balance: "principal"
      };
      answer.values.earlyClosure.rate = 1;
      answer.values.conditions = {
        enabled: true,
        items: [{ id: "invented", title: "Условие", description: "Не из источника" }]
      };
      answer.values.operations.replenishment.enabled = true;
      answer.evidence.push({
        section: "operations",
        sourceId: "S1",
        quote: "Пополнение доступно."
      });
      answer.evidence.push({
        section,
        sourceId: "S1",
        quote: "Условие, которого нет в источнике банка."
      });
      const result = parseProductDraft(JSON.stringify(answer), original, doc, partialDraft);
      for (const key of keys) expect(result.values[key]).toEqual(original[key]);
      expect(result.values.operations.replenishment.enabled).toBe(true);
      expect(result.evidence.some((proof) => proof.section === "operations")).toBe(true);
      expect(result.evidence.some((proof) => proof.section === section)).toBe(false);
    }
  );
  it("restores changed sections without any evidence instead of treating absent proof as approval", () => {
    const { original, doc, answer } = productDraftFixture();
    answer.values.operations.replenishment.enabled = true;
    answer.values.interestPayment.frequency = "annually";
    answer.values.earlyClosure.rate = 1;
    answer.values.conditions = {
      enabled: true,
      items: [{ id: "new", title: "Новое", description: "Без доказательств" }]
    };
    const result = parseProductDraft(JSON.stringify(answer), original, doc, partialDraft);
    for (const key of [
      "operations",
      "interestPayment",
      "accrualRules",
      "earlyClosure",
      "conditions"
    ] as const)
      expect(result.values[key]).toEqual(original[key]);
    expect(result.values.rates.map(({ id, ratePercent }) => ({ id, ratePercent }))).toEqual(
      answer.values.rates.map(({ id, ratePercent }) => ({ id, ratePercent }))
    );
  });
  it("never substitutes another source or tolerates bad rate and identity quotes in partial drafts", () => {
    const { original, doc, answer } = productDraftFixture();
    const quote = "Дополнительное условие пополнения только из другого документа.";
    doc.documents = [
      { id: "S1", document: { ...doc } },
      { id: "S2", document: { ...doc, text: quote } }
    ];
    answer.values.operations.replenishment.enabled = true;
    answer.evidence.push({ section: "operations", sourceId: "S1", quote });
    const result = parseProductDraft(JSON.stringify(answer), original, doc, partialDraft);
    expect(result.values.operations).toEqual(original.operations);
    expect(result.evidence.some((proof) => proof.quote === quote)).toBe(false);
    answer.evidence.at(-1)!.sourceId = "S8";
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc, partialDraft)).toThrow(
      "Цитата модели не найдена"
    );
    answer.evidence.pop();
    answer.evidence.push({ section: "basics", sourceId: "S1", quote });
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc, partialDraft)).toThrow(
      "Цитата модели не найдена"
    );
    answer.evidence.pop();
    answer.evidence[0]!.quote = quote;
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc, partialDraft)).toThrow(
      "Цитата модели не найдена"
    );
  });
  it("accepts source-backed opening minima and rate ranges with kopecks", () => {
    const { original, doc, answer } = productDraftFixture();
    const quote = "Минимальная сумма вклада 0,01 рубля. Максимальная сумма вклада 50 000 рублей.";
    doc.text += `\n${quote}`;
    answer.values.minAmountOnline = 0.01;
    answer.values.minAmountBranch = null;
    answer.values.openingChannel = "online";
    answer.values.rates[0]!.amountFrom = 0.01;
    answer.values.rates[0]!.amountTo = 50000;
    answer.evidence.push({ section: "basics", sourceId: "S1", quote });
    answer.evidence.push({ section: `rates:${answer.values.rates[0]!.id}`, sourceId: "S1", quote });
    const result = parseProductDraft(JSON.stringify(answer), original, doc);
    expect(result.values.minAmountOnline).toBe(0.01);
    expect(result.values.minAmountBranch).toBeNull();
    expect(result.values.rates[0]).toMatchObject({ amountFrom: 0.01, amountTo: 50000 });
    expect(result.evidence).toContainEqual({ section: "basics", sourceId: "S1", quote });
    expect(original.minAmountOnline).toBe(10000);
  });
  it("represents a source-backed demand-deposit rate at early closure without inventing a number", () => {
    const { original, doc, answer } = productDraftFixture();
    const quote =
      "При досрочном возврате вклада проценты пересчитываются по ставке вклада «До востребования».";
    doc.text += `\n${quote}`;
    answer.values.productType = "deposit";
    answer.values.earlyClosure = {
      kind: "recalculate",
      rate: null,
      rateInput: "",
      descriptions: {}
    };
    answer.evidence.push({ section: "closure", sourceId: "S1", quote });
    expect(
      parseProductDraft(JSON.stringify(answer), original, doc, { recoverEvidence: true }).values
        .earlyClosure
    ).toEqual({ kind: "custom", rate: null, rateInput: "", descriptions: { custom: quote } });
    answer.evidence.pop();
    expect(
      parseProductDraft(JSON.stringify(answer), original, doc, { recoverEvidence: true }).values
        .earlyClosure.kind
    ).toBe("recalculate");
  });
  it("checks a shared tariff table quote for each rate row in a compact draft", () => {
    const { original, doc, answer } = productDraftFixture();
    const rowIds = answer.values.rates.map(({ id }) => id);
    const compact = {
      ...answer,
      evidence: [],
      rateEvidenceGroups: [{ rowIds, sourceId: "S1", quote: doc.text }]
    };
    const options = { compactRates: true };
    const result = parseProductDraft(JSON.stringify(compact), original, doc, options);
    expect(result.evidence.map(({ section }) => section)).toEqual(
      rowIds.map((id) => `rates:${id}`)
    );
    compact.values.rates[0]!.ratePercent = 99;
    expect(() => parseProductDraft(JSON.stringify(compact), original, doc, options)).toThrow(
      "не подтверждены"
    );
    compact.rateEvidenceGroups[0]!.rowIds = ["unknown"];
    expect(() => parseProductDraft(JSON.stringify(compact), original, doc, options)).toThrow(
      "неизвестные строки"
    );
  });
  it.each([undefined, null, "1", 2, "2026"])(
    "uses the editor schema version instead of generated technical metadata %s",
    (version) => {
      const { original, doc, answer } = productDraftFixture();
      const rates = structuredClone(answer.values.rates);
      Object.assign(answer.values, { schemaVersion: version });
      const result = parseProductDraft(JSON.stringify(answer), original, doc);
      expect(result.values.schemaVersion).toBe(1);
      expect(result.values.rates.map((row) => row.ratePercent)).toEqual(
        rates.map((row) => row.ratePercent)
      );
      expect(result.evidence).toEqual(answer.evidence);
      expect(original.schemaVersion).toBe(1);
    }
  );
  it("still rejects invalid financial values after restoring the editor schema version", () => {
    const { original, doc, answer } = productDraftFixture();
    Object.assign(answer.values, { schemaVersion: "1" });
    Object.assign(answer.values.rates[0]!, { ratePercent: "11,75" });
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "поле «Годовая ставка»"
    );
    answer.values.rates[0]!.ratePercent = 99;
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "не подтверждены"
    );
  });
  const pageQuoteFixture = () => {
    const fixture = productDraftFixture();
    const prefix =
      "При досрочном возврате вклада с указанной ставкой 11,75% годовых проценты за период ";
    const suffix =
      "со дня открытия до дня возврата рассчитываются согласно условиям договора банковского вклада.";
    const note = "2 Для старых договоров ставка могла составлять 99% годовых. ";
    const span = `${prefix}${note}-- 2 of 3 -- ${suffix}`;
    fixture.doc.format = "pdf";
    fixture.doc.text = `${span}\n${fixture.doc.text}`;
    fixture.answer.evidence[0]!.quote = prefix + suffix;
    return { ...fixture, prefix, suffix, note, span };
  };
  it("restores a verified sentence spanning a PDF footnote and page boundary without discarding the note", () => {
    const { original, doc, answer, span, note } = pageQuoteFixture();
    const result = parseProductDraft(JSON.stringify(answer), original, doc);
    expect(result.evidence[0]!.quote).toBe(span);
    expect(result.evidence[0]!.quote).toContain(note);
    expect(result.warnings.join(" ")).toContain("границу страниц PDF");
    // Numbers in restored footnotes cannot substantiate the model's rate.
    answer.values.rates[0]!.ratePercent = 99;
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "не подтверждены"
    );
    expect(
      parseProductDraft(JSON.stringify(answer), original, doc, { clearUnverifiedRates: true })
        .values.rates[0]!.ratePercent
    ).toBeNull();
  });
  it.each([
    "html",
    "last-page",
    "no-footer",
    "no-number",
    "too-long",
    "ambiguous",
    "changed-suffix"
  ])("never joins arbitrary or ambiguous fragments (%s)", (mode) => {
    const { original, doc, answer, span, suffix } = pageQuoteFixture();
    if (mode === "html") doc.format = "html";
    if (mode === "last-page") doc.text = doc.text.replace("2 of 3", "3 of 3");
    if (mode === "no-footer") doc.text = doc.text.replace("-- 2 of 3 --", "");
    if (mode === "no-number") doc.text = doc.text.replace("2 Для старых", "Для старых");
    if (mode === "too-long")
      doc.text = doc.text.replace("-- 2 of 3 --", `${"условие ".repeat(300)}-- 2 of 3 --`);
    if (mode === "ambiguous") doc.text = span + "\n" + doc.text;
    if (mode === "changed-suffix")
      answer.evidence[0]!.quote = answer.evidence[0]!.quote.replace(
        suffix,
        suffix.replace("рассчитываются", "не рассчитываются")
      );
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "Цитата модели не найдена"
    );
  });
  it("recovers only typography-equivalent quotes and displays the actual source wording", () => {
    const { original, doc, answer } = productDraftFixture();
    doc.text = "Вклад «Копить» — базовая ставка 11.75% годовых. " + doc.text;
    answer.evidence[0]!.quote = 'Вклад "Копить" - базовая ставка 11,75% годовых.';
    const result = parseProductDraft(JSON.stringify(answer), original, doc);
    expect(result.evidence[0]!.quote).toBe("Вклад «Копить» — базовая ставка 11.75% годовых.");
    expect(result.values.rates[0]!.ratePercent).toBe(11.75);
    expect(result.warnings.some((w) => w.includes("Оформление цитаты"))).toBe(true);
  });
  it.each([
    [
      "Ставка «Копить» — 11,75% годовых при сумме < 10000 ₽.",
      'Ставка "Копить" - 11,75% годовых при сумме > 10000 ₽.'
    ],
    [
      "Ставка «Копить» — 11,75% годовых при сумме 10000 ₽.",
      'Ставка "Копить" - 11,75% годовых при сумме 100000 ₽.'
    ],
    ["Ставка «Копить» — 11,75% годовых.", 'Ставка "Копить" - 11,85% годовых.'],
    ["Условие «надбавка» — -0,4% к ставке.", 'Условие "надбавка" - 0,4% к ставке.'],
    [
      "Ставка «Копить» — 11,75% годовых с условием. Далее можно снять.",
      'Ставка "Копить" - 11,75% годовых. Далее можно снять.'
    ]
  ])(
    "rejects changed facts, operators and omitted words despite typography matching",
    (source, quote) => {
      const { original, doc, answer } = productDraftFixture();
      doc.text = source + doc.text;
      answer.evidence[0]!.quote = quote;
      expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
        "Подтверждение №1: Цитата модели не найдена в указанном источнике S1"
      );
    }
  );
  it.each([
    ["variantName", "x".repeat(181), "Название варианта"],
    ["ratePercent", "14,2", "Годовая ставка"],
    ["calculationDays", -1, "Период расчёта"],
    ["capitalizationFrequency", "every_month", "Период капитализации"],
    [
      "parameters",
      [{ id: "p", name: "Лимит", value: "Лимит", affectsReturn: "yes" }],
      "Дополнительные параметры"
    ]
  ])(
    "identifies the rejected rate field %s without coercing financial values",
    (key, value, label) => {
      const { original, doc, answer } = productDraftFixture();
      Object.assign(answer.values.rates[1]!, { [key as string]: value });
      expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
        `ставка №2, поле «${label}»`
      );
      expect((answer.values.rates[1] as unknown as Record<string, unknown>)[key as string]).toEqual(
        value
      );
    }
  );
  it("distinguishes invalid card sections, duplicate IDs and overall size from a damaged PDF", () => {
    for (const [change, message] of [
      [
        (answer: ReturnType<typeof productDraftFixture>["answer"]) => {
          answer.values.operations.replenishment.text = "x".repeat(501);
        },
        "карточка, поле «Операции»"
      ],
      [
        (answer: ReturnType<typeof productDraftFixture>["answer"]) => {
          answer.values.rates[1]!.id = answer.values.rates[0]!.id;
        },
        "ставка №2, поле «Идентификатор»"
      ],
      [
        (answer: ReturnType<typeof productDraftFixture>["answer"]) => {
          answer.values.rates[0]!.variantDescription = "x".repeat(300001);
        },
        "карточка превышает 300 000 символов"
      ]
    ] as const) {
      const { original, doc, answer } = productDraftFixture();
      change(answer);
      expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(message);
    }
  });
  it("accepts only explicit field-path aliases while preserving the exact source and row", () => {
    const { original, doc, answer } = productDraftFixture();
    answer.evidence.push({ section: "interestPayment", sourceId: " s1 ", quote: doc.text });
    answer.evidence.push({ section: "earlyClosure", sourceId: "S1", quote: doc.text });
    answer.evidence[0]!.section += ".accrualRules";
    const result = parseProductDraft(JSON.stringify(answer), original, doc);
    expect(result.evidence[0]!.section).toBe(`rates:${answer.values.rates[0]!.id}`);
    expect(result.evidence.at(-2)).toMatchObject({ section: "payment", sourceId: "S1" });
    expect(result.evidence.at(-1)!.section).toBe("closure");
    answer.evidence[0]!.section = "rates:missing.conditions";
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "неизвестный раздел"
    );
  });
  it("validates an entire long source quote before splitting it without losing any text", () => {
    const { original, doc, answer } = productDraftFixture();
    const quote = `${"Подтверждённые условия банка. ".repeat(100)}${doc.text}${" Полный текст тарифа.".repeat(100)}`;
    doc.text = quote;
    answer.evidence[0]!.quote = quote;
    const result = parseProductDraft(JSON.stringify(answer), original, doc);
    const proofs = result.evidence.filter((item) => item.section === answer.evidence[0]!.section);
    expect(proofs.length).toBeGreaterThan(1);
    expect(proofs.every((proof) => proof.quote.length >= 8 && proof.quote.length <= 2000)).toBe(
      true
    );
    expect(proofs.map((proof) => proof.quote).join("")).toBe(quote);
    answer.evidence[0]!.quote += "Несуществующий хвост цитаты";
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "Цитата модели не найдена"
    );
  });
  it("reports the specific bad evidence field and never accepts an insufficient quote", () => {
    const { original, doc, answer } = productDraftFixture();
    answer.evidence[0]!.quote = " ";
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "Подтверждение №1: некорректная длина"
    );
    answer.evidence[0]!.quote = doc.text;
    answer.evidence[0]!.sourceId = "";
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "не указан источник"
    );
  });
  it("recovers VTB's six-character table quote from all exact source occurrences", () => {
    const { original, doc, answer } = productDraftFixture();
    doc.text += `\nПривилегия: базовые ставки на минимальный и ежедневный остаток: 6% 5%.\n${"Другие условия банка. ".repeat(30)}\nPrivate Banking: базовые ставки на минимальный и ежедневный остаток: 6% 5%.`;
    answer.values.rates[0]!.ratePercent = 6;
    answer.evidence[0]!.quote = "6% 5%";
    const result = parseProductDraft(JSON.stringify(answer), original, doc);
    const proofs = result.evidence.filter((item) => item.section === answer.evidence[0]!.section);
    expect(proofs).toHaveLength(2);
    expect(
      proofs.every(
        (item) => item.quote.length >= 8 && doc.text.replace(/\s+/g, " ").includes(item.quote)
      )
    ).toBe(true);
    expect(result.values.rates[0]!.ratePercent).toBe(6);
    expect(result.warnings.some((text) => text.includes("проверенным контекстом"))).toBe(true);
    // The surrounding text contains other rates, but cannot be used to substantiate one.
    answer.values.rates[0]!.ratePercent = 13;
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "не подтверждены"
    );
  });
  it("never recovers a short percentage from a larger number, a different sign or another source", () => {
    for (const text of [
      "В банке действует ставка 16% годовых.",
      "В банке действует ставка -6% годовых.",
      "В банке действует ставка 0,6% годовых."
    ]) {
      const { original, doc, answer } = productDraftFixture();
      doc.text += text;
      answer.values.rates[0]!.ratePercent = 6;
      answer.evidence[0]!.quote = "6%";
      expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
        "слишком короткая цитата"
      );
    }
    const { original, doc, answer } = productDraftFixture();
    answer.evidence[0]!.quote = "99%";
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "Цитата модели не найдена"
    );
    answer.evidence[0]!.quote = "13%";
    answer.evidence[0]!.sourceId = "S2";
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "Цитата модели не найдена"
    );
  });
  it("does not confuse a real rate ID with another rate's field-path alias", () => {
    const { original, doc, answer } = productDraftFixture();
    answer.values.rates[0]!.id = "a.conditions";
    answer.values.rates[1]!.id = "a";
    answer.evidence[0]!.section = "rates:a.conditions";
    answer.evidence[1]!.section = "rates:a";
    answer.values.rates[2]!.periods![1]!.sourceRowId = "a.conditions";
    const result = parseProductDraft(JSON.stringify(answer), original, doc);
    expect(result.evidence[0]!.section).toBe("rates:a.conditions");
  });
  it("keeps a reviewable partial draft by clearing unsupported numbers, never by accepting them", () => {
    const { original, doc, answer } = productDraftFixture();
    answer.values.rates[0]!.ratePercent = 99;
    const result = parseProductDraft(JSON.stringify(answer), original, doc, {
      clearUnverifiedRates: true
    });
    expect(result.values.rates[0]!.ratePercent).toBeNull();
    expect(result.values.rates[1]!.ratePercent).toBe(answer.values.rates[1]!.ratePercent);
    expect(result.values.rates[2]!.periods![1]!.ratePercent).toBeNull();
    expect(result.warnings.some((text) => text.includes("99% удалён"))).toBe(true);
    answer.evidence[1]!.quote = "Выдуманная цитата банка";
    expect(() =>
      parseProductDraft(JSON.stringify(answer), original, doc, { clearUnverifiedRates: true })
    ).toThrow("Цитата модели не найдена");
  });
  it("verifies a linked period against its source row instead of demanding both rates in one quote", () => {
    const { original, doc, answer } = productDraftFixture();
    answer.evidence[2]!.quote = "Новым клиентам 13% на 2 календарных месяца, затем базовая ставка.";
    const result = parseProductDraft(JSON.stringify(answer), original, doc);
    expect(result.values.rates[2]!.periods![1]!.ratePercent).toBe(
      answer.values.rates[0]!.ratePercent
    );
  });
  it("accepts a complete JSON answer wrapped in a code fence by the gateway", () => {
    const { original, doc, answer } = productDraftFixture();
    const json = JSON.stringify(answer);
    const expected = parseProductDraft(json, original, doc);
    for (const wrapper of ["```json\n", "```JSON\r\n", "```\n"]) {
      expect(parseProductDraft(`\uFEFF  ${wrapper}${json}\n\`\`\`  `, original, doc)).toEqual(
        expected
      );
    }
  });
  it("never repairs truncated JSON, changes quoted financial text or selects a fragment", () => {
    const { original, doc, answer } = productDraftFixture();
    const json = JSON.stringify(answer);
    for (const malformed of [
      `\`\`\`json\n${json.slice(0, -10)}\n\`\`\``,
      `Explanation\n\`\`\`json\n${json}\n\`\`\``,
      `${json}\n${json}`,
      json.replace('"warnings":[]', '"warnings":["Текст с "кавычками""],'),
      json.replace('"warnings":[]', '"warnings":[],')
    ]) {
      expect(() => parseProductDraft(malformed, original, doc)).toThrow("повреждённый JSON");
    }
    answer.values.rates[0]!.ratePercent = 99;
    expect(() =>
      parseProductDraft(`\`\`\`json\n${JSON.stringify(answer)}\n\`\`\``, original, doc)
    ).toThrow("не подтверждены");
    expect(() => parseProductDraft("[]", original, doc)).toThrow("некорректный черновик");
  });
  it("preserves the user's identity and URLs, rejects invented action links and never accepts manual yields", () => {
    const { original, doc, answer } = productDraftFixture();
    answer.values.bankPublicId = "invented";
    answer.values.name = "Other";
    answer.values.actionLinks = [
      { id: "evil", label: "Click", url: "https://other.example", showOnCard: true }
    ];
    answer.values.rates[0]!.manualReturn = { value: 99, input: "99" };
    answer.values.rates[0]!.conditions = [
      {
        id: "x",
        title: "Условие",
        description: "Текст",
        buttonLabel: "Click",
        buttonUrl: "https://evil.example"
      }
    ];
    const result = parseProductDraft(JSON.stringify(answer), original, doc);
    expect(result.values.bankPublicId).toBe(original.bankPublicId);
    expect(result.values.name).toBe(original.name);
    expect(result.values.actionLinks).toEqual(original.actionLinks);
    expect(result.values.rates[0]!.manualReturn).toBeNull();
    expect(result.values.rates[0]!.conditions![0]).not.toHaveProperty("buttonUrl");
    expect(result.values.rates.map((row) => row.id)).toEqual(original.rates.map((row) => row.id));
    expect(result.warnings.some((item) => item.includes("Пополнение"))).toBe(true);
  });
  it("accepts source-defined currency and product type instead of editor defaults", () => {
    const { original, doc, answer } = productDraftFixture();
    original.currencyCode = "RUB";
    original.productType = "savings_account";
    answer.values.currencyCode = "CNY";
    answer.values.productType = "deposit";
    doc.text += " Срочный вклад в китайских юанях (CNY).";
    answer.evidence.push({
      section: "productType",
      sourceId: "S1",
      quote: "Срочный вклад в китайских юанях (CNY)."
    });
    const result = parseProductDraft(JSON.stringify(answer), original, doc);
    expect(result.values.currencyCode).toBe("CNY");
    expect(result.values.productType).toBe("deposit");
    expect(result.evidence.some((item) => item.section === "basics")).toBe(true);
    expect(original.currencyCode).toBe("RUB");
    expect(original.productType).toBe("savings_account");
  });
  it("rejects missing or invented evidence and unsupported numeric rates", () => {
    const { original, doc, answer } = productDraftFixture();
    const parse = () => parseProductDraft(JSON.stringify(answer), original, doc);
    answer.values.rates[0]!.ratePercent = 99;
    expect(parse).toThrow("не подтверждены");
    answer.values.rates[0]!.ratePercent = 11.75;
    answer.evidence[0]!.quote = "Несуществующая точная цитата";
    expect(parse).toThrow("Цитата модели не найдена");
    answer.evidence[0]!.quote = doc.text;
    answer.evidence[0]!.sourceId = "S2";
    expect(parse).toThrow("Цитата модели не найдена");
    answer.evidence.shift();
    expect(parse).toThrow("нет подтверждения");
  });
  it("does not accept a quote from a different attachment", () => {
    const { original, doc, answer } = productDraftFixture();
    doc.documents = [
      { id: "S1", document: { ...doc, text: "Документ без числовых ставок." } },
      { id: "S2", document: { ...doc } }
    ];
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "Цитата модели не найдена"
    );
  });
  it("keeps unknown CBR signs empty, validates linked rows and discloses incomplete sources", () => {
    const { original, doc, answer } = productDraftFixture();
    answer.values.rates[3]!.cbrOffset = 0.4;
    doc.incomplete = true;
    const result = parseProductDraft(JSON.stringify(answer), original, doc);
    expect(result.values.rates[3]!.cbrOffset).toBeNull();
    expect(result.warnings.some((item) => item.includes("точная формула"))).toBe(true);
    expect(result.warnings.some((item) => item.includes("не все источники"))).toBe(true);
    answer.values.rates[2]!.periods![1]!.sourceRowId = "missing";
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "отсутствующий вариант"
    );
  });
  it("rejects malformed, truncated and structurally invalid responses", () => {
    const { original, doc, answer } = productDraftFixture();
    expect(() => parseProductDraft('{"values":', original, doc)).toThrow("повреждённый JSON");
    answer.values.rates = [];
    expect(() => parseProductDraft(JSON.stringify(answer), original, doc)).toThrow(
      "варианты ставок"
    );
  });
  it("uses other products only as compact style samples with financial numbers removed", () => {
    const { original } = productDraftFixture();
    original.rates[0]!.variantDescription = "При покупках от 100 000 ₽: 99,5%";
    const sample = JSON.stringify(draftStyleExample(original));
    expect(sample).not.toContain("100");
    expect(sample).not.toContain("99,5");
    expect(sample).not.toContain("ratePercent");
    expect(sample).not.toContain(original.actionLinks[0]!.url);
  });
});
