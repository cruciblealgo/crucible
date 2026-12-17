export const US_PERIOD_DAYS = { '3mo': 92, '1y': 366, '3y': 1096, '5y': 1827, '10y': 3653 } as const;

/** Inclusive last-session calendar window; LEAN uses the following day as its exclusive end. */
export function requiredUsPeriodStart(period: string, lastBarTimestamp: string): string {
  const days = US_PERIOD_DAYS[period as keyof typeof US_PERIOD_DAYS];
  const end = Date.parse(lastBarTimestamp);
  if (!days || !Number.isFinite(end)) throw new Error('US_DATA_COVERAGE_INVALID: period and last-bar timestamp are required.');
  return new Date(end - (days - 1) * 86_400_000).toISOString();
}
