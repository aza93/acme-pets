/**
 * Where the site is served. Mails, canonical links and the origin check are
 * built on it, so a missing value stops the app instead of sending customers
 * links to localhost.
 */
export const SITE_URL = readSiteUrl();

function readSiteUrl(): string {
  const url = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '');
  if (!url) throw new Error('NEXT_PUBLIC_APP_URL is required to build the links of the site');
  return url;
}
