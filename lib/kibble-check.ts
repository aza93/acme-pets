import {
  KIBBLE_DENSITY_BOUNDS,
  KIBBLE_DENSITY_UNCERTAINTY,
  KIBBLE_GRAMS_MAX,
  KIBBLE_JUST_THRESHOLD,
  STANDARD_KIBBLE_DENSITY,
  type KibbleCheckInput,
  type KibbleCheckResult,
  type KibbleFigures,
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

  const figuresAt = (kcal: number): KibbleFigures => {
    const receivedKcal = gramsPerDay * kcal / 100;
    const gramsNeeded = needKcal / kcal * 100;
    return {
      receivedKcal,
      gapPercent: (receivedKcal / needKcal - 1) * 100,
      recommendedGrams: Math.round(gramsNeeded / 5) * 5,
      // From the unrounded daily amount: rounding the daily suggestion must
      // never accumulate an artificial surplus over the month.
      monthlyKg: Math.round((gramsPerDay - gramsNeeded) * 30 / 1000 * 10) / 10,
    };
  };

  const central = figuresAt(density);
  // The verdict follows the figures on screen, which are rounded: a bowl that
  // already holds the suggested amount is right, whatever the percentage.
  const shownGap = Math.round(central.gapPercent);
  const isRight = Math.abs(shownGap) <= KIBBLE_JUST_THRESHOLD || central.recommendedGrams === gramsPerDay;
  const band = isRight ? 'just' : shownGap > 0 ? 'above' : 'below';
  const estimated = kcalPer100g === undefined;
  if (!estimated) return { ...central, needKcal, density, estimated, band, range: null };

  const low = figuresAt(density * (1 - KIBBLE_DENSITY_UNCERTAINTY));
  const high = figuresAt(density * (1 + KIBBLE_DENSITY_UNCERTAINTY));
  return {
    ...central, needKcal, density, estimated, band,
    // The denser the kibble, the fewer grams: that bound goes the other way.
    range: {
      min: { ...low, recommendedGrams: high.recommendedGrams },
      max: { ...high, recommendedGrams: low.recommendedGrams },
    },
  };
}
