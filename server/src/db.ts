import pg from 'pg';
import type { Config } from './config.js';

/** One shared connection pool. Postgres connections are expensive to open, so requests borrow one and give it back. */
export function createPool(config: Pick<Config, 'databaseUrl' | 'databaseSsl' | 'databaseCaCert'>): pg.Pool {
  const ssl =
    config.databaseSsl === 'disable' ? false
    : config.databaseSsl === 'require' ? { rejectUnauthorized: false }
    : { rejectUnauthorized: true, ca: config.databaseCaCert };
  return new pg.Pool({ connectionString: config.databaseUrl, ssl, max: 10, idleTimeoutMillis: 30_000 });
}

/** Run `fn` inside a transaction: everything it does is saved together, or not at all if it throws. */
export async function withTransaction<T>(pool: pg.Pool, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
