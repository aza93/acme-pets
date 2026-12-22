import { defineRouting } from 'next-intl/routing';

// The product serves French without a prefix. The extract has no proxy to
// rewrite that prefix, so every locale carries its own.
export const routing = defineRouting({
  locales: ['fr', 'en', 'es', 'it', 'pt'],
  defaultLocale: 'en',
  localePrefix: 'always',
  localeDetection: false,
});
