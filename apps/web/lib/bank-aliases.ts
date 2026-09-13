export const BANK_SEARCH_ALIASES: Record<string, string[]> = {
  "alfa-bank": ["альфа", "альфа-банк", "альфа банк", "альфабанк", "alfa", "alfa-bank", "alfabank"],
  "dom-rf": ["дом рф", "дом.рф", "банк дом.рф", "домрф", "dom-rf", "dom.rf", "domrf"],
  gazprombank: ["гпб", "газпром", "газпромбанк", "gpb", "gazprom", "gazprombank"],
  mkb: ["мкб", "московский кредитный банк", "московский кредит", "mkb"],
  "mts-bank": ["мтс", "мтс банк", "мтсбанк", "mts", "mts-bank", "mtsbank"],
  "otp-bank": ["отп", "отп банк", "отпбанк", "otp", "otp-bank", "otpbank"],
  "ozon-bank": ["озон", "озон банк", "озонбанк", "ozon", "ozon-bank", "ozonbank"],
  "pochta-bank": ["почта", "почта банк", "почтабанк", "pochta", "pochta-bank", "pochtabank"],
  psb: ["псб", "промсвязь", "промсвязьбанк", "psb", "promsvyaz", "promsvyazbank"],
  raiffeisen: ["райф", "райффайзен", "райффайзенбанк", "raiffeisen", "raif"],
  rencredit: [
    "ренессанс",
    "ренессанс банк",
    "ренессанс кредит",
    "ренкредит",
    "rencredit",
    "renkredit"
  ],
  rshb: ["рсхб", "россельхоз", "россельхозбанк", "rshb", "rosselkhoz", "rosselkhozbank"],
  sber: ["сбер", "сбербанк", "sber", "sberbank"],
  sovcombank: ["совком", "совкомбанк", "халва", "sovcom", "sovcombank"],
  "t-bank": [
    "т-банк",
    "т банк",
    "тбанк",
    "тинькофф",
    "тиньков",
    "тинькоф",
    "t-bank",
    "tbank",
    "tinkoff"
  ],
  uralsib: ["уралсиб", "банк уралсиб", "uralsib"],
  vtb: ["втб", "банк втб", "vtb"],
  "yandex-bank": ["яндекс", "яндекс банк", "яндексбанк", "yandex", "yandex-bank", "yandexbank"]
};

export function matchesBankSearch(
  bank: {
    legalName?: string | null;
    name: string;
    shortName?: string | null;
    slug: string;
  },
  query: string
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;

  if (bank.name.toLowerCase().includes(q)) return true;
  if (bank.shortName && bank.shortName.toLowerCase().includes(q)) return true;
  if (bank.legalName && bank.legalName.toLowerCase().includes(q)) return true;
  if (bank.slug.toLowerCase().includes(q)) return true;

  const aliases = BANK_SEARCH_ALIASES[bank.slug] ?? [];
  return aliases.some((alias) => alias.includes(q) || q.includes(alias));
}
