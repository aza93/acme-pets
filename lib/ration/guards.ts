import { ADULT_AGE_MONTHS, MAX_AGE_MONTHS, MIN_AGE_MONTHS, WEIGHT_BOUNDS } from '@/lib/ration/fediaf';
import { RationRefusalError, type AnimalProfile } from '@/lib/ration/types';

/**
 * Enforced in the ENGINE itself, not only in the UI. In the product the same
 * guard turns down every pet that is not plainly healthy (declared condition,
 * gestation, marked over- or underweight) and refers it to a vet.
 */
export function assertEligibleProfile(profile: AnimalProfile): void {
  const bounds = WEIGHT_BOUNDS[profile.species];
  if (!Number.isFinite(profile.weightKg) || profile.weightKg < bounds.min || profile.weightKg > bounds.max) {
    throw new RationRefusalError('implausible_weight');
  }
  if (!Number.isFinite(profile.ageMonths) || profile.ageMonths > MAX_AGE_MONTHS[profile.species]) {
    throw new RationRefusalError('implausible_age');
  }
  if (profile.ageMonths < MIN_AGE_MONTHS) {
    throw new RationRefusalError('too_young');
  }
  // Growing dogs vary too much in size to guess the target.
  if (isGrowingDog(profile) && !(profile.expectedAdultWeightKg && profile.expectedAdultWeightKg > 0)) {
    throw new RationRefusalError('growth_needs_adult_weight');
  }
}

/**
 * INPUT-TIME check, deliberately kept OUT of assertEligibleProfile: an adult
 * weight at or below the current one is worth pointing at while the form is
 * open. It is no reason to refuse a STORED pet: a labrador declared at 25 kg
 * that reaches 25.5 kg is a puppy outgrowing its owner's estimate, and the
 * energy equation copes with it (see the clamp in energy.ts).
 */
export function assertCoherentGrowthInput(profile: AnimalProfile): void {
  if (isGrowingDog(profile) && profile.expectedAdultWeightKg !== undefined && profile.expectedAdultWeightKg <= profile.weightKg) {
    throw new RationRefusalError('adult_weight_below_current');
  }
}

export function isGrowingDog(profile: Pick<AnimalProfile, 'species' | 'ageMonths'>): boolean {
  return profile.species === 'dog' && profile.ageMonths < ADULT_AGE_MONTHS;
}
