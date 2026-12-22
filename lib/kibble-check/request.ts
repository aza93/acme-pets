import { z } from 'zod/v4';
import { WEIGHT_BOUNDS } from '@/lib/ration/fediaf';
import { KIBBLE_DENSITY_BOUNDS, KIBBLE_GRAMS_MAX } from './types';

// The shape only. Whether the weight and the age make sense is for the engine to
// say (lib/ration/guards.ts): its refusals carry a code the form knows how to show.
export const KibbleCheckSchema = z.object({
  species: z.enum(['dog', 'cat']),
  weightKg: z.number(),
  ageMonths: z.number().int(),
  expectedAdultWeightKg: z.number().min(WEIGHT_BOUNDS.dog.min).max(WEIGHT_BOUNDS.dog.max).optional(),
  neutered: z.boolean(),
  activity: z.enum(['low', 'moderate', 'high']),
  gramsPerDay: z.number().int().min(1),
  kcalPer100g: z.number().min(KIBBLE_DENSITY_BOUNDS.min).max(KIBBLE_DENSITY_BOUNDS.max).optional(),
}).strict().refine(({ species, gramsPerDay }) => gramsPerDay <= KIBBLE_GRAMS_MAX[species], { path: ['gramsPerDay'], error: 'Invalid kibble amount' });
