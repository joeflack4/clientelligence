import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const R = 8;
const P = 1;
const KEY_LENGTH = 32;

function derive(password: string, salt: Buffer, N: number, r: number, p: number, length: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, length, { N, r, p, maxmem: 256 * N * r }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

/** `scrypt:N:r:p:salt:key`. Colons, so that it survives shells and .env files unquoted. */
export async function hashPassword(password: string, cost = 2 ** 15): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, cost, R, P, KEY_LENGTH);
  return ['scrypt', cost, R, P, salt.toString('base64url'), key.toString('base64url')].join(':');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, N, r, p, salt, key] = stored.split(':');
  if (scheme !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64url');
  if (!expected.length) return false;
  try {
    const actual = await derive(password, Buffer.from(salt, 'base64url'), Number(N), Number(r), Number(p), expected.length);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** A checker that costs the same when there is no hash to check against. */
export function passwordChecker(cost: number) {
  let dummy: Promise<string> | undefined;
  return async (password: string, stored: string | null | undefined): Promise<boolean> => {
    dummy ??= hashPassword(randomBytes(16).toString('hex'), cost);
    const ok = await verifyPassword(password, stored || (await dummy));
    return Boolean(stored) && ok;
  };
}
