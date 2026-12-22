import { describe, expect, it } from 'vitest';
import { emailError, isPasswordTooLong, isPasswordValid, normalizeEmail, passwordRules } from './validation';

describe('e-mail address', () => {
  it.each(["o'brien+dogs@example.co.uk", 'A.Name@Example.COM', ' spaced@example.com ', 'chien@éléphant.fr'])('accepts %s', (address) => {
    expect(emailError(address)).toBeNull();
  });

  it('gives one spelling to an internationalised domain', () => {
    expect(normalizeEmail(' Chien@ÉLÉPHANT.fr')).toBe('chien@xn--lphant-9uab.fr');
  });

  it.each(['plain', 'a@b', 'two words@example.com', 'a@@example.com', '.dot@example.com', 'a..b@example.com', 'a@example.com.'])('refuses %s', (address) => {
    expect(emailError(address)).toBe('emailFormatInvalid');
  });

  // Each of these reaches someone@example.com through a mail library.
  it.each(['x<someone@example.com>', 'x,someone@example.com', 'x;someone@example.com', '(x)someone@example.com', 'x:someone@example.com', '"x"someone@example.com'])(
    'refuses %s, which a mail library reads as another address',
    (address) => {
      expect(emailError(address)).toBe('emailFormatInvalid');
    },
  );

  it('says when it is empty or too long', () => {
    expect(emailError('  ')).toBe('emailRequired');
    expect(emailError(`${'a'.repeat(89)}@example.com`)).toBe('emailTooLong');
    expect(emailError(`${'a'.repeat(88)}@example.com`)).toBeNull();
  });
});

describe('password', () => {
  it.each([
    ['Short-1', 'minLength'],
    ['lowercase-1', 'uppercase'],
    ['UPPERCASE-1', 'lowercase'],
    ['No-Digits-Here', 'number'],
  ])('%s misses one rule', (password, rule) => {
    expect(Object.entries(passwordRules(password)).filter(([, met]) => !met).map(([name]) => name)).toEqual([rule]);
    expect(isPasswordValid(password)).toBe(false);
  });

  it('stops where bcrypt stops reading, in bytes and not in characters', () => {
    expect(isPasswordValid(`Aa1${'x'.repeat(69)}`)).toBe(true);
    expect(isPasswordValid(`Aa1${'x'.repeat(70)}`)).toBe(false);
    // 40 characters, 77 bytes.
    expect(isPasswordTooLong(`Aa1${'é'.repeat(37)}`)).toBe(true);
  });
});
