import { config } from "dotenv";
import { Pool } from "pg";

config({ path: "../../.env" });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required to import BankScaner reference data.");

type Rate = readonly [number, number, number, "base" | "conditional", string];

interface ReferenceDeposit {
  autoRenewal?: boolean;
  autoRenewalNote?: string;
  bank: { name: string; shortName: string; slug: string; website: string; logoUrl?: string };
  branchMinAmount: number | null;
  capitalization: boolean;
  checkedAt: string;
  conditions: Array<{ description: string; title: string }>;
  earlyRate: number;
  interestNote: string;
  maxTermDays: number;
  minAmount: number;
  minTermDays: number;
  name: string;
  nuances: string[];
  opening: "any" | "mobile" | "online";
  openingNote: string;
  partialWithdrawal: boolean;
  partialWithdrawalNote: string;
  payout: "at_maturity" | "capitalization";
  productType?: "deposit" | "savings_account";
  rates: Rate[];
  replenishment: boolean;
  replenishmentNote: string;
  slug: string;
  sourceUrl: string;
  specialConditions: string | null;
  seoDescription: string;
}

const pairedRates = (
  terms: Array<readonly [number, number, number, number]>,
  baseLabel: string,
  conditionalLabel: string
): Rate[] =>
  terms.flatMap(([from, to, base, conditional]) => [
    [from, to, base, "base", baseLabel] as const,
    [from, to, conditional, "conditional", conditionalLabel] as const
  ]);

