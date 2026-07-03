function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

function normalizeConfiguredUrl(value: string): string {
  const url = new URL(value);
  url.pathname = '';
  url.search = '';
  url.hash = '';
  return stripTrailingSlash(url.toString());
}

export function resolveAdminBaseUrl(): string {
  const configuredAdminUrl = process.env.ADMIN_APP_URL?.trim();
  if (configuredAdminUrl) {
    return normalizeConfiguredUrl(configuredAdminUrl);
  }

  throw new Error('ADMIN_APP_URL is required to build admin URLs');
}

export function buildAdminUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${resolveAdminBaseUrl()}${normalizedPath}`;
}
