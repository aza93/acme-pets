import {
  KIBBLE_DENSITY_BOUNDS,
  KIBBLE_DENSITY_UNCERTAINTY,
  KIBBLE_GRAMS_MAX,
  KIBBLE_JUST_THRESHOLD,
  STANDARD_KIBBLE_DENSITY,
  type KibbleCheckInput,
  type KibbleCheckResult,
} from '@/lib/kibble-check/types';
import { dailyEnergyKcal } from '@/lib/ration/energy';
import { assertCoherentGrowthInput } from '@/lib/ration/guards';

/** Server only: the browser receives figures, never the engine. */
export function checkKibble({ gramsPerDay, kcalPer100g, ...profile }: KibbleCheckInput): KibbleCheckResult {
  assertCoherentGrowthInput(profile);
  const needKcal = dailyEnergyKcal(profile);

  const density = kcalPer100g ?? STANDARD_KIBBLE_DENSITY;
  if (
    !Number.isInteger(gramsPerDay) || gramsPerDay < 1 || gramsPerDay > KIBBLE_GRAMS_MAX[profile.species]
    || !Number.isFinite(density) || density < KIBBLE_DENSITY_BOUNDS.min || density > KIBBLE_DENSITY_BOUNDS.max
  ) {
    throw new RangeError('Invalid kibble amount or density');
  }

  const receivedKcal = gramsPerDay * density / 100;
  const recommendedGrams = Math.round(needKcal / density * 100);
  // The percentage and the month are taken from the two amounts on screen, the
  // verdict from the percentage: a reader who does the sum finds the same.
  const gapPercent = (gramsPerDay / recommendedGrams - 1) * 100;
  const shownGap = Math.round(gapPercent);
  return {
    needKcal,
    receivedKcal,
    receivedRange: kcalPer100g === undefined
      ? { min: receivedKcal * (1 - KIBBLE_DENSITY_UNCERTAINTY), max: receivedKcal * (1 + KIBBLE_DENSITY_UNCERTAINTY) }
      : null,
    recommendedGrams,
    gapPercent,
    band: Math.abs(shownGap) <= KIBBLE_JUST_THRESHOLD ? 'just' : shownGap > 0 ? 'above' : 'below',
    monthlyKg: Math.round((gramsPerDay - recommendedGrams) * 30 / 100) / 10,
  };
}
