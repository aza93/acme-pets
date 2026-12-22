import { describe, expect, it } from 'vitest';
import { dailyEnergyKcal } from './energy';
import { assertCoherentGrowthInput } from './guards';
import type { AnimalProfile } from './types';

const DOG: AnimalProfile = { species: 'dog', weightKg: 10, ageMonths: 48, neutered: false, activity: 'moderate' };
const CAT: AnimalProfile = { species: 'cat', weightKg: 4, ageMonths: 48, neutered: false, activity: 'moderate' };
const kcal = (profile: AnimalProfile) => Math.round(dailyEnergyKcal(profile));

// Worked out by hand from the published equations: 10^0.75 = 5.6234, 4^0.67 = 2.5315.
describe('FEDIAF 2025 equations', () => {
  it.each([
    ['a dog', DOG, 110 * 5.6234],
    ['a quiet dog', { ...DOG, activity: 'low' }, 95 * 5.6234],
    ['an active dog', { ...DOG, activity: 'high' }, 125 * 5.6234],
    ['a neutered dog, one published step lower', { ...DOG, neutered: true }, 95 * 5.6234],
    ['a neutered quiet dog, on the lowest step', { ...DOG, neutered: true, activity: 'low' }, 90 * 5.6234],
    ['a puppy at 40% of its adult weight', { ...DOG, ageMonths: 4, expectedAdultWeightKg: 25 }, (254.1 - 135 * 0.4) * 5.6234],
    ['an active cat', CAT, 100 * 2.5315],
    ['a neutered cat', { ...CAT, neutered: true }, 75 * 2.5315],
    ['a quiet cat, read as an indoor one', { ...CAT, activity: 'low' }, 75 * 2.5315],
  ] as const)('%s', (_, profile, expected) => {
    expect(kcal(profile as AnimalProfile)).toBe(Math.round(expected));
  });

  it('feeds a senior dog less, but never below the lowest published value', () => {
    expect(kcal({ ...DOG, ageMonths: 83 })).toBe(kcal(DOG));
    expect(kcal({ ...DOG, ageMonths: 84 })).toBe(Math.round(110 * 0.9 * 5.6234));
    // 90 x 0.9 = 81 is a value no guideline supports.
    expect(kcal({ ...DOG, ageMonths: 120, neutered: true, activity: 'low' })).toBe(Math.round(90 * 5.6234));
  });

  it('never feeds a bigger puppy less because it outgrew the estimate', () => {
    const at = (weightKg: number) => dailyEnergyKcal({ ...DOG, ageMonths: 11, weightKg, expectedAdultWeightKg: 25 });
    expect(at(25.5)).toBeGreaterThan(at(25));
    expect(at(28)).toBeGreaterThan(at(25.5));
  });

  it.each([[2, 2.25], [4, 2.25], [5, 1.875], [9, 1.875], [10, 1.5], [11, 1.5], [12, 1]])('feeds a kitten of %i months %f times an adult of its weight', (ageMonths, factor) => {
    expect(kcal({ ...CAT, ageMonths })).toBe(Math.round(factor * 100 * 2.5315));
  });

  it('takes a dog for an adult on its first birthday: its adult weight is no longer asked', () => {
    expect(kcal({ ...DOG, ageMonths: 12 })).toBe(kcal(DOG));
  });
});

describe('what the equations do not cover', () => {
  it.each([
    [{ ...DOG, weightKg: 0.4 }, 'implausible_weight'],
    [{ ...DOG, weightKg: 200 }, 'implausible_weight'],
    [{ ...CAT, weightKg: 20 }, 'implausible_weight'],
    [{ ...DOG, weightKg: Number.NaN }, 'implausible_weight'],
    [{ ...DOG, ageMonths: 500 }, 'implausible_age'],
    [{ ...DOG, ageMonths: Number.NaN }, 'implausible_age'],
    [{ ...CAT, ageMonths: 1 }, 'too_young'],
    [{ ...DOG, ageMonths: 6 }, 'growth_needs_adult_weight'],
    [{ ...DOG, ageMonths: 6, expectedAdultWeightKg: 0 }, 'growth_needs_adult_weight'],
  ] as const)('%o is refused: %s', (profile, code) => {
    expect(() => dailyEnergyKcal(profile)).toThrow(expect.objectContaining({ name: 'RationRefusalError', code }));
  });

  it('points at a contradictory adult weight in a form, not in a stored puppy', () => {
    const outgrown = { ...DOG, ageMonths: 11, weightKg: 25.5, expectedAdultWeightKg: 25 };
    for (const puppy of [outgrown, { ...outgrown, weightKg: 25 }]) {
      expect(() => assertCoherentGrowthInput(puppy)).toThrow(expect.objectContaining({ code: 'adult_weight_below_current' }));
    }
    expect(() => dailyEnergyKcal(outgrown)).not.toThrow();
    // Not asked for an adult dog, nor for a kitten.
    expect(() => assertCoherentGrowthInput({ ...outgrown, ageMonths: 48 })).not.toThrow();
    expect(() => assertCoherentGrowthInput({ ...CAT, ageMonths: 6, expectedAdultWeightKg: 1 })).not.toThrow();
  });
});