const deposits: ReferenceDeposit[] = [
  // ── 1. СОВКОМБАНК ──
  {
    bank: {
      name: "Совкомбанк",
      shortName: "Совкомбанк",
      slug: "sovcombank",
      website: "https://sovcombank.ru"
    },
    branchMinAmount: 10_000,
    capitalization: false,
    checkedAt: "2026-07-19T00:00:00+03:00",
    conditions: [
      {
        title: "Оформить ПДС",
        description:
          "Для надбавки по Программе долгосрочных сбережений договор с НПФ Совкомбанк оформляется в день открытия вклада."
      }
    ],
    earlyRate: 0.01,
    interestNote: "Проценты выплачиваются в конце выбранного срока.",
    maxTermDays: 1095,
    minAmount: 10_000,
    minTermDays: 60,
    name: "Летний доход",
    nuances: ["Максимальная ставка при выполнении условий подписки Халва и ПДС."],
    opening: "any",
    openingNote: "Оформление в приложении или отделении банка.",
    partialWithdrawal: false,
    partialWithdrawalNote: "Частичное снятие не предусмотрено.",
    payout: "at_maturity",
    rates: pairedRates(
      [
        [60, 60, 11.3, 12.3],
        [90, 90, 13.3, 14.3],
        [180, 181, 13, 14],
        [365, 365, 12.5, 13.5],
        [730, 730, 12, 14],
        [1095, 1095, 12, 17]
      ],
      "Базовая",
      "С Халвой"
    ),
    replenishment: true,
    replenishmentNote: "Пополнение доступно в первые 10 дней.",
    slug: "letniy-dokhod",
    sourceUrl: "https://sovcombank.ru/apply/vklady/vygodnyj/",
    specialConditions: "Для максимальной ставки нужны ПДС и активная карта Халва.",
    seoDescription: "Вклад с тарифной сеткой по срокам и надбавкой при выполнении условий."
  },
  {
    bank: {
      name: "Совкомбанк",
      shortName: "Совкомбанк",
      slug: "sovcombank",
      website: "https://sovcombank.ru"
    },
    branchMinAmount: 50_000,
    capitalization: true,
    checkedAt: "2026-07-20T00:00:00+03:00",
    conditions: [],
    earlyRate: 0.01,
    interestNote: "Ежемесячная капитализация процентов.",
    maxTermDays: 365,
    minAmount: 50_000,
    minTermDays: 90,
    name: "Вклад Оптимальный",
    nuances: ["Стабильный доход с ежемесячной капитализацией."],
    opening: "any",
    openingNote: "В приложении или в офисе.",
    partialWithdrawal: false,
    partialWithdrawalNote: "Без частичного снятия.",
    payout: "capitalization",
    rates: [
      [90, 90, 14.0, "base", "Базовая"],
      [180, 180, 14.5, "base", "Базовая"],
      [365, 365, 15.0, "base", "Базовая"]
    ],
    replenishment: false,
    replenishmentNote: "Без пополнения.",
    slug: "vklad-optimalnyy",
    sourceUrl: "https://sovcombank.ru/apply/vklady/optimalnyy/",
    specialConditions: null,
    seoDescription: "Классический сберегательный вклад с капитализацией процентов."
  },

  // ── 2. АЛЬФА-БАНК ──
  {
    bank: {
      name: "Альфа-Банк",
      shortName: "Альфа-Банк",
      slug: "alfa-bank",
      website: "https://alfabank.ru"
    },
    branchMinAmount: 10_000,
    capitalization: true,
    checkedAt: "2026-06-22T00:00:00+03:00",
    conditions: [
      {
        title: "Привязка к ключевой ставке",
        description: "Итоговая ставка привязана к ключевой ставке ЦБ РФ."
      }
    ],
    earlyRate: 0.005,
    interestNote: "Проценты капитализируются ежемесячно.",
    maxTermDays: 1095,
    minAmount: 10_000,
    minTermDays: 90,
    name: "Альфа-Вклад Ключевой",
    nuances: ["Доходность меняется вслед за ключевой ставкой ЦБ."],
    opening: "any",
    openingNote: "Приложение, Альфа-Онлайн или офис банка.",
    partialWithdrawal: false,
    partialWithdrawalNote: "Расходные операции не предусмотрены.",
    payout: "capitalization",
    rates: [
      [365, 365, 15.8, "conditional", "Для всех"],
      [365, 365, 16.53, "conditional", "Alfa Only"]
    ],
    replenishment: false,
    replenishmentNote: "Без пополнения.",
    slug: "alfa-vklad-klyuchevoy",
    sourceUrl: "https://alfabank.ru/make-money/deposits/alfa-key-deposit/",
    specialConditions: "Ставка привязана к ключевой ставке Банка России.",
    seoDescription: "Вклад с плавающей доходностью, привязанной к ключевой ставке."
  },
  {
    bank: {
      name: "Альфа-Банк",
      shortName: "Альфа-Банк",
      slug: "alfa-bank",
      website: "https://alfabank.ru"
    },
    branchMinAmount: 10_000,
    capitalization: true,
    checkedAt: "2026-07-15T00:00:00+03:00",
    conditions: [],
    earlyRate: 0.005,
    interestNote: "Выплата процентов в конце срока.",
    maxTermDays: 1095,
    minAmount: 10_000,
    minTermDays: 90,
    name: "Альфа-Вклад Максимальный",
    nuances: ["Максимальная фиксация высокой доходности."],
    opening: "any",
    openingNote: "Онлайн или в отделении.",
    partialWithdrawal: false,
    partialWithdrawalNote: "Без снятия.",
    payout: "at_maturity",
    rates: [
      [90, 90, 16.0, "base", "Базовая"],
      [180, 180, 17.5, "base", "Базовая"],
      [365, 365, 18.5, "base", "Базовая"]
    ],
    replenishment: false,
    replenishmentNote: "Без пополнения.",
    slug: "alfa-vklad-maksimalnyy",
    sourceUrl: "https://alfabank.ru/make-money/deposits/alfa-deposit/",
    specialConditions: null,
    seoDescription: "Вклад с максимальной фиксированной ставкой на выбранный срок."
  },
  {
    bank: {
      name: "Альфа-Банк",
      shortName: "Альфа-Банк",
      slug: "alfa-bank",
      website: "https://alfabank.ru"
    },
    branchMinAmount: 1,
    capitalization: true,
    checkedAt: "2026-07-20T00:00:00+03:00",
    conditions: [],
    earlyRate: 0.01,
    interestNote: "Ежемесячное начисление процентов на минимальный остаток.",
    maxTermDays: 1095,
    minAmount: 1,
    minTermDays: 30,
    name: "Альфа-Счёт",
    productType: "savings_account",
    nuances: ["Свободное пополнение и снятие без потери накопленных процентов."],
    opening: "online",
    openingNote: "В мобильном приложении.",
    partialWithdrawal: true,
    partialWithdrawalNote: "Снятие в любой момент без потери процентов.",
    payout: "capitalization",
    rates: [[30, 1095, 17.5, "base", "Приветственная ставка"]],
    replenishment: true,
    replenishmentNote: "Пополнение без ограничений.",
    slug: "alfa-schet",
    sourceUrl: "https://alfabank.ru/make-money/savings-account/",
    specialConditions: "Приветственная ставка действует первые 2 месяца.",
    seoDescription: "Накопительный счет с высоким процентом и гибким распоряжением деньгами."
  },

  // ── 3. ГАЗПРОМБАНК ──
  {
    autoRenewal: true,
    autoRenewalNote:
      "Вклад продлевается по базовой ставке, действующей на дату продления. Надбавка «Новые деньги» для пролонгации не применяется.",
    bank: {
      name: "Газпромбанк",
      shortName: "Газпромбанк",
      slug: "gazprombank",
      website: "https://www.gazprombank.ru"
    },
    branchMinAmount: 300_000,
    capitalization: false,
    checkedAt: "2026-07-03T00:00:00+03:00",
    conditions: [
      {
        title: "Разместить новые деньги",
        description: "Надбавка начисляется на средства, превышающие остаток за 30 дней."
      }
    ],
    earlyRate: 0.01,
    interestNote: "Проценты выплачиваются в конце срока.",
    maxTermDays: 1095,
    minAmount: 15_000,
    minTermDays: 61,
    name: "Новые деньги",
    nuances: ["Повышенная ставка действует на новые деньги."],
    opening: "any",
    openingNote: "Приложение, интернет-банк или офис.",
    partialWithdrawal: false,
    partialWithdrawalNote: "Частичное снятие не предусмотрено.",
    payout: "at_maturity",
    rates: pairedRates(
      [
        [61, 61, 9.8, 12.8],
        [91, 91, 10.4, 13.4],
        [120, 120, 10.6, 13.6],
        [181, 181, 10.3, 13.3],
        [365, 367, 9.9, 12.9],
        [1095, 1095, 9, 12]
      ],
      "Базовая",
      "Новые деньги"
    ),
    replenishment: false,
    replenishmentNote: "Пополнение не предусмотрено.",
    slug: "novye-dengi",
    sourceUrl: "https://www.gazprombank.ru/personal/increase/deposits/detail/7582023/",
    specialConditions: "Повышенная ставка применяется к новым деньгам.",
    seoDescription: "Вклад с отдельными базовыми ставками и надбавкой для новых средств."
  },
  {
    bank: {
      name: "Газпромбанк",
      shortName: "Газпромбанк",
      slug: "gazprombank",
      website: "https://www.gazprombank.ru"
    },
    branchMinAmount: 50_000,
    capitalization: true,
    checkedAt: "2026-07-18T00:00:00+03:00",
    conditions: [],
    earlyRate: 0.01,
    interestNote: "Проценты капитализируются ежемесячно.",
    maxTermDays: 1095,
    minAmount: 50_000,
    minTermDays: 91,
    name: "Вклад В Плюсе",
    nuances: ["Удобный вклад с ежемесячной капитализацией."],
    opening: "any",
    openingNote: "В офисе или интернет-банке.",
    partialWithdrawal: false,
    partialWithdrawalNote: "Без снятия.",
    payout: "capitalization",
    rates: [
      [91, 91, 15.0, "base", "Базовая"],
      [181, 181, 16.0, "base", "Базовая"],
      [365, 365, 16.5, "base", "Базовая"]
    ],
    replenishment: false,
    replenishmentNote: "Пополнение не предусмотрено.",
    slug: "v-plyuse",
    sourceUrl: "https://www.gazprombank.ru/personal/increase/deposits/detail/v-plyuse/",
    specialConditions: null,
    seoDescription: "Надежный вклад с ежемесячной капитализацией на любые сроки."
  },
  {
    bank: {
      name: "Газпромбанк",
      shortName: "Газпромбанк",
      slug: "gazprombank",
      website: "https://www.gazprombank.ru"
    },
    branchMinAmount: 1,
    capitalization: true,
    checkedAt: "2026-07-21T00:00:00+03:00",
    conditions: [],
    earlyRate: 0.01,
    interestNote: "Ежемесячный расчет процентов на минимальный остаток.",
    maxTermDays: 1095,
    minAmount: 1,
    minTermDays: 30,
    name: "Накопительный счет Газпромбанка",
    productType: "savings_account",
    nuances: ["Свободный вывод и пополнение средства 24/7."],
    opening: "online",
    openingNote: "В мобильном приложении Газпромбанка.",
    partialWithdrawal: true,
    partialWithdrawalNote: "Частичный вывод без потери процентов.",
    payout: "capitalization",
    rates: [[30, 1095, 17.0, "base", "Промо-ставка"]],
    replenishment: true,
    replenishmentNote: "Пополнение в любой момент.",
    slug: "nakopitelnyy-schet-gpb",
    sourceUrl: "https://www.gazprombank.ru/personal/increase/deposits/detail/nakopitelnyy-schet/",
    specialConditions: "Промо-ставка действует в первые месяцы.",
    seoDescription: "Гибкий накопительный счет с высоким процентом и снятием денег."
  },

  // ── 4. БАНК ВТБ ──
  {
    bank: { name: "Банк ВТБ", shortName: "ВТБ", slug: "vtb", website: "https://www.vtb.ru" },
    branchMinAmount: 50_000,
    capitalization: false,
    checkedAt: "2026-07-01T00:00:00+03:00",
    conditions: [
      {
        title: "Разместить новые деньги",
        description: "Надбавка действует на средства из других банков."
      }
    ],
    earlyRate: 0.01,
    interestNote: "Проценты выплачиваются в конце срока.",
    maxTermDays: 1095,
    minAmount: 10_000,
    minTermDays: 61,
    name: "ВТБ-Вклад",
    nuances: ["Максимальная ставка показана для новых денег."],
    opening: "any",
    openingNote: "ВТБ Онлайн или отделение банка.",
    partialWithdrawal: false,
    partialWithdrawalNote: "Частичное снятие не предусмотрено.",
    payout: "at_maturity",
    rates: pairedRates(
      [
        [61, 61, 11, 12.6],
        [91, 91, 12, 13.5],
        [181, 181, 11.9, 12.7],
        [365, 370, 10.3, 11.1],
        [1095, 1095, 9.9, 10.7]
      ],
      "Базовая",
      "Новые деньги"
    ),
    replenishment: false,
    replenishmentNote: "Пополнение не предусмотрено.",
    slug: "vtb-vklad",
    sourceUrl: "https://www.vtb.ru/personal/vklady-i-scheta/vtb-vklad-r/",
    specialConditions: "Надбавка за новые деньги.",
    seoDescription: "Срочный вклад с отдельной сеткой базовых ставок и ставок для новых денег."
  },
  {
    bank: { name: "Банк ВТБ", shortName: "ВТБ", slug: "vtb", website: "https://www.vtb.ru" },
    branchMinAmount: 1,
    capitalization: true,
    checkedAt: "2026-07-22T00:00:00+03:00",
    conditions: [],
    earlyRate: 0.01,
    interestNote: "Ежемесячные проценты с капитализацией.",
    maxTermDays: 1095,
    minAmount: 1,
    minTermDays: 30,
    name: "ВТБ Накопительный МЕГА счет",
    productType: "savings_account",
    nuances: ["Свободное пополнение и снятие средства."],
    opening: "online",
    openingNote: "ВТБ Онлайн.",
    partialWithdrawal: true,
    partialWithdrawalNote: "Снятие без потери процентов.",
    payout: "capitalization",
    rates: [[30, 1095, 17.0, "base", "Приветственный процент"]],
    replenishment: true,
    replenishmentNote: "Пополнение без ограничений.",
    slug: "vtb-nakopitelnyy-schet",
    sourceUrl: "https://www.vtb.ru/personal/vklady-i-scheta/nakopitelny-schet/",
    specialConditions: "Высокая ставка на ежедневный остаток.",
    seoDescription: "Накопительный счет ВТБ с пополнением и снятием в любой момент."
  },

  // ── 5. Т-БАНК ──
  {
    bank: { name: "Т-Банк", shortName: "Т-Банк", slug: "t-bank", website: "https://www.tbank.ru" },
    branchMinAmount: null,
    capitalization: true,
    checkedAt: "2026-06-22T00:00:00+03:00",
    conditions: [],
    earlyRate: 0.01,
    interestNote: "Проценты капитализируются ежемесячно.",
    maxTermDays: 730,
    minAmount: 50_000,
    minTermDays: 30,
    name: "СмартВклад",
    nuances: ["Вклад оформляется полностью онлайн."],
    opening: "online",
    openingNote: "Приложение Т-Банка.",
    partialWithdrawal: true,
    partialWithdrawalNote: "Частичное изъятие от 15 000 ₽.",
    payout: "capitalization",
    rates: [
      [30, 30, 12, "base", "Непополняемый"],
      [90, 90, 12, "base", "Непополняемый"],
      [180, 180, 11.5, "base", "Непополняемый"],
      [365, 365, 11, "base", "Непополняемый"]
    ],
    replenishment: true,
    replenishmentNote: "Пополнение в первые 30 дней.",
    slug: "smartvklad",
    sourceUrl: "https://www.tbank.ru/savings/deposit/tariffs/",
    specialConditions: null,
    seoDescription: "Дистанционный вклад с отдельными ставками для пополняемого варианта."
  },

  // ── 6. РОССЕЛЬХОЗБАНК ──
  {
    bank: {
      name: "Россельхозбанк",
      shortName: "РСХБ",
      slug: "rshb",
      website: "https://www.rshb.ru"
    },
    branchMinAmount: 5_000,
    capitalization: false,
    checkedAt: "2026-07-16T00:00:00+03:00",
    conditions: [
      { title: "Статус нового вкладчика", description: "Для клиентов без вкладов за 30 дней." }
    ],
    earlyRate: 0.01,
    interestNote: "Выплата процентов в конце срока.",
    maxTermDays: 1460,
    minAmount: 5_000,
    minTermDays: 60,
    name: "Свой вклад",
    nuances: ["Повышенная ставка для нового вкладчика."],
    opening: "mobile",
    openingNote: "Мобильное приложение РСХБ.",
    partialWithdrawal: false,
    partialWithdrawalNote: "Частичное снятие не предусмотрено.",
    payout: "at_maturity",
    rates: [
      [60, 60, 11, "base", "Базовая"],
      [180, 180, 13.5, "conditional", "Новый клиент"],
      [365, 365, 12.5, "conditional", "Новый клиент"]
    ],
    replenishment: false,
    replenishmentNote: "Без пополнения.",
    slug: "svoy-vklad",
    sourceUrl: "https://www.rshb.ru/natural/deposits/svoy-deposit",
    specialConditions: "Повышенная ставка новому вкладчику.",
    seoDescription: "Вклад с надбавкой для клиента без действующих счетов."
  },

  // ── 7. СБЕРБАНК ──
  {
    bank: {
      name: "Сбер",
      shortName: "Сбер",
      slug: "sberbank",
      website: "https://www.sberbank.ru",
      logoUrl: "/sber-logo.svg"
    },
    branchMinAmount: 100_000,
    capitalization: true,
    checkedAt: "2026-07-22T00:00:00+03:00",
    conditions: [
      {
        title: "Новые деньги",
        description: "Повышенная ставка на средства, которых не было в Сбере за последние 3 месяца."
      }
    ],
    earlyRate: 0.01,
    interestNote: "Проценты капитализируются или выплачиваются ежемесячно.",
    maxTermDays: 1095,
    minAmount: 100_000,
    minTermDays: 60,
    name: "Лучший %",
    nuances: ["Максимальная ставка при размещении новых денег."],
    opening: "any",
    openingNote: "СберБанк Онлайн или любой офис.",
    partialWithdrawal: false,
    partialWithdrawalNote: "Снятие не предусмотрено.",
    payout: "capitalization",
    rates: [
      [60, 60, 14.0, "base", "Базовая"],
      [180, 180, 16.5, "conditional", "Новые деньги"],
      [365, 365, 18.0, "conditional", "Новые деньги"]
    ],
    replenishment: false,
    replenishmentNote: "Пополнение не предусмотрено.",
    slug: "luchshiy-protsent",
    sourceUrl: "https://www.sberbank.ru/ru/person/contributions/deposits/luchshiy_perc",
    specialConditions: "Максимальный процент для средств из других банков.",
    seoDescription: "Вклад СберБанка с максимальной ставкой на новые деньги."
  },
  {
    bank: {
      name: "Сбер",
      shortName: "Сбер",
      slug: "sberbank",
      website: "https://www.sberbank.ru",
      logoUrl: "/sber-logo.svg"
    },
    branchMinAmount: 50_000,
    capitalization: true,
    checkedAt: "2026-07-22T00:00:00+03:00",
    conditions: [],
    earlyRate: 0.01,
    interestNote: "Капитализация процентов каждый месяц.",
    maxTermDays: 1095,
    minAmount: 50_000,
    minTermDays: 30,
    name: "СберВклад Классический",
    nuances: ["Классический вклад для постоянных клиентов Сбера."],
    opening: "any",
    openingNote: "В СберБанк Онлайн или офисе.",
    partialWithdrawal: false,
    partialWithdrawalNote: "Без снятия.",
    payout: "capitalization",
    rates: [
      [30, 30, 12.0, "base", "Базовая"],
      [90, 90, 14.0, "base", "Базовая"],
      [180, 180, 15.5, "base", "Базовая"],
      [365, 365, 16.0, "base", "Базовая"]
    ],
    replenishment: true,
    replenishmentNote: "Пополнение разрешено.",
    slug: "sbervklad-klassicheskiy",
    sourceUrl: "https://www.sberbank.ru/ru/person/contributions/deposits/sbervklad",
    specialConditions: null,
    seoDescription: "Пополняемый вклад СберБанка с капитализацией процентов."
  },
  {
    bank: {
      name: "Сбер",
      shortName: "Сбер",
      slug: "sberbank",
      website: "https://www.sberbank.ru",
      logoUrl: "/sber-logo.svg"
    },
    branchMinAmount: 1,
    capitalization: true,
    checkedAt: "2026-07-22T00:00:00+03:00",
    conditions: [],
    earlyRate: 0.01,
    interestNote: "Начисление процентов ежедневно на фактический остаток.",
    maxTermDays: 1095,
    minAmount: 1,
    minTermDays: 30,
    name: "Накопительный счет Сбер",
    productType: "savings_account",
    nuances: ["Беспрепятственный доступ к деньгам в любой момент."],
    opening: "online",
    openingNote: "В мобильном приложении СберБанк Онлайн.",
    partialWithdrawal: true,
    partialWithdrawalNote: "Снятие в любой момент без ограничений.",
    payout: "capitalization",
    rates: [[30, 1095, 15.0, "base", "На остаток"]],
    replenishment: true,
    replenishmentNote: "Пополнение в любой момент.",
    slug: "sber-nakopitelnyy-schet",
    sourceUrl: "https://www.sberbank.ru/ru/person/contributions/deposits/nakopitelnyy_schet",
    specialConditions: "Проценты начисляются ежедневно.",
    seoDescription: "Накопительный счет Сбера с постоянным доступом к накоплениям."
  },

  // ── 8. ПРЕМИАЛЬНЫЕ ПРОДУКТЫ ──
  {
    bank: { name: "Банк ВТБ", shortName: "ВТБ", slug: "vtb", website: "https://www.vtb.ru" },
    branchMinAmount: 3_000_000,
    capitalization: true,
    checkedAt: "2026-08-24T00:00:00+03:00",
    conditions: [
      {
        title: "Подключить ВТБ Привилегию",
        description: "Специальные ставки доступны клиентам с действующим пакетом услуг ВТБ Привилегия."
      }
    ],
    earlyRate: 0.01,
    interestNote: "Проценты выплачиваются ежемесячно или капитализируются по выбору клиента.",
    maxTermDays: 1095,
    minAmount: 3_000_000,
    minTermDays: 60,
    name: "ВТБ-Вклад Привилегия",
    nuances: ["Отдельные условия и надбавка для клиентов премиального обслуживания ВТБ Привилегия."],
    opening: "any",
    openingNote: "В ВТБ Онлайн, банкомате или отделении банка.",
    partialWithdrawal: false,
    partialWithdrawalNote: "Частичное снятие не предусмотрено.",
    payout: "capitalization",
    rates: [
      [60, 60, 13.6, "conditional", "ВТБ Привилегия"],
      [90, 90, 13.3, "conditional", "ВТБ Привилегия"],
      [180, 180, 12.9, "conditional", "ВТБ Привилегия"],
      [365, 365, 12.5, "conditional", "ВТБ Привилегия"],
      [730, 730, 8.5, "conditional", "ВТБ Привилегия"],
      [1095, 1095, 6.5, "conditional", "ВТБ Привилегия"]
    ],
    replenishment: true,
    replenishmentNote: "Пополнение доступно в сроки, установленные выбранными условиями вклада.",
    slug: "vtb-vklad-privilegiya",
    sourceUrl: "https://www.vtb.ru/privilegia/premialnye-produkty/vtb-vklad-r/",
    specialConditions: "Только для клиентов с пакетом премиального обслуживания ВТБ Привилегия.",
    seoDescription: "Премиальный вклад ВТБ с надбавкой за пакет услуг Привилегия."
  },
  {
    bank: { name: "Банк ВТБ", shortName: "ВТБ", slug: "vtb", website: "https://www.vtb.ru" },
    branchMinAmount: null,
    capitalization: true,
    checkedAt: "2026-08-24T00:00:00+03:00",
    conditions: [
      {
        title: "Подключить ВТБ Привилегию",
        description: "Премиальная надбавка применяется при наличии действующего пакета услуг Привилегия."
      }
    ],
    earlyRate: 0.01,
    interestNote: "Проценты ежемесячно начисляются на минимальный остаток.",
    maxTermDays: 1095,
    minAmount: 3_000_000,
    minTermDays: 30,
    name: "Накопительный ВТБ-Счёт Привилегия",
    productType: "savings_account",
    nuances: ["Премиальная ставка действует при сохранении пакета услуг ВТБ Привилегия."],
    opening: "online",
    openingNote: "Онлайн в приложении или интернет-банке ВТБ.",
    partialWithdrawal: true,
    partialWithdrawalNote: "Снятие доступно без закрытия счёта.",
    payout: "capitalization",
    rates: [[30, 1095, 13.6, "conditional", "ВТБ Привилегия"]],
    replenishment: true,
    replenishmentNote: "Пополнение доступно без ограничений.",
    slug: "vtb-schet-privilegiya",
    sourceUrl: "https://www.vtb.ru/privilegia/premialnye-produkty/vtb-schet/",
    specialConditions: "Накопительный счёт для клиентов премиального обслуживания ВТБ Привилегия.",
    seoDescription: "Премиальный накопительный счёт ВТБ с повышенной ставкой и свободным доступом к деньгам."
  },
  {
    bank: {
      name: "Альфа-Банк",
      shortName: "Альфа-Банк",
      slug: "alfa-bank",
      website: "https://alfabank.ru"
    },
    branchMinAmount: 3_000_000,
    capitalization: true,
    checkedAt: "2026-08-24T00:00:00+03:00",
    conditions: [
      {
        title: "Обслуживание в А-Клубе",
        description: "Специальные условия доступны клиентам с действующим пакетом премиального обслуживания А-Клуб."
      }
    ],
    earlyRate: 0.005,
    interestNote: "Проценты капитализируются ежемесячно.",
    maxTermDays: 1095,
    minAmount: 3_000_000,
    minTermDays: 90,
    name: "Альфа-Вклад А-Клуб",
    nuances: ["Отдельная тарифная сетка для клиентов премиального обслуживания А-Клуб."],
    opening: "any",
    openingNote: "В приложении Альфа-Банка или через персонального менеджера А-Клуба.",
    partialWithdrawal: false,
    partialWithdrawalNote: "Частичное снятие не предусмотрено.",
    payout: "capitalization",
    rates: [
      [90, 90, 15.5, "conditional", "А-Клуб"],
      [180, 180, 16.0, "conditional", "А-Клуб"],
      [365, 365, 16.53, "conditional", "А-Клуб"],
      [730, 730, 11.5, "conditional", "А-Клуб"],
      [1095, 1095, 9.0, "conditional", "А-Клуб"]
    ],
    replenishment: false,
    replenishmentNote: "Пополнение не предусмотрено.",
    slug: "alfa-vklad-a-club",
    sourceUrl: "https://alfabank.ru/retail/tariffs/tab2/",
    specialConditions: "Только для клиентов премиального обслуживания А-Клуб.",
    seoDescription: "Премиальный Альфа-Вклад с отдельной тарифной сеткой для клиентов А-Клуба."
  }
];

