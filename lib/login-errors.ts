// NextAuth lets a refused sign-in carry one string to the browser. A wrong
// address or password has none of its own (NextAuth says "CredentialsSignin").

export const LOGIN_UNAVAILABLE = 'UNAVAILABLE';

export const rateLimitedError = (minutes: number) => `RATE_LIMITED:${minutes}`;

/** How long to wait, or null when the refusal is about something else. */
export function rateLimitedMinutes(error: string | null): number | null {
  return Number(error?.match(/^RATE_LIMITED:(\d+)$/)?.[1]) || null;
}
