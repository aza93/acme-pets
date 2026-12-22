import type { ActivityLevel, Species } from '@/lib/ration/types';
import { readKibbleForm } from './form';
import type { KibbleCheckInput, KibbleCheckResult } from './types';

/** The form as typed: strings, so that a comma decimal survives a reload. */
export interface KibbleDraft {
  species: Species;
  ageUnit: 'months' | 'years';
  age: string;
  weight: string;
  adultWeight: string;
  neutered: boolean;
  activity: ActivityLevel;
  grams: string;
  density: string;
}

export const EMPTY_KIBBLE_DRAFT: KibbleDraft = {
  species: 'dog', ageUnit: 'years', age: '', weight: '', adultWeight: '', neutered: true,
  activity: 'moderate', grams: '', density: '',
};

export interface KibbleAnswer {
  input: KibbleCheckInput;
  result: KibbleCheckResult;
}

// The version changes with the shape: what an older page left is then ignored.
const DRAFT_KEY = 'kibble-check:form:v1';
const ANSWER_KEY = 'kibble-check:answer:v1';
const TEXT_FIELDS = ['age', 'weight', 'adultWeight', 'grams', 'density'] as const;

function read(key: string) {
  try {
    return JSON.parse(window.sessionStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function save(key: string, value: unknown): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be disabled or full; the form must remain usable.
  }
}

export const saveKibbleDraft = (draft: KibbleDraft) => save(DRAFT_KEY, draft);

export function readKibbleDraft(): KibbleDraft | null {
  const data = read(DRAFT_KEY);
  if (!data || !['dog', 'cat'].includes(data.species)
    || !['months', 'years'].includes(data.ageUnit)
    || !['low', 'moderate', 'high'].includes(data.activity)
    || typeof data.neutered !== 'boolean'
    || !TEXT_FIELDS.every((key) => typeof data[key] === 'string' && data[key].length <= 8)) return null;
  return Object.fromEntries(Object.keys(EMPTY_KIBBLE_DRAFT).map((key) => [key, data[key]])) as unknown as KibbleDraft;
}

/** Null once the reader has gone back to the form. */
export const saveKibbleAnswer = (answer: KibbleAnswer | null) => save(ANSWER_KEY, answer);

/** The result that was on screen, as long as it is the one of these answers. */
export function readKibbleAnswer(draft: KibbleDraft): KibbleAnswer | null {
  const answer = read(ANSWER_KEY) as KibbleAnswer | null;
  const form = readKibbleForm(draft);
  return answer && 'input' in form && JSON.stringify(answer.input) === JSON.stringify(form.input) ? answer : null;
}
