const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const toDate = (value: string) =>
  DATE_ONLY.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);

export function formatPlanDate(
  value: string,
  language: string,
  options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }
): string {
  return toDate(value).toLocaleDateString(language, options);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
