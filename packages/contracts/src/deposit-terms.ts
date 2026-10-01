/** Versioned editorial rules. Empty values mean "not specified", never "no restriction". */
export interface DepositTerms {
  manualCalculation: boolean;
  rateModel: "fixed" | "stepped" | "indexed";
  balanceBasis: "standard" | "daily" | "minimum_monthly" | "average_monthly" | "unknown";
  periods: { fromDay: number; toDay: number; rate: number }[];
  indexFormula: string;
  indexReview: string;
  followingRate: string;
  maximumInterestBalance: string;
  newMoney: string;
  newCustomer: string;
  spending: string;
  subscription: string;
  requiresSubscription: boolean;
  requiresSpending: boolean;
  requiresNewMoney: boolean;
  requiresNewCustomer: boolean;
  combination: string;
  replenishmentWindow: string;
  replenishmentMinimum: string;
  withdrawalMinimumBalance: string;
  renewal: string;
  earlyClosure: string;
  age: string;
  regions: string;
  calendarTerm: string;
  validFrom: string;
  validTo: string;
}

export const depositTermBooleanLabels = {
  requiresSubscription: "Обязательна платная подписка или пакет услуг",
  requiresSpending: "Требуются регулярные покупки по карте",
  requiresNewMoney: "Ставка действует только на новые деньги",
  requiresNewCustomer: "Ставка только для новых клиентов"
} as const;

export const depositTermLabels = {
  followingRate: "Ставка после указанных периодов, % годовых",
  indexFormula: "Формула переменной ставки", indexReview: "Когда пересматривается ставка",
  maximumInterestBalance: "Лимит остатка для начисления процентов",
  newMoney: "Новые деньги: определение и период проверки",
  newCustomer: "Новый клиент: критерии и период проверки",
  spending: "Покупки по карте: сумма, период и влияние на ставку",
  subscription: "Подписка или пакет: стоимость и условия",
  combination: "Совместимость надбавок и условия их потери",
  replenishmentWindow: "Когда разрешено пополнение",
  replenishmentMinimum: "Минимум пополнения и предельная сумма вклада",
  withdrawalMinimumBalance: "Неснижаемый остаток и ограничения снятия",
  renewal: "Условия после продления", earlyClosure: "Досрочное закрытие: периоды и возврат процентов",
  age: "Возрастные ограничения", regions: "Доступные регионы",
  calendarTerm: "Календарный срок по договору (например, 6 месяцев)",
  validFrom: "Тариф действует с", validTo: "Тариф действует по"
} as const;

export function readDepositTerms(value: unknown): DepositTerms {
  const row = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return {
    manualCalculation: row.manualCalculation === true,
    ...Object.fromEntries(Object.keys(depositTermLabels).map(key => [key, typeof row[key] === "string" ? row[key] : ""])),
    requiresSubscription: Boolean(row.requiresSubscription),
    requiresSpending: Boolean(row.requiresSpending),
    requiresNewMoney: Boolean(row.requiresNewMoney),
    requiresNewCustomer: Boolean(row.requiresNewCustomer),
    rateModel: ["fixed", "stepped", "indexed"].includes(String(row.rateModel)) ? row.rateModel : "fixed",
    balanceBasis: ["standard", "daily", "minimum_monthly", "average_monthly", "unknown"].includes(String(row.balanceBasis)) ? row.balanceBasis : "standard",
    periods: Array.isArray(row.periods) ? row.periods.map(value => {
      const period = value && typeof value === "object" ? value as Record<string, unknown> : {};
      return { fromDay: Number(period.fromDay), toDay: Number(period.toDay), rate: Number(period.rate) };
    }) : []
  } as DepositTerms;
}

export function depositTermsError(terms: DepositTerms, maxTermDays?: number): string | null {
  for (const key of Object.keys(depositTermLabels) as (keyof typeof depositTermLabels)[]) {
    if (terms[key].length > 1000) return `${depositTermLabels[key]}: не более 1000 символов.`;
  }
  for (const key of ["validFrom", "validTo"] as const) {
    if (terms[key] && (!/^\d{4}-\d{2}-\d{2}$/.test(terms[key]) || !Number.isFinite(Date.parse(terms[key])) || new Date(terms[key]).toISOString().slice(0, 10) !== terms[key])) return "Проверьте даты действия тарифа.";
  }
  if (terms.validFrom && terms.validTo && terms.validFrom > terms.validTo) return "Окончание тарифа не может быть раньше начала.";
  if (terms.balanceBasis === "unknown") return "Укажите, на какой остаток начисляются проценты.";
  if (terms.rateModel === "indexed" && (!terms.indexFormula.trim() || !terms.indexReview.trim())) return "Укажите формулу и порядок изменения переменной ставки.";
  if (terms.rateModel === "stepped") {
    if (terms.followingRate && (!/^\d+(?:\.\d{1,4})?$/.test(terms.followingRate) || Number(terms.followingRate) > 100)) return "Ставка после периодов должна быть от 0 до 100%.";
    if (!terms.periods.length || terms.periods.length > 50) return "Добавьте от 1 до 50 периодов ставки.";
    let nextDay = 1;
    for (const period of terms.periods) {
      if (!Number.isInteger(period.fromDay) || !Number.isInteger(period.toDay) || period.fromDay !== nextDay || period.toDay < period.fromDay || period.toDay > 36500 || !Number.isFinite(period.rate) || period.rate < 0 || period.rate > 100) return "Периоды ставки должны идти подряд с первого дня, без пропусков и пересечений; ставка от 0 до 100%.";
      nextDay = period.toDay + 1;
    }
    if (maxTermDays && nextDay <= maxTermDays && !terms.followingRate) return "Периоды должны покрывать максимальный срок. Для оставшегося срока укажите ставку после периодов.";
  }
  return null;
}

export function depositCalculationUnavailable(terms?: DepositTerms | null, capitalization = false): boolean {
  if (!terms) return false;
  return terms.manualCalculation || terms.rateModel === "indexed" ||
    !["standard", "daily"].includes(terms.balanceBasis) ||
    Boolean(terms.maximumInterestBalance || terms.calendarTerm) ||
    (terms.rateModel === "stepped" && capitalization) || depositTermsError(terms) !== null;
}

export function depositTermsSummary(terms: DepositTerms): string[] {
  const basis = { standard: "", daily: "Проценты на ежедневный остаток.", minimum_monthly: "Проценты на минимальный остаток за месяц.", average_monthly: "Проценты на среднемесячный остаток.", unknown: "Порядок начисления уточняется у банка." };
  return [basis[terms.balanceBasis],
    ...(terms.rateModel === "stepped" ? terms.periods.map(period => `Дни ${period.fromDay}–${period.toDay}: ${period.rate}% годовых.`) : []),
    ...Object.entries(depositTermBooleanLabels).flatMap(([key, label]) => {
      const value = terms[key as keyof typeof depositTermBooleanLabels];
      return value ? [label] : [];
    }),
    ...Object.entries(depositTermLabels).flatMap(([key, label]) => {
      if (terms.rateModel !== "indexed" && ["indexFormula", "indexReview"].includes(key)) return [];
      if (terms.rateModel !== "stepped" && key === "followingRate") return [];
      const value = terms[key as keyof typeof depositTermLabels];
      return value ? [`${label}: ${value}`] : [];
    })
  ].filter(Boolean);
}
