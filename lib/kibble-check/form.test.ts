import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import kibbleCheckTexts from '@/messages/en/kibbleCheck.json';
import { checkKibble } from '../kibble-check';
import { readKibbleForm, refusalAsFieldError } from './form';
import { formatKibbleGap, formatKibbleNumber, hasExtremeKibbleGap } from './presentation';
import { KibbleCheckSchema } from './request';
import { EMPTY_KIBBLE_DRAFT, readKibbleAnswer, readKibbleDraft, saveKibbleAnswer, saveKibbleDraft, type KibbleDraft } from './session';

const ADULT: KibbleDraft = { ...EMPTY_KIBBLE_DRAFT, weight: '12,5', age: '4', grams: '180' };
const PUPPY: KibbleDraft = { ...ADULT, ageUnit: 'months', weight: '10', age: '4', adultWeight: '25' };

const read = (draft: KibbleDraft) => readKibbleForm(draft);
const errorsOf = (draft: KibbleDraft) => {
  const answer = read(draft);
  return 'errors' in answer ? Object.fromEntries(Object.entries(answer.errors).map(([field, error]) => [field, error.key])) : {};
};

describe('the form', () => {
  it('reads a comma as a decimal and years as months', () => {
    expect(read(ADULT)).toEqual({
      input: { species: 'dog', weightKg: 12.5, ageMonths: 48, neutered: true, activity: 'moderate', gramsPerDay: 180 },
    });
    expect(read({ ...ADULT, age: '1.5', density: '385,5' })).toMatchObject({ input: { ageMonths: 18, kcalPer100g: 385.5 } });
  });

  it('asks the adult weight for a puppy only, and drops one left behind', () => {
    expect(read(PUPPY)).toMatchObject({ input: { ageMonths: 4, expectedAdultWeightKg: 25 } });
    expect(errorsOf({ ...PUPPY, adultWeight: ' ' })).toEqual({ adultWeight: 'form.adultWeightRequired' });
    expect(errorsOf({ ...PUPPY, adultWeight: '10' })).toEqual({ adultWeight: 'refusal.adult_weight_below_current' });
    for (const draft of [{ ...ADULT, adultWeight: 'x' }, { ...PUPPY, species: 'cat' as const, weight: '2', adultWeight: 'x' }]) {
      expect(read(draft)).toEqual({ input: expect.not.objectContaining({ expectedAdultWeightKg: expect.anything() }) });
    }
  });

  it('names every field that is wrong, at once', () => {
    expect(errorsOf(EMPTY_KIBBLE_DRAFT)).toEqual({ weight: 'errors.weight', age: 'errors.ageYears', grams: 'errors.grams' });
    expect(errorsOf({ ...PUPPY, weight: '1e2', age: '12', grams: '1.5', density: '600' })).toEqual({
      weight: 'errors.weight', age: 'errors.age', grams: 'errors.grams', density: 'errors.density',
    });
  });

  it.each([['0.9', 'years'], ['40', 'years'], ['1', 'months'], ['4.5', 'months'], ['-4', 'years'], ['four', 'years']] as const)('refuses an age of %s %s', (age, ageUnit) => {
    expect(errorsOf({ ...PUPPY, age, ageUnit })).toHaveProperty('age');
  });

  it('knows how much each species can eat', () => {
    const cat = { ...ADULT, species: 'cat' as const, weight: '4' };
    for (const draft of [{ ...ADULT, grams: '0' }, { ...ADULT, grams: '2001' }, { ...cat, grams: '501' }]) expect(errorsOf(draft)).toEqual({ grams: 'errors.grams' });
    for (const draft of [{ ...ADULT, grams: '1' }, { ...ADULT, grams: '2000' }, { ...cat, grams: '500' }]) expect(errorsOf(draft)).toEqual({});
  });

  it('never sends what the server would refuse', () => {
    for (const draft of [ADULT, PUPPY, { ...ADULT, species: 'cat' as const, weight: '4', density: '250' }]) {
      const answer = read(draft);
      expect(() => checkKibble(KibbleCheckSchema.parse('input' in answer ? answer.input : null))).not.toThrow();
    }
  });

  it.each([
    ['implausible_weight', 'weight'],
    ['implausible_age', 'age'],
    ['too_young', 'age'],
    ['growth_needs_adult_weight', 'adultWeight'],
    ['adult_weight_below_current', 'adultWeight'],
  ] as const)('shows the refusal %s under the field %s, in words', (code, field) => {
    expect(refusalAsFieldError(code)).toEqual({ [field]: { key: `refusal.${code}` } });
    expect(kibbleCheckTexts.refusal[code]).toBeTruthy();
  });

  it('leaves the other failures to the message above the button', () => {
    expect(refusalAsFieldError('failed')).toBeNull();
    expect(refusalAsFieldError('toString')).toBeNull();
  });
});

