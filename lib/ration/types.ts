export type Species = 'dog' | 'cat';
export type ActivityLevel = 'low' | 'moderate' | 'high';

/** The product's profile also carries the silhouette, the target weight and declared conditions. */
export interface AnimalProfile {
  species: Species;
  /** Current body weight in kg */
  weightKg: number;
  ageMonths: number;
  neutered: boolean;
  activity: ActivityLevel;
  /** Required for growing dogs (< 12 months) */
  expectedAdultWeightKg?: number;
}

/** Machine-readable refusal codes. The UI translates `kibbleCheck.refusal.<code>`. */
export type RefusalCode =
  | 'too_young'
  | 'implausible_weight'
  | 'implausible_age'
  | 'growth_needs_adult_weight'
  // A contradictory input the growth equation cannot use.
  | 'adult_weight_below_current';

export class RationRefusalError extends Error {
  constructor(readonly code: RefusalCode) {
    super(`Ration refused: ${code}`);
    this.name = 'RationRefusalError';
  }
}
