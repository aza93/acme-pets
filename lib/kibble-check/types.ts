import type { ActivityLevel, Species } from '@/lib/ration/types';

export const KIBBLE_GRAMS_MAX = { dog: 2000, cat: 500 } as const;
/** kcal per 100 g, as printed on a packet. */
export const KIBBLE_DENSITY_BOUNDS = { min: 250, max: 500 } as const;
/** Used when the owner does not know the packet's own value; the answer then carries a range. */
export const STANDARD_KIBBLE_DENSITY = 360;
export const KIBBLE_DENSITY_UNCERTAINTY = 0.08;
/** Percent, on either side of the need. */
export const KIBBLE_JUST_THRESHOLD = 10;

export interface KibbleCheckInput {
  species: Species;
  weightKg: number;
  ageMonths: number;
  expectedAdultWeightKg?: number;
  neutered: boolean;
  activity: ActivityLevel;
  gramsPerDay: number;
  kcalPer100g?: number;
}

export interface KibbleCheckResult {
  needKcal: number;
  receivedKcal: number;
  /** What the bowl may hold when the owner does not know the packet's calories. */
  receivedRange: { min: number; max: number } | null;
  recommendedGrams: number;
  gapPercent: number;
  band: 'above' | 'below' | 'just';
  /** Too much above zero, too little below. */
  monthlyKg: number;
}
