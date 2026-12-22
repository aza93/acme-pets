import { numberFormat } from '@/lib/formatters';

/** A minus sign, not the hyphen that Intl writes in most languages. */
const withMinusSign = (text: string) => text.replace('-', '−');

export function formatKibbleNumber(value: number, locale: string, digits = 0): string {
  const format = numberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: 'negative' });
  return withMinusSign(format.format(value));
}

/** Whole and signed, with the space before "%" that some languages want: +35% or +35 %. */
export function formatKibbleGap(value: number, locale: string): string {
  const format = numberFormat(locale, { style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' });
  return withMinusSign(format.format(Math.round(value) / 100));
}

/** Twice what is needed, or half of it: a typing mistake more often than a bowl. */
export function hasExtremeKibbleGap(value: number): boolean {
  return value > 100 || value < -50;
}
