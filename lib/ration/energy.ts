// Daily energy requirement in kcal of metabolisable energy, per the FEDIAF
// 2025 equations (sources in fediaf.ts).
import {
  ADULT_AGE_MONTHS,
  CAT_MER_COEFFICIENTS,
  CAT_METABOLIC_EXPONENT,
  DOG_MER_COEFFICIENTS,
  DOG_METABOLIC_EXPONENT,
  DOG_SENIOR_AGE_MONTHS,
  DOG_SENIOR_FACTOR,
  KITTEN_MER_FACTORS,
  PUPPY_MER,
} from '@/lib/ration/fediaf';
import { assertEligibleProfile } from '@/lib/ration/guards';
import type { AnimalProfile } from '@/lib/ration/types';

/** Published adult-dog coefficients, low to high. */
const DOG_COEFFICIENT_LADDER = [
  DOG_MER_COEFFICIENTS.obeseProne,
  DOG_MER_COEFFICIENTS.low,
  DOG_MER_COEFFICIENTS.moderate,
  DOG_MER_COEFFICIENTS.high,
] as const;

/**
 * Neutering lowers maintenance energy. It moves the dog one step DOWN the
 * ladder: another published value, never an invented multiplier.
 */
function adultDogCoefficient({ activity, neutered }: AnimalProfile): number {
  const step = DOG_COEFFICIENT_LADDER.indexOf(DOG_MER_COEFFICIENTS[activity]);
  return DOG_COEFFICIENT_LADDER[neutered ? step - 1 : step];
}

function dogKcal(profile: AnimalProfile): number {
  const metabolicWeight = Math.pow(profile.weightKg, DOG_METABOLIC_EXPONENT);

  if (profile.ageMonths < ADULT_AGE_MONTHS) {
    // Clamped at 1 ON PURPOSE: a puppy that outgrows its owner's estimate is the
    // NORMAL case. At 1 the equation lands on adult-maintenance level. Letting
    // the ratio go past 1 would SHRINK the coefficient with every extra gram,
    // feeding the biggest puppies the least.
    const ratio = Math.min(1, profile.weightKg / profile.expectedAdultWeightKg!);
    return (PUPPY_MER.base - PUPPY_MER.slope * ratio) * metabolicWeight;
  }

  const coefficient = adultDogCoefficient(profile);
  // The senior reduction must not stack below the lowest published coefficient:
  // a neutered, low-activity senior would land at 90 x 0.9 = 81, a value no
  // guideline supports, and an under-fed pet is not the safe side of the error.
  const effective = profile.ageMonths >= DOG_SENIOR_AGE_MONTHS
    ? Math.max(coefficient * DOG_SENIOR_FACTOR, DOG_MER_COEFFICIENTS.obeseProne)
    : coefficient;
  return effective * metabolicWeight;
}

function catKcal(profile: AnimalProfile): number {
  const metabolicWeight = Math.pow(profile.weightKg, CAT_METABOLIC_EXPONENT);

  if (profile.ageMonths < ADULT_AGE_MONTHS) {
    const { factor } = KITTEN_MER_FACTORS.find((bracket) => profile.ageMonths <= bracket.maxAgeMonths)!;
    return factor * CAT_MER_COEFFICIENTS.active * metabolicWeight;
  }

  // "Indoor and/or neutered" is FEDIAF's own bucket; low activity is read as indoor.
  const coefficient = profile.neutered || profile.activity === 'low'
    ? CAT_MER_COEFFICIENTS.indoorOrNeutered
    : CAT_MER_COEFFICIENTS.active;
  return coefficient * metabolicWeight;
}

/** Throws RationRefusalError for any profile the equations do not cover. */
export function dailyEnergyKcal(profile: AnimalProfile): number {
  assertEligibleProfile(profile);
  return profile.species === 'dog' ? dogKcal(profile) : catKcal(profile);
}
