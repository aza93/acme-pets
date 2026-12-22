import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';
import { getMessages } from '@/messages';

export default getRequestConfig(async ({ requestLocale }) => {
  let locale = await requestLocale;
  if (!locale || !(routing.locales as readonly string[]).includes(locale)) {
    locale = routing.defaultLocale;
  }
  return {
    locale,
    timeZone: 'Europe/Paris',
    messages: await getMessages(locale),
  };
});