describe('the figures', () => {
  it('are written the way the language does', () => {
    expect(formatKibbleNumber(1234.5, 'en', 1)).toBe('1,234.5');
    // A narrow space that never breaks the line.
    expect(formatKibbleNumber(1234.5, 'fr', 1)).toBe('1\u202f234,5');
    // Portugal, not Brazil: 1.234,5 there.
    expect(formatKibbleNumber(1234.5, 'pt', 1)).toBe('1234,5');
    expect(formatKibbleNumber(-0.04, 'en', 1)).toBe('0.0');
    expect([12.4, -12.4, 0.4, -0.4].map((gap) => formatKibbleGap(gap, 'en'))).toEqual(['+12%', '−12%', '0%', '0%']);
    expect(formatKibbleGap(1234, 'fr')).toBe('+1\u202f234\u00a0%');
    // Rounded like the verdict: -10.5 reads -10, and -10 is just right.
    expect(formatKibbleGap(-10.5, 'en')).toBe('−10%');
  });

  it('ask to check a gap that looks like a typing mistake', () => {
    expect([100, 100.1, -50, -50.1].map(hasExtremeKibbleGap)).toEqual([false, true, false, true]);
  });
});

describe('what the tab keeps', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('window', { sessionStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('brings the answers back as they were typed', () => {
    expect(readKibbleDraft()).toBeNull();
    saveKibbleDraft(ADULT);
    expect(readKibbleDraft()).toEqual(ADULT);
  });

  it.each(['{ broken', '"text"', JSON.stringify({ ...ADULT, species: 'bird' }), JSON.stringify({ ...ADULT, ageUnit: 'weeks' }), JSON.stringify({ ...ADULT, activity: 'none' }), JSON.stringify({ ...ADULT, neutered: 'yes' }), JSON.stringify({ ...ADULT, weight: 12 }), JSON.stringify({ ...ADULT, grams: '123456789' })])('drops answers that are not ours: %s', (value) => {
    store.set('kibble-check:form:v1', value);
    expect(readKibbleDraft()).toBeNull();
  });

  it('brings the result back for the same answers only, until the reader edits them', () => {
    const form = read(ADULT);
    if (!('input' in form)) throw new Error('ADULT is a valid form');
    const answer = { input: form.input, result: checkKibble(form.input) };
    expect(readKibbleAnswer(ADULT)).toBeNull();
    saveKibbleAnswer(answer);
    expect(readKibbleAnswer(ADULT)).toEqual(answer);
    expect(readKibbleAnswer({ ...ADULT, grams: '181' })).toBeNull();
    expect(readKibbleAnswer({ ...ADULT, grams: '' })).toBeNull();
    saveKibbleAnswer(null);
    expect(readKibbleAnswer(ADULT)).toBeNull();
  });

  it('is not needed: a browser that refuses to store does not break the form', () => {
    vi.stubGlobal('window', { get sessionStorage(): never { throw new Error('SecurityError'); } });
    expect(() => saveKibbleDraft(ADULT)).not.toThrow();
    expect(readKibbleDraft()).toBeNull();
    expect(readKibbleAnswer(ADULT)).toBeNull();
  });
});
