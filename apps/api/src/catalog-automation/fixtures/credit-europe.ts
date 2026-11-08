import type { ParsedDocumentResult } from "../../ai-rate-auditor/document-parser.service.js";

export const creditOrigin = "https://www.crediteurope.ru";
export const creditProduct = `${creditOrigin}/privately/deposits/vklad_optimalnyy`;
export const creditIndex = `${creditOrigin}/privately/deposits/tariffs/`;
export const creditFile = (name: string) => `${creditOrigin}/upload/fixtures/${name}.pdf`;

function document(sourceUrl: string, format: "html" | "pdf", text: string): ParsedDocumentResult {
  return {
    sourceUrl,
    format,
    text,
    rawBytesSize: text.length,
    extractedLength: text.length,
    tablesFound: 1
  };
}

export function creditDocuments(sourceText = "", usd550Minimum = 3000) {
  const rubTerms = [
    [91, 12],
    [181, 12.5],
    [368, 13],
    [550, 10.5],
    [730, 10.5],
    [1098, 10.5]
  ];
  const tab = (symbol: string, minimum: string, rates: number[][]) =>
    `Сумма Вклада, ${symbol}\n#### от ${minimum}\n` +
    rates.map(([days, rate]) => `${days} дней\n${rate}%`).join("\n");
  const primary = document(
    creditProduct,
    "html",
    `# Вклад «Оптимальный»\n${sourceText}\n` +
      tab("₽", "100 000", rubTerms) +
      "\n" +
      tab(
        "$",
        "1 000",
        rubTerms.map(([days]) => [days!, 0.01])
      )
  );
  primary.links = [{ url: creditIndex, title: "Тарифы и документы" }];
  const index = document(creditIndex, "html", "Тарифы и документы банка");
  const links: NonNullable<ParsedDocumentResult["links"]> = [];
  index.links = links;
  const documents = new Map([
    [creditProduct, primary],
    [creditIndex, index]
  ]);
  function pair(
    file: string,
    conditionsFile: string,
    suffix: string,
    currency: "RUB" | "USD",
    days: number[],
    rates: number[],
    minimum: string,
    tariffMinimum = minimum
  ) {
    const title = `Оптимальный${suffix}${currency === "USD" ? " в долларах США" : ""}`;
    const indexedTitle = file === "optimal_550_rub" ? "Оптимальный на 550 день" : title;
    const currencyName = currency === "USD" ? "Доллары США" : "Рубли";
    const tariffCurrency = currency === "USD" ? "Доллары США/USD" : "Рубли РФ/RUB";
    const percent = rates.map((rate) => `${rate}%`).join(" ");
    const tariffUrl = creditFile(file);
    documents.set(
      tariffUrl,
      document(
        tariffUrl,
        "pdf",
        `Тарифы по договору банковского вклада физических лиц, Вид Вклада «${title}»
Действительны с / Effective from 01.01.2020
1. Срок вклада / Deposit Term ${days.map((day) => `${day} дней/ days`).join(" ")}
2. Валюта вклада
${tariffCurrency} От/ From ${tariffMinimum} ${percent}
5. Длительность Процентного периода
${file === "optimal_3" ? "7. Начисление процентов при досрочном расторжении. До 368 дней 0,01%; с 369 дня по 730 дней 4%; после 730 дней 4,75%.\n8. Комиссии" : ""}`
      )
    );
    links.push({ url: tariffUrl, title: `«${indexedTitle}» — Тарифы` });
    const termsUrl = creditFile(`${conditionsFile}_usloviya`);
    documents.set(
      termsUrl,
      document(
        termsUrl,
        "pdf",
        `Название Тарифа: ${title}
Срок вклада ${days.join(", ")} дней
Валюта вклада ${currencyName}
Минимальная сумма ${minimum} ${currency === "USD" ? "долларов США" : "рублей"}
${currencyName} от ${minimum} ${percent}
Порядок выплаты вкладчику процентов ежемесячно.`
      )
    );
    links.push({ url: termsUrl, title: `«${indexedTitle}» — Условия вклада` });
    if (file === "optimal_550_usd") {
      const passportUrl = creditFile("passport");
      documents.set(
        passportUrl,
        document(
          passportUrl,
          "pdf",
          `Вклад «${title}»
Сумма: от ${tariffMinimum}
Валюта вклада: USD
Срок вклада: 550 дней`
        )
      );
      links.push({ url: passportUrl, title: `«${title}» — Паспорт продукта` });
    }
  }
  pair("optimal91", "optimal91_rub", " на 91 день", "RUB", [91], [12], "100 000");
  pair("optimal181", "optimal181_rub", " на 181 день", "RUB", [181], [12.5], "100 000");
  pair("optimal_rub", "optimal_rub", "", "RUB", [368, 730], [13, 10.5], "100 000");
  pair("optimal_550_rub", "optimal_550_rub", " на 550 дней", "RUB", [550], [10.5], "100 000");
  pair("optimal_3", "optimal_3_rub", " на 3 года", "RUB", [1098], [10.5], "100 000");
  pair("optimal91_usd", "optimal91_usd", " на 91 день", "USD", [91], [0.01], "1 000");
  pair("optimal181_usd", "optimal181_usd", " на 181 день", "USD", [181], [0.01], "1 000");
  pair("optimal_usd", "optimal_usd", "", "USD", [368, 730, 1098], [0.01, 0.01, 0.01], "1 000");
  pair(
    "optimal_550_usd",
    "optimal_550_usd",
    " на 550 дней",
    "USD",
    [550],
    [0.01],
    "1 000",
    usd550Minimum === 3000 ? "3 000" : "1 000"
  );
  return documents;
}
