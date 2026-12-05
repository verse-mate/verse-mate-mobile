const QUOTATION_MARKS = new Set(['"', "'", '“', '”', '‘', '’', '«', '»']);

export function quoteScripture(text: string, open = '"', close = '"'): string {
  const trimmed = text.trim();
  const carriesItsOwnQuote =
    QUOTATION_MARKS.has(trimmed.charAt(0)) ||
    QUOTATION_MARKS.has(trimmed.charAt(trimmed.length - 1));
  return carriesItsOwnQuote ? trimmed : `${open}${trimmed}${close}`;
}
