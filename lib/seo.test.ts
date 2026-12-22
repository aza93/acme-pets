import { describe, expect, it } from 'vitest';
import { constructMetadata, generateFAQSchema, localizedUrl, serializeJsonLd } from './seo';

describe('constructMetadata', () => {
  it('has one address for the home page, without a final slash', () => {
    expect(localizedUrl('fr', '/')).toBe('http://localhost:4610/fr');
  });

  it('names the five versions of a page, and itself among them', () => {
    const { alternates } = constructMetadata({ title: 'Prices', locale: 'it', path: '/pricing' });
    expect(alternates!.canonical).toBe('http://localhost:4610/it/pricing');
    expect(alternates!.languages).toEqual({
      fr: 'http://localhost:4610/fr/pricing',
      en: 'http://localhost:4610/en/pricing',
      es: 'http://localhost:4610/es/pricing',
      it: 'http://localhost:4610/it/pricing',
      pt: 'http://localhost:4610/pt/pricing',
      'x-default': 'http://localhost:4610/en/pricing',
    });
  });

  it('has no title for a language that does not exist', () => {
    expect(() => constructMetadata({ title: 'Prices', locale: 'de', path: '/pricing' })).toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
  });

  it('gives a private page no address to index', () => {
    const metadata = constructMetadata({ title: 'Sign in', locale: 'en', path: '/login', noIndex: true });
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata.alternates).toBeUndefined();
  });
});

describe('structured data', () => {
  it('cannot close the script it is written in', () => {
    const schema = generateFAQSchema([{ question: 'Why?', answer: '</script><script>alert(1)</script>' }]);
    const written = serializeJsonLd(schema);
    expect(written).not.toContain('<');
    expect(JSON.parse(written)).toEqual(schema);
  });
});
