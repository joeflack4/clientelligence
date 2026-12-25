// Makes a random development password and writes it, with its hash, to .env (ignored by git).
// Prints only the path. Other lines already in .env are kept.
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../server/auth/passwords';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env');
const admin = randomBytes(12).toString('base64url');
const values: Record<string, string> = {
  APP_URL: 'http://localhost:5173',
  DEV_ADMIN_PASSWORD: admin,
  ADMIN_PASSWORD_HASH: await hashPassword(admin),
};
const kept = existsSync(file)
  ? readFileSync(file, 'utf8').split('\n').filter((line) => line && !(line.split('=')[0]!.trim() in values))
  : [];
writeFileSync(file, [...kept, ...Object.entries(values).map(([k, v]) => `${k}=${v}`)].join('\n') + '\n', { mode: 0o600 });
chmodSync(file, 0o600);
console.log(file);
