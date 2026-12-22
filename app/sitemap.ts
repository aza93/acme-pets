import type { MetadataRoute } from 'next';
import { APP_LOCALES } from '@/lib/locales';
import { INDEXED_PATHS, languageAlternates, localizedUrl } from '@/lib/seo';

export default function sitemap(): MetadataRoute.Sitemap {
  return INDEXED_PATHS.flatMap((path) => APP_LOCALES.map((locale) => ({
    url: localizedUrl(locale, path),
    alternates: { languages: languageAlternates(path) },
  })));
}
