// Energy equations of the FEDIAF Nutritional Guidelines, September 2025
// edition (europeanpetfood.org, public document):
//  - Dog coefficients: Table VII-7, kcal ME per kg BW^0.75.
//  - Puppy equation: Table VII-8b, valid from weaning (8 weeks) to 1 year.
//  - Cat coefficients: §7.2.4.2 + Table VII-9, kcal ME per kg BW^0.67.
//  - Kitten factors: Table VII-10 ("times MER").

export const DOG_METABOLIC_EXPONENT = 0.75;
export const CAT_METABOLIC_EXPONENT = 0.67;

/** kcal ME per kg BW^0.75 per day (adult dogs) */
export const DOG_MER_COEFFICIENTS = {
  /** < 1 h activity/day (walking on the lead) */
  low: 95,
  /** 1–3 h/day, low impact */
  moderate: 110,
  /** 1–3 h/day, high impact. Working dogs (150–175) are out of scope. */
  high: 125,
  /** Obese-prone adults — FEDIAF: ≤ 90 */
  obeseProne: 90,
} as const;

/** Dogs over 7 years may need 10–15 % less energy (§7.2.3.3). We apply the low end. */
export const DOG_SENIOR_AGE_MONTHS = 84;
export const DOG_SENIOR_FACTOR = 0.9;

/**
 * Puppy, 8 weeks to 1 year:
 *   kcal = [254.1 − 135.0 × (actual BW / expected mature BW)] × actual BW^0.75
 */
export const PUPPY_MER = { base: 254.1, slope: 135.0 } as const;

/** kcal ME per kg BW^0.67 per day (adult cats) */
export const CAT_MER_COEFFICIENTS = {
  active: 100,
  /** Range 52–75: upper bound, then adjust by weighing */
  indoorOrNeutered: 75,
} as const;

/** Kitten energy = factor × MER(current BW, active coefficient) */
export const KITTEN_MER_FACTORS = [
  { maxAgeMonths: 4, factor: 2.25 }, // table: 2.0–2.5
  { maxAgeMonths: 9, factor: 1.875 }, // table: 1.75–2.0
  { maxAgeMonths: 12, factor: 1.5 },
] as const;

/** Minimum age we accept (weaning). Below → vet/breeder territory. */
export const MIN_AGE_MONTHS = 2;
export const ADULT_AGE_MONTHS = 12;
export const MAX_AGE_MONTHS = { dog: 300, cat: 360 } as const;

export const WEIGHT_BOUNDS = {
  dog: { min: 0.5, max: 100 },
  cat: { min: 0.4, max: 15 },
} as const;