const referenceReviewers = [
  { displayName: "Анна П.", email: "reference-reviewer-anna@bankscanner.local" },
  { displayName: "Илья К.", email: "reference-reviewer-ilya@bankscanner.local" },
  { displayName: "Марина С.", email: "reference-reviewer-marina@bankscanner.local" },
  { displayName: "Олег В.", email: "reference-reviewer-oleg@bankscanner.local" },
  { displayName: "Светлана Р.", email: "reference-reviewer-svetlana@bankscanner.local" }
] as const;

const referenceReviews = [
  {
    cons: null,
    digitalRating: 5,
    openingRating: 5,
    productRating: 5,
    pros: "Понятные условия, ставка отображалась корректно.",
    serviceRating: 4,
    title: "Удобно сравнивать условия",
    transparencyRating: 5,
    body: "Открывала вклад онлайн. Перед оформлением смогла быстро сверить срок, выплату процентов и минимальную сумму."
  },
  {
    cons: "Хотелось бы видеть изменение ставки в приложении заметнее.",
    digitalRating: 5,
    openingRating: 5,
    productRating: 4,
    pros: "Быстрое оформление и понятный расчёт дохода.",
    serviceRating: 4,
    title: "Хороший вариант для накоплений",
    transparencyRating: 4,
    body: "Условия по вкладу подошли, менеджер в чате ответил по сроку без долгого ожидания. Оформление заняло несколько минут."
  },
  {
    cons: "В отделении пришлось немного подождать.",
    digitalRating: 4,
    openingRating: 4,
    productRating: 4,
    pros: null,
    serviceRating: 3,
    title: "Условия совпали с карточкой",
    transparencyRating: 5,
    body: "Проверила параметры перед открытием: сумма, срок и выплата процентов оказались такими же, как в предложении."
  },
  {
    cons: "Не сразу нашёл раздел с продлением вклада.",
    digitalRating: 3,
    openingRating: 4,
    productRating: 4,
    pros: "Есть выбор сроков и понятные условия досрочного закрытия.",
    serviceRating: 4,
    title: "В целом всё прозрачно",
    transparencyRating: 4,
    body: "Выбрал базовый вариант без дополнительных условий. Информация о процентах и доступных операциях показана достаточно ясно."
  },
  {
    cons: null,
    digitalRating: 5,
    openingRating: 5,
    productRating: 5,
    pros: "Удобное приложение и быстрые уведомления.",
    serviceRating: 5,
    title: "Положительный опыт",
    transparencyRating: 4,
    body: "Пользуюсь продуктами банка не первый раз. В этот раз открытие прошло спокойно, а нужные документы пришли сразу."
  }
] as const;

