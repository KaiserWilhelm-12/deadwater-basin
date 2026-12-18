import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';

const scrypt = (password: string, salt: Buffer, keylen: number, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) => scryptCb(password, salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key))));

const KEY_LEN = 32;
const R = 8;
const P = 1;

/**
 * Hash a password with scrypt, a deliberately slow function that also needs a lot of memory,
 * so guessing passwords from a stolen database is expensive. A random salt makes every hash unique.
 * The cost settings are stored inside the hash, so they can be raised later without breaking old accounts.
 * Format: scrypt$N$r$p$salt$hash (salt and hash in base64).
 */
export async function hashPassword(password: string, cost = 2 ** 15): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEY_LEN, { N: cost, r: R, p: P, maxmem: 256 * cost * R });
  return ['scrypt', cost, R, P, salt.toString('base64'), key.toString('base64')].join('$');
}

/** Check a password against a stored hash. The comparison takes the same time whether the first byte or the last one differs. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, n, r, p, saltB64, keyB64] = stored.split('$');
  if (algo !== 'scrypt' || !n || !r || !p || !saltB64 || !keyB64) return false;
  const N = Number(n), rr = Number(r), pp = Number(p);
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, { N, r: rr, p: pp, maxmem: 256 * N * rr });
  return key.length === expected.length && timingSafeEqual(key, expected);
}
