// npm run token -- <name> [--read]
// Prints a new token once, with its sha256. With DATABASE_URL set it is also saved; without,
// put the hash in BOOTSTRAP_TOKEN_HASHES (those are always read and write).
import { newToken, saveToken, type Scope } from '../server/auth/tokens';
import { createDb } from '../server/db';
import { migrate } from '../server/db/migrate';

const args = process.argv.slice(2);
const read = args.includes('--read');
const names = args.filter((a) => a !== '--read');
const name = names[0] ?? '';
if (names.length !== 1 || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/.test(name)) {
  console.error('Usage: npm run token -- <name> [--read]   (name: letters, numbers, . _ -)');
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (read && !url) {
  console.error('A read-only token needs a database: set DATABASE_URL. (BOOTSTRAP_TOKEN_HASHES tokens can write.)');
  process.exit(1);
}

const { token, hash } = newToken();
if (url) {
  const scopes: Scope[] = read ? ['read'] : ['read', 'write'];
  const db = await createDb(url);
  await migrate(db);
  await saveToken(db, name, hash, scopes);
  await db.close();
}
console.log(`Token (shown once, keep it secret):\n  ${token}\nsha256:\n  ${hash}`);
console.log(url
  ? `Saved in the database as "${name}" (${read ? 'read only' : 'read and write'}).`
  : `No DATABASE_URL, so nothing was saved. To accept it, set:\n  BOOTSTRAP_TOKEN_HASHES=${JSON.stringify({ [name]: hash })}`);
