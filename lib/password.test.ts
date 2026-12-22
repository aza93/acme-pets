import bcrypt from 'bcryptjs';
import { describe, expect, it, vi } from 'vitest';
import { hashPassword, verifyPassword } from './password';

describe('password hash', () => {
  it('recognises the password and nothing else', async () => {
    const hash = await hashPassword('Correct-Horse-9');
    expect(hash).toMatch(/^\$2b\$12\$/);
    expect(await verifyPassword('Correct-Horse-9', hash)).toBe(true);
    expect(await verifyPassword('correct-horse-9', hash)).toBe(false);
  });

  it('works as hard when there is no password to compare with', async () => {
    const compare = vi.spyOn(bcrypt, 'compare');
    expect(await verifyPassword('Correct-Horse-9', null)).toBe(false);
    expect(compare).toHaveBeenCalledExactlyOnceWith('Correct-Horse-9', expect.stringMatching(/^\$2b\$12\$.{53}$/));
  });

  it('refuses even a password that would match the decoy', async () => {
    vi.spyOn(bcrypt, 'compare').mockImplementationOnce(async () => true);
    expect(await verifyPassword('anything', null)).toBe(false);
  });
});
