const AVERAGE_DAYS_PER_MONTH = 30.4;

export interface DepositTermDayRange {
  fromDays: number;
  toDays: number;
}

/**
 * Returns the day interval that the catalog displays as the same number of months.
 *
 * Bank tariff grids commonly store three months as either 90 or 91 days. The public
 * filter is expressed in months, so these day values must address the same tariff row.
 * Very short terms remain exact because they are genuinely day-based rather than
 * month-based.
 */
export function depositTermDayRange(termDays: number): DepositTermDayRange {
  if (termDays < 28) {
    return { fromDays: termDays, toDays: termDays };
  }

  const displayedMonths = Math.max(1, Math.round(termDays / AVERAGE_DAYS_PER_MONTH));

  return {
    fromDays: Math.max(1, Math.ceil((displayedMonths - 0.5) * AVERAGE_DAYS_PER_MONTH)),
    toDays: Math.ceil((displayedMonths + 0.5) * AVERAGE_DAYS_PER_MONTH) - 1
  };
}
