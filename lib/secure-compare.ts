/**
 * Constant-time string comparison. Iterates over the full byte length so a
 * mismatched byte never short-circuits the loop — defends against the
 * theoretical timing oracle when comparing secrets (basic auth password,
 * cron bearer token, webhook signature).
 *
 * No Node-only import, so the edge code, the cron handlers and the webhook
 * routes all share this one implementation.
 */
export function secureStringCompare(left: string, right: string): boolean {
  const encoder = new TextEncoder();
  const leftBytes = encoder.encode(left);
  const rightBytes = encoder.encode(right);
  const maxLength = Math.max(leftBytes.length, rightBytes.length);
  let mismatch = leftBytes.length === rightBytes.length ? 0 : 1;

  for (let index = 0; index < maxLength; index += 1) {
    mismatch |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0);
  }

  return mismatch === 0;
}
