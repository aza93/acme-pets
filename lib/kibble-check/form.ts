import { parseDecimalInput } from '@/lib/formatters';
import { ADULT_AGE_MONTHS, MAX_AGE_MONTHS, MIN_AGE_MONTHS, WEIGHT_BOUNDS } from '@/lib/ration/fediaf';
import type { KibbleDraft } from './session';
import { KIBBLE_DENSITY_BOUNDS, KIBBLE_GRAMS_MAX, type KibbleCheckInput } from './types';

export type KibbleField = 'weight' | 'age' | 'adultWeight' | 'grams' | 'density';
/** A key of `kibbleCheck` and the figures its sentence prints. */
export interface FieldError { key: string; values?: Record<string, number> }
export type FieldErrors = Partial<Record<KibbleField, FieldError>>;

const DECIMAL = /^\d+(?:[.,]\d+)?$/;
const decimal = (text: string) => (DECIMAL.test(text.trim()) ? parseDecimalInput(text) : null);

/** The age typed in years or in months, in whole months. Null when unusable. */
function ageInMonths({ age, ageUnit, species }: KibbleDraft): number | null {
  const entered = decimal(age);
  if (entered === null) return null;
  if (ageUnit === 'months') {
    return Number.isInteger(entered) && entered >= MIN_AGE_MONTHS && entered < ADULT_AGE_MONTHS ? entered : null;
  }
  const months = Math.round(entered * 12);
  return entered >= 1 && months <= MAX_AGE_MONTHS[species] ? months : null;
}

/** Turn the typed answers into a request, or say what is wrong field by field. */
export function readKibbleForm(draft: KibbleDraft): { input: KibbleCheckInput } | { errors: FieldErrors } {
  const { species } = draft;
  const errors: FieldErrors = {};
  const bounds = WEIGHT_BOUNDS[species];
  const weightError: FieldError = { key: 'errors.weight', values: bounds };

  const weightKg = decimal(draft.weight);
  if (weightKg === null || weightKg < bounds.min || weightKg > bounds.max) errors.weight = weightError;

  const ageMonths = ageInMonths(draft);
  if (ageMonths === null) {
    errors.age = draft.ageUnit === 'months'
      ? { key: 'errors.age', values: { min: MIN_AGE_MONTHS, max: ADULT_AGE_MONTHS - 1 } }
      : { key: 'errors.ageYears' };
  }

  let expectedAdultWeightKg: number | undefined;
  if (asksAdultWeight(draft)) {
    const typed = decimal(draft.adultWeight);
    if (draft.adultWeight.trim() === '') errors.adultWeight = { key: 'form.adultWeightRequired' };
    else if (typed === null || typed < bounds.min || typed > bounds.max) errors.adultWeight = weightError;
    else if (!errors.weight && typed <= weightKg!) errors.adultWeight = { key: 'refusal.adult_weight_below_current' };
    else expectedAdultWeightKg = typed;
  }

  const gramsPerDay = /^\d+$/.test(draft.grams.trim()) ? Number(draft.grams) : null;
  if (gramsPerDay === null || gramsPerDay < 1 || gramsPerDay > KIBBLE_GRAMS_MAX[species]) {
    errors.grams = { key: 'errors.grams', values: { max: KIBBLE_GRAMS_MAX[species] } };
  }

  const kcalPer100g = decimal(draft.density);
  const densityTyped = draft.density.trim() !== '';
  if (densityTyped && (kcalPer100g === null || kcalPer100g < KIBBLE_DENSITY_BOUNDS.min || kcalPer100g > KIBBLE_DENSITY_BOUNDS.max)) {
    errors.density = { key: 'errors.density', values: KIBBLE_DENSITY_BOUNDS };
  }

  if (Object.keys(errors).length > 0) return { errors };
  return {
    input: {
      species,
      weightKg: weightKg!,
      ageMonths: ageMonths!,
      neutered: draft.neutered,
      activity: draft.activity,
      gramsPerDay: gramsPerDay!,
      ...(expectedAdultWeightKg !== undefined ? { expectedAdultWeightKg } : {}),
      ...(densityTyped ? { kcalPer100g: kcalPer100g! } : {}),
    },
  };
}

/** Only a puppy's equation needs the weight it will reach. */
export function asksAdultWeight({ species, ageUnit }: Pick<KibbleDraft, 'species' | 'ageUnit'>): boolean {
  return species === 'dog' && ageUnit === 'months';
}

const REFUSED_FIELD: Partial<Record<string, KibbleField>> = {
  implausible_weight: 'weight',
  implausible_age: 'age',
  too_young: 'age',
  growth_needs_adult_weight: 'adultWeight',
  adult_weight_below_current: 'adultWeight',
};

/** A refusal decided by the server is shown under the field that caused it. */
export function refusalAsFieldError(code: string): FieldErrors | null {
  const field = Object.hasOwn(REFUSED_FIELD, code) ? REFUSED_FIELD[code] : undefined;
  return field ? { [field]: { key: `refusal.${code}` } } : null;
}
