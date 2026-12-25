import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export type Row = Record<string, any>;

export interface Queryable {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Several statements at once, without parameters. */
  exec(sql: string): Promise<void>;
}

export interface Db extends Queryable {
  kind: 'postgres' | 'memory';
  /** Use only `tx` inside `fn`: querying the outer db there deadlocks PGlite. */
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function fromPg(client: pg.Pool | pg.PoolClient): Queryable {
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      return (await client.query(sql, params)).rows as T[];
    },
    async exec(sql) {
      await client.query(sql);
    },
  };
}

function postgres(connectionString: string): Db {
  const pool = new pg.Pool({
    connectionString,
    ssl: /sslmode=disable/.test(connectionString) ? false : { rejectUnauthorized: true },
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  // Neon drops idle connections. Without a listener that would crash the process.
  pool.on('error', (err) => console.error('database pool error:', err.message));
  return {
    ...fromPg(pool),
    kind: 'postgres',
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(fromPg(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

/** Made by the build (scripts/make-pgdata.mjs). Missing in development and tests, where memory is no concern. */
const prepared = () => readFile(new URL('./pgdata.tar', import.meta.url)).then((data) => new Blob([data]), () => undefined);

async function memory(): Promise<Db> {
  const lite = await PGlite.create({
    loadDataDir: await prepared(),
    // Small buffers: with the defaults, the server does not fit in a 512 MB container.
    postgresqlconf: ['shared_buffers=16MB', 'wal_buffers=1MB', 'max_connections=5'],
  });
  const wrap = (c: Pick<PGlite, 'query' | 'exec'>): Queryable => ({
    async query<T>(sql: string, params: unknown[] = []) {
      return (await c.query<T>(sql, params)).rows;
    },
    async exec(sql) {
      await c.exec(sql);
    },
  });
  return {
    ...wrap(lite),
    kind: 'memory',
    transaction: (fn) => lite.transaction((tx) => fn(wrap(tx))),
    close: () => lite.close(),
  };
}

export async function createDb(databaseUrl?: string): Promise<Db> {
  return databaseUrl ? postgres(databaseUrl) : memory();
}
