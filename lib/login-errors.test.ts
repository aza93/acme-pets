import { expect, it } from 'vitest';
import { LOGIN_UNAVAILABLE, rateLimitedError, rateLimitedMinutes } from './login-errors';

it('carries a wait from the server to the form, and nothing else', () => {
  expect(rateLimitedMinutes(rateLimitedError(12))).toBe(12);
  for (const other of [null, 'CredentialsSignin', LOGIN_UNAVAILABLE, 'RATE_LIMITED:', 'RATE_LIMITED:0', 'RATE_LIMITED:<b>1</b>']) {
    expect(rateLimitedMinutes(other)).toBeNull();
  }
});
