import { readdir, readFile } from 'fs/promises';
import { join } from 'path';
import { cache } from 'react';
import { normalizeAppLocale } from '@/lib/locales';

export type AppMessages = Record<string, unknown>;

async function readLocaleMessages(locale: string): Promise<AppMessages> {
  const normalizedLocale = normalizeAppLocale(locale);
  const localeDir = join(process.cwd(), 'messages', normalizedLocale);
  const entries = await readdir(localeDir, { withFileTypes: true });
  const namespaceFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .sort((left, right) => left.name.localeCompare(right.name));

  const messages = await Promise.all(
    namespaceFiles.map(async (entry) => {
      const namespace = entry.name.replace(/\.json$/, '');
      const rawContent = await readFile(join(localeDir, entry.name), 'utf8');
      return [namespace, JSON.parse(rawContent)] as const;
    }),
  );

  return Object.fromEntries(messages);
}

export const getMessages = cache(readLocaleMessages);
