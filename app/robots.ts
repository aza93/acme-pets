import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site-url';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      // Not the sign-in and sign-up pages: they answer "noindex", and a robot
      // that may not open them would never read it.
      disallow: ['/api/', '/admin/', '/*/verify-email/'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
