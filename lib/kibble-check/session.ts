import type { ActivityLevel, Species } from '@/lib/ration/types';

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

const SESSION_KEY = 'kibble-check:form:v1';
const TEXT_FIELDS = ['age', 'weight', 'adultWeight', 'grams', 'density'] as const;

export function readKibbleDraft(): KibbleDraft | null {
  try {
    const data = JSON.parse(window.sessionStorage.getItem(SESSION_KEY) ?? 'null');
    if (!data || !['dog', 'cat'].includes(data.species)
      || !['months', 'years'].includes(data.ageUnit)
      || !['low', 'moderate', 'high'].includes(data.activity)
      || typeof data.neutered !== 'boolean'
      || !TEXT_FIELDS.every((key) => typeof data[key] === 'string' && data[key].length <= 8)) return null;
    return Object.fromEntries(Object.keys(EMPTY_KIBBLE_DRAFT).map((key) => [key, data[key]])) as unknown as KibbleDraft;
  } catch {
    return null;
  }
}

export function saveKibbleDraft(draft: KibbleDraft): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(draft));
  } catch {
    // Storage may be disabled or full; the form must remain usable.
  }
}
