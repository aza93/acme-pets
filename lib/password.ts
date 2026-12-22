import bcrypt from 'bcryptjs';

const BCRYPT_ROUNDS = 12;

// Hash of random bytes nobody kept, at the same cost. Compared when there is no
// password to compare with: an unknown address must take as long to refuse as a
// known one, or the response time says who has an account.
const NO_PASSWORD_HASH = '$2b$12$07vpQqD3nZ01KOi7fTVqUuno9vUBkfYSsBuhoI7u9uQzvVLuh2ShS';

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string | null | undefined): Promise<boolean> {
  const matches = await bcrypt.compare(password, hash ?? NO_PASSWORD_HASH);
  return matches && Boolean(hash);
}
