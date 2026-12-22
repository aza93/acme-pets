import { describe, expect, it } from 'vitest';
import { checkKibble } from './kibble-check';
import type { KibbleCheckInput } from './kibble-check/types';

// Needs 534.2 kcal a day (see lib/ration/energy.test.ts).
const DOG: KibbleCheckInput = { species: 'dog', weightKg: 10, ageMonths: 48, neutered: true, activity: 'moderate', gramsPerDay: 150 };

describe('checkKibble', () => {
  it('compares the bowl with the need, at the density of the packet', () => {
    const result = checkKibble({ ...DOG, gramsPerDay: 202, kcalPer100g: 400 });
    expect(result).toMatchObject({ receivedKcal: 808, density: 400, estimated: false, range: null, band: 'above' });
    expect(result.needKcal).toBeCloseTo(534.2, 1);
    expect(result.gapPercent).toBeCloseTo(51.25, 1);
    // 133.6 g, to the nearest 5 g.
    expect(result.recommendedGrams).toBe(135);
    // (202 - 133.6) x 30 days, not (202 - 135): the rounding must not add up.
    expect(result.monthlyKg).toBe(2.1);
  });

  it('gives a range when the packet is unknown', () => {
    const { density, estimated, recommendedGrams, receivedKcal, range } = checkKibble(DOG);
    expect({ density, estimated, recommendedGrams, receivedKcal }).toEqual({ density: 360, estimated: true, recommendedGrams: 150, receivedKcal: 540 });
    expect(range!.min.receivedKcal).toBeCloseTo(540 * 0.92);
    expect(range!.max.receivedKcal).toBeCloseTo(540 * 1.08);
    // A denser kibble means more energy AND fewer grams.
    expect([range!.min.recommendedGrams, range!.max.recommendedGrams]).toEqual([135, 160]);
  });

  it('changes verdict exactly where the figure on screen does', () => {
    const band = (gramsPerDay: number) => {
      const { gapPercent, band: verdict } = checkKibble({ ...DOG, gramsPerDay, kcalPer100g: 400 });
      return [Math.round(gapPercent), verdict];
    };
    expect(band(147)).toEqual([10, 'just']);
    expect(band(148)).toEqual([11, 'above']);
    expect(band(120)).toEqual([-10, 'just']);
    expect(band(119)).toEqual([-11, 'below']);
  });

  it('never asks to change a bowl that holds the suggested amount', () => {
    // A 1 kg dog needs 22.5 g. The advice says 25, to the nearest 5: 11% more.
    const tiny = checkKibble({ ...DOG, weightKg: 1, activity: 'low', gramsPerDay: 25, kcalPer100g: 400 });
    expect(tiny).toMatchObject({ recommendedGrams: 25, band: 'just' });
    expect(Math.round(tiny.gapPercent)).toBe(11);
  });

  it('ignores an adult weight left behind in a hidden field', () => {
    expect(checkKibble({ ...DOG, expectedAdultWeightKg: 3 })).toEqual(checkKibble(DOG));
  });

  it.each([{ gramsPerDay: 0 }, { gramsPerDay: 2001 }, { gramsPerDay: 1.5 }, { kcalPer100g: 249 }, { kcalPer100g: 501 }, { kcalPer100g: Number.NaN }])('refuses %o', (change) => {
    expect(() => checkKibble({ ...DOG, ...change })).toThrow(RangeError);
  });
});
