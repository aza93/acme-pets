// Own-property label lookup.
//
// Admin screens translate slugs that come from PUBLIC, unauthenticated
// endpoints (calculation snapshots, campaign tags, feedback context/reason).
// Indexing a plain object with such a string walks the prototype chain:
// `LABELS['__proto__']` yields Object.prototype and `LABELS['constructor']`
// yields a function — both TRUTHY, so the usual `?? fallback` never fires and
// a non-serializable value reaches the render. React then refuses it and the
// whole page renders its error boundary, permanently (the row stays in the
// database). One anonymous POST was enough to take down /admin/engagement,
// /admin/engagement/calculs and /admin/feedback (29/07/2026).
//
// These helpers only ever read OWN properties, so a hostile slug degrades to
// the fallback instead of leaking an object into the tree.

/** Translated label for `key`, or `fallback` when the map has no OWN entry. */
export function ownLabel(
  map: Record<string, string>,
  key: string | null | undefined,
  fallback: string,
): string {
  if (typeof key !== 'string') return fallback;
  return Object.hasOwn(map, key) ? map[key] : fallback;
}

/** Own-property value of any record, or undefined. Use for non-string maps
 *  (ingredient catalog, config objects) where `in` would also be unsafe. */
export function ownValue<T>(map: Record<string, T>, key: string | null | undefined): T | undefined {
  if (typeof key !== 'string') return undefined;
  return Object.hasOwn(map, key) ? map[key] : undefined;
}
