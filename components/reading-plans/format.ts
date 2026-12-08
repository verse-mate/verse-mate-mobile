export function formatPlanDate(value: string, language: string): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  return date.toLocaleDateString(language, { month: 'short', day: 'numeric', year: 'numeric' });
}
