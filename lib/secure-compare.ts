/**
 * Constant-time string comparison. Iterates over the full byte length so a
 * mismatched byte never short-circuits the loop — defends against the
 * theoretical timing oracle when comparing secrets (basic auth password,
 * cron bearer token, webhook signature).
 *
 * Lives in lib/ rather than proxy.ts so non-edge runtimes (cron handlers,
 * webhook routes) can reuse the same implementation without pulling the
 * middleware module into their bundle.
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
