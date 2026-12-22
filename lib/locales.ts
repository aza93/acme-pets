import { routing } from '@/i18n/routing';

export type AppLocale = (typeof routing.locales)[number];

export const APP_LOCALES = [...routing.locales] as AppLocale[];
export const DEFAULT_APP_LOCALE = routing.defaultLocale as AppLocale;

export function isAppLocale(value: string | null | undefined): value is AppLocale {
  return !!value && APP_LOCALES.includes(value as AppLocale);
}

export function normalizeAppLocale(value: string | null | undefined): AppLocale {
  return isAppLocale(value) ? value : DEFAULT_APP_LOCALE;
}
