import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_LOCALES } from './locales';
import { INDEXED_PATHS } from './seo';

type Texts = { [key: string]: string | Texts | Texts[] | string[] };

const read = (locale: string, file: string) => JSON.parse(readFileSync(path.join('messages', locale, file), 'utf8')) as Texts;

/** `{ a: { b: ['x', 'y'] } }` gives `a.b.0` and `a.b.1`. */
function flat(node: Texts | string[] | Texts[], prefix = ''): Array<[string, string]> {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'string' ? [[prefix + key, value] as [string, string]] : flat(value, `${prefix}${key}.`));
}
const siteFiles = readdirSync('app/[locale]', { recursive: true, encoding: 'utf8' });
const source = (file: string) => readFileSync(path.join('app/[locale]', file), 'utf8');

/** Not the words of a plural: `{n, plural, one {minute} other {minutes}}` only holds `n`. */
const variables = (text: string) => [...new Set([...text.matchAll(/(?<!(?:one|other|=\d+)\s*)\{(\w+)/g)].map(([, name]) => name))].sort();

// A layout and its page render side by side, and the first one that reads a
// text fixes the language for the whole answer. One file that forgets to say
// which language it is in turns half of an Italian page into English.
describe('every page and layout of the site says its language', () => {
  const files = siteFiles.filter((file) => /(^|\/)(page|layout)\.tsx$/.test(file));

  it.each(files)('%s', (file) => {
    const component = source(file).split('export default async function')[1];
    expect(component).toContain('setRequestLocale(locale)');
    const before = component.split('setRequestLocale(locale)')[0];
    expect(before).not.toMatch(/getTranslations|getMessages|getLocale/);
  });
});

// Next renders these files with every page. One that reads the request, and the
// whole site stops being static: nothing breaks, every visit is only slower.
describe('what every page shares does not read the request', () => {
  it.each(['app/not-found.tsx', 'app/[locale]/layout.tsx', 'app/[locale]/(marketing)/layout.tsx', 'app/[locale]/(marketing)/not-found.tsx'])('%s', (file) => {
    expect(readFileSync(file, 'utf8')).not.toMatch(/next\/headers|getAuthSession|searchParams|force-dynamic/);
  });
});

it('the sitemap has every page a search engine may show, and no private one', () => {
  const indexed = siteFiles
    .filter((file) => /(^|\/)page\.tsx$/.test(file) && !/noIndex: true|index: false|\bnotFound\(\)/.test(source(file)))
    .map((file) => `/${file.replace(/\(\w+\)\//, '').replace(/\/?page\.tsx$/, '')}`);
  expect(indexed.sort()).toEqual([...INDEXED_PATHS].sort());
});

describe('the site has the same texts in five languages', () => {
  // The files that only exist in English belong to the back office.
  const files = readdirSync('messages/fr');

  it.each(files)('%s', (file) => {
    const reference = flat(read('en', file));
    for (const locale of APP_LOCALES) {
      const texts = new Map(flat(read(locale, file)));
      expect([...texts.keys()].sort(), locale).toEqual(reference.map(([key]) => key).sort());
      for (const [key, english] of reference) {
        expect(texts.get(key)!.trim(), `${locale} ${key}`).not.toBe('');
        expect(variables(texts.get(key)!), `${locale} ${key}`).toEqual(variables(english));
      }
    }
  });
});
