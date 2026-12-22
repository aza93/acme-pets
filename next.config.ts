import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  turbopack: { root: __dirname },
  async redirects() {
    return [
      { source: '/', destination: '/en', permanent: false },
      { source: '/admin', destination: '/admin/bug-reports', permanent: false },
    ];
  },
};

export default withNextIntl(nextConfig);
