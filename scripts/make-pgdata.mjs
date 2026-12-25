// Runs in the build. Saves an empty in-memory database, so that the server can load it at start.
// Creating one from nothing needs about twice the memory, more than the 512 MB container has.
import { writeFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = await PGlite.create();
const dump = await db.dumpDataDir('none');
await writeFile('dist/server/pgdata.tar', Buffer.from(await dump.arrayBuffer()));
await db.close();
