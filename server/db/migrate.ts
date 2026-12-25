import type { Db, Queryable } from './index';
import { migrations } from './migrations';

const LOCK_ID = 727_100_001;

/**
 * Applies new migrations, then `after` (the seed), in one transaction. On Postgres a
 * transaction-level advisory lock makes instances that start together take turns; unlike a
 * session lock it also works through a transaction pooler.
 */
export async function migrate(db: Db, after?: (tx: Queryable) => Promise<void>): Promise<void> {
  await db.transaction(async (tx) => {
    if (db.kind === 'postgres') await tx.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID]);
    await tx.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await tx.query<{ id: number }>('SELECT id FROM schema_migrations')).map((r) => r.id));
    for (const [index, sql] of migrations.entries()) {
      const id = index + 1;
      if (done.has(id)) continue;
      await tx.exec(sql);
      await tx.query('INSERT INTO schema_migrations (id) VALUES ($1)', [id]);
    }
    await after?.(tx);
  });
}
