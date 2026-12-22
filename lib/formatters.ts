const INTL_LOCALE: Record<string, string> = {
  fr: 'fr-FR',
  en: 'en-US',
  es: 'es-ES',
  it: 'it-IT',
  pt: 'pt-PT',
};

/** Every number of the site goes through here: Intl reads a bare "pt" as Brazilian. */
export function numberFormat(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  return new Intl.NumberFormat(INTL_LOCALE[locale], options);
}

/** The same rounding rule for every price: decimals disappear when the amount is round. */
function priceDigits(cents: number) {
  return { minimumFractionDigits: cents % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 };
}

/**
 * A price in cents as a bare localized amount.
 * @example formatPriceCents(690, 'fr') => "6,90"
 */
export function formatPriceCents(cents: number, locale: string): string {
  return numberFormat(locale, priceDigits(cents)).format(cents / 100);
}

/**
 * A price in cents with its currency.
 * @example formatPriceCentsCurrency(5900, 'en') => "€59"
 */
export function formatPriceCentsCurrency(cents: number, locale: string): string {
  return numberFormat(locale, { style: 'currency', currency: 'EUR', ...priceDigits(cents) }).format(cents / 100);
}

/**
 * Parse a user-typed decimal (French comma or dot). Returns null when the
 * input is empty or not a finite number.
 */
export function parseDecimalInput(value: string): number | null {
  const normalized = value.replace(',', '.').trim();
  if (normalized === '') return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
