import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { loadConfig } from './config';
import { createDb } from './db';
import { migrate } from './db/migrate';
import { seedDemo } from './seed/demo';

const config = loadConfig();
const db = await createDb(process.env.DATABASE_URL);
const demo = !process.env.DATABASE_URL || process.env.SEED_DEMO === '1';
await migrate(db, demo ? seedDemo : undefined);

// dist/web sits beside the bundle (dist/server), or under the project when run from source.
const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = [path.resolve(here, '../web'), path.resolve(here, '../dist/web')].find((dir) =>
  existsSync(path.join(dir, 'index.html')),
);

if (config.production && !config.appUrl) console.warn('APP_URL is not set: changes from the web app will be refused.');
if (!config.adminPasswordHash) console.warn('ADMIN_PASSWORD_HASH is not set: admin sign-in is off.');

const port = Number(process.env.PORT) || 8080;
const host = process.env.HOST || (config.production ? '0.0.0.0' : '127.0.0.1');
const server = createApp({ db, config, webDir }).listen(port, host, (error) => {
  if (error) throw error;
  console.log(`Clientelligence listening on ${port} (${db.kind} storage)`);
});

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  // Cloud Run allows ten seconds after SIGTERM.
  setTimeout(() => process.exit(1), 9000).unref();
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
  server.closeIdleConnections();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