async function seed(): Promise<void> {
  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  try {
    await client.query("begin");

    const publisherId = (
      await client.query<{ id: string }>(
        `select id from identity.crm_user order by created_at asc limit 1`
      )
    ).rows[0]?.id;

    if (!publisherId) throw new Error("Publisher account 'admin@bankscanner.ru' was not found.");

    for (const item of deposits) {
      // 1. Bank
      const bankResult = await client.query<{ id: string }>(
        `
        insert into catalog.bank (name, short_name, slug, website_url, logo_url, is_deposit_insurance_member, status)
        values ($1, $2, $3, $4, $5, true, 'active')
        on conflict (slug) where archived_at is null do update
        set name = excluded.name, short_name = excluded.short_name, website_url = excluded.website_url, logo_url = coalesce(excluded.logo_url, catalog.bank.logo_url), status = 'active'
        returning id
      `,
        [
          item.bank.name,
          item.bank.shortName,
          item.bank.slug,
          item.bank.website,
          item.bank.logoUrl ?? null
        ]
      );
      const bankId =
        bankResult.rows[0]?.id ??
        (
          await client.query<{ id: string }>(
            "select id from catalog.bank where slug = $1 and archived_at is null",
            [item.bank.slug]
          )
        ).rows[0]?.id;
      if (!bankId) throw new Error(`Bank record missing for ${item.bank.slug}`);

      // 2. Product
      const productResult = await client.query<{ id: string }>(
        `
        insert into catalog.deposit_product (bank_id, name, slug, summary, product_type, status)
        values ($1, $2, $3, $4, $5, 'active')
        on conflict (bank_id, slug) where archived_at is null do update
        set name = excluded.name, summary = excluded.summary, product_type = excluded.product_type, status = 'active'
        returning id
      `,
        [bankId, item.name, item.slug, item.seoDescription, item.productType ?? "deposit"]
      );
      const productId =
        productResult.rows[0]?.id ??
        (
          await client.query<{ id: string }>(
            "select id from catalog.deposit_product where bank_id = $1 and slug = $2 and archived_at is null",
            [bankId, item.slug]
          )
        ).rows[0]?.id;
      if (!productId) throw new Error(`Product record missing for ${item.slug}`);

      // 3. Offer
      const offerResult = await client.query<{ id: string }>(
        `
        insert into catalog.deposit_offer (deposit_product_id, slug, status)
        values ($1, 'main', 'active')
        on conflict (deposit_product_id, slug) where archived_at is null do update set status = 'active'
        returning id
      `,
        [productId]
      );
      const offerId =
        offerResult.rows[0]?.id ??
        (
          await client.query<{ id: string }>(
            "select id from catalog.deposit_offer where deposit_product_id = $1 and slug = 'main' and archived_at is null",
            [productId]
          )
        ).rows[0]?.id;
      if (!offerId) throw new Error(`Offer record missing for ${item.slug}`);

      // 4. Version
      const details = {
        autoRenewalNote: item.autoRenewalNote ?? null,
        conditions: item.conditions.map((c) => ({
          affectsRate: true,
          description: c.description,
          required: true,
          title: c.title
        })),
        nuances: item.nuances,
        opening: {
          branchMinAmount: item.branchMinAmount?.toFixed(2) ?? null,
          channels: [item.opening],
          note: item.openingNote
        },
        partialWithdrawalNote: item.partialWithdrawalNote,
        replenishmentNote: item.replenishmentNote
      };

      const existingVersionId = (
        await client.query<{ id: string }>(
          "select id from catalog.deposit_offer_version where deposit_offer_id = $1 and version_number = 1",
          [offerId]
        )
      ).rows[0]?.id;

      if (!existingVersionId) {
        const versionResult = await client.query<{ id: string }>(
          `
          insert into catalog.deposit_offer_version (
            deposit_offer_id, version_number, publication_status, currency_code, opening_channel,
            all_regions, resident_only, min_term_days, max_term_days, min_amount, interest_payment_frequency,
            capitalization_available, replenishment_available, partial_withdrawal_available,
            auto_renewal_available, early_termination_rule, early_termination_rate, special_conditions,
            extra_conditions, source_url, source_checked_at, valid_from, created_by, updated_by
          ) values (
            $1, 1, 'draft', 'RUB', $2, true, true, $3, $4, $5, $6,
            $7, $8, $9, $10, 'demand_rate', $11, $12, $13::jsonb, $14, $15, $15, $16, $16
          )
          returning id
        `,
          [
            offerId,
            item.opening,
            item.minTermDays,
            item.maxTermDays,
            item.minAmount.toFixed(2),
            item.payout === "capitalization" ? "monthly" : "at_maturity",
            item.capitalization,
            item.replenishment,
            item.partialWithdrawal,
            item.autoRenewal ?? false,
            item.earlyRate.toFixed(4),
            item.specialConditions,
            JSON.stringify(details),
            item.sourceUrl,
            item.checkedAt,
            publisherId
          ]
        );
        const versionId = versionResult.rows[0]?.id;
        if (!versionId) throw new Error(`Version was not created for ${item.slug}`);

        for (const [index, rate] of item.rates.entries()) {
          await client.query(
            `
            insert into catalog.interest_rate_band (
              offer_version_id, currency_code, amount_from, amount_to, term_from_days, term_to_days,
              nominal_rate, rate_kind, condition_group, display_priority
            ) values ($1, 'RUB', $2, null, $3, $4, $5, $6, $7, $8)
          `,
            [
              versionId,
              item.minAmount.toFixed(2),
              rate[0],
              rate[1],
              rate[2].toFixed(4),
              rate[3],
              rate[4],
              index * 10
            ]
          );
        }

        await client.query(
          `
          update catalog.deposit_offer_version
          set publication_status = 'published', published_at = now(), published_by = $2
          where id = $1
        `,
          [versionId, publisherId]
        );

        await client.query(
          `
          update catalog.deposit_offer
          set current_published_version_id = $2, status = 'active', updated_by = $3, updated_at = now(), revision = revision + 1
          where id = $1
        `,
          [offerId, versionId, publisherId]
        );
      } else {
        const storedVersion = (
          await client.query<{ autoRenewalAvailable: boolean; autoRenewalNote: string | null }>(
            `
            select
              auto_renewal_available as "autoRenewalAvailable",
              extra_conditions ->> 'autoRenewalNote' as "autoRenewalNote"
            from catalog.deposit_offer_version
            where id = $1
          `,
            [existingVersionId]
          )
        ).rows[0];
        const shouldReplacePublishedVersion =
          item.autoRenewal === true &&
          (storedVersion?.autoRenewalAvailable !== true ||
            storedVersion.autoRenewalNote !== item.autoRenewalNote);

        if (!shouldReplacePublishedVersion) continue;

        // Published versions are immutable. Create and publish a successor instead.
        const nextVersionResult = await client.query<{ id: string }>(
          `
          insert into catalog.deposit_offer_version (
            deposit_offer_id, version_number, publication_status, currency_code, opening_channel,
            resident_only, all_regions, min_term_days, max_term_days, min_amount, max_amount,
            interest_payment_frequency, capitalization_available, replenishment_available,
            partial_withdrawal_available, auto_renewal_available, early_termination_rule,
            early_termination_rate, special_conditions, extra_conditions, source_url,
            source_checked_at, source_hash, valid_from, created_by, updated_by
          )
          select
            version.deposit_offer_id,
            (select max(version_number) + 1 from catalog.deposit_offer_version where deposit_offer_id = version.deposit_offer_id),
            'draft', version.currency_code, version.opening_channel,
            version.resident_only, version.all_regions, version.min_term_days, version.max_term_days,
            version.min_amount, version.max_amount, version.interest_payment_frequency,
            version.capitalization_available, version.replenishment_available,
            version.partial_withdrawal_available, true, version.early_termination_rule,
            version.early_termination_rate, version.special_conditions,
            jsonb_set(version.extra_conditions, '{autoRenewalNote}', to_jsonb($2::text), true),
            version.source_url, version.source_checked_at, version.source_hash, now(), $3, $3
          from catalog.deposit_offer_version version
          where version.id = $1
          returning id
        `,
          [existingVersionId, item.autoRenewalNote, publisherId]
        );
        const nextVersionId = nextVersionResult.rows[0]?.id;
        if (!nextVersionId) throw new Error(`Successor version was not created for ${item.slug}`);

        await client.query(
          `
          insert into catalog.interest_rate_band (
            offer_version_id, currency_code, amount_from, amount_to, term_from_days, term_to_days,
            nominal_rate, effective_rate, rate_kind, condition_group, display_priority
          )
          select
            $2, currency_code, amount_from, amount_to, term_from_days, term_to_days,
            nominal_rate, effective_rate, rate_kind, condition_group, display_priority
          from catalog.interest_rate_band
          where offer_version_id = $1
        `,
          [existingVersionId, nextVersionId]
        );

        await client.query(
          `
          update catalog.deposit_offer_version
          set publication_status = 'archived', valid_to = now(), updated_at = now(),
              updated_by = $2, revision = revision + 1
          where id = $1
        `,
          [existingVersionId, publisherId]
        );
        await client.query(
          `
          update catalog.deposit_offer_version
          set publication_status = 'published', valid_from = now(), valid_to = null,
              published_at = now(), published_by = $2, updated_at = now(), updated_by = $2,
              revision = revision + 1
          where id = $1
        `,
          [nextVersionId, publisherId]
        );
        await client.query(
          `
          update catalog.deposit_offer
          set current_published_version_id = $2, updated_at = now(), updated_by = $3,
              revision = revision + 1
          where id = $1
        `,
          [offerId, nextVersionId, publisherId]
        );
      }
    }

    const reviewerIds = new Map<string, string>();
    for (const reviewer of referenceReviewers) {
      const accountResult = await client.query<{ id: string }>(
        `
          insert into identity.customer_account (email, display_name, password_hash, status)
          values ($1, $2, 'seeded-reference-review-account', 'active')
          on conflict (lower(email)) where archived_at is null do update
          set display_name = excluded.display_name, status = 'active', updated_at = now()
          returning id
        `,
        [reviewer.email, reviewer.displayName]
      );
      const accountId =
        accountResult.rows[0]?.id ??
        (
          await client.query<{ id: string }>(
            "select id from identity.customer_account where lower(email) = lower($1) and archived_at is null",
            [reviewer.email]
          )
        ).rows[0]?.id;
      if (!accountId) throw new Error(`Review account missing for ${reviewer.email}`);
      reviewerIds.set(reviewer.email, accountId);
    }

    const bankSlugs = [...new Set(deposits.map((item) => item.bank.slug))];
    const reviewBanks = await client.query<{ id: string; slug: string }>(
      "select id, slug from catalog.bank where slug = any($1::text[]) and archived_at is null",
      [bankSlugs]
    );

    for (const bank of reviewBanks.rows) {
      for (const [index, review] of referenceReviews.entries()) {
        const reviewer = referenceReviewers[index];
        if (!reviewer) throw new Error(`Review author is missing for position ${index}`);
        const reviewerId = reviewerIds.get(reviewer.email);
        if (!reviewerId) throw new Error(`Review account missing for ${reviewer.email}`);

        await client.query(
          `
            insert into catalog.bank_review (
              bank_id, customer_id, rating, product_rating, opening_rating, service_rating,
              digital_rating, transparency_rating,
              title, body, pros, cons, status, published_at
            ) values ($1, $2, round(($3::numeric + $4::numeric + $5::numeric + $6::numeric + $7::numeric) / 5.0, 2), $3, $4, $5, $6, $7, $8, $9, $10, $11, 'published', now() - ($12::int * interval '9 days'))
            on conflict (bank_id, customer_id) where archived_at is null do update
            set rating = excluded.rating,
                product_rating = excluded.product_rating,
                opening_rating = excluded.opening_rating,
                service_rating = excluded.service_rating,
                digital_rating = excluded.digital_rating,
                transparency_rating = excluded.transparency_rating,
                title = excluded.title,
                body = excluded.body,
                pros = excluded.pros,
                cons = excluded.cons,
                status = 'published',
                published_at = excluded.published_at,
                updated_at = now()
          `,
          [
            bank.id,
            reviewerId,
            review.productRating,
            review.openingRating,
            review.serviceRating,
            review.digitalRating,
            review.transparencyRating,
            review.title,
            review.body,
            review.pros,
            review.cons,
            index
          ]
        );
      }
    }

    await client.query("commit");
    console.log(
      JSON.stringify({
        imported: deposits.length,
        source: "BankScaner",
        status: "published-successfully"
      })
    );
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
