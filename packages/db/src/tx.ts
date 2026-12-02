import type { Pool, PoolClient, QueryResultRow } from 'pg';

/** Anything that can run a statement: the pool or a transaction's client. */
export type Queryable = Pick<PoolClient, 'query'> | Pool;

export const rows = async <T extends QueryResultRow>(
  db: Queryable,
  sql: string,
  params: readonly unknown[] = [],
): Promise<T[]> => (await db.query<T>(sql, [...params])).rows;

/**
 * For large statements that run all the time: under its name each connection parses and plans
 * it once instead of on every call.
 */
export const namedRows = async <T extends QueryResultRow>(
  db: Queryable,
  name: string,
  text: string,
  params: readonly unknown[],
): Promise<T[]> => (await db.query<T>({ name, text, values: [...params] })).rows;

const RETRYABLE = new Set(['40001', '40P01']);
const MAX_ATTEMPTS = 5;

export const pgErrorCode = (error: unknown): string | undefined =>
  typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined;

/**
 * Runs `work` in one transaction and repeats it after a serialization failure or deadlock,
 * so `work` must have no effects outside the database.
 */
export const withTx = async <T>(
  pool: Pool,
  work: (tx: PoolClient) => Promise<T>,
  isolation: 'read committed' | 'repeatable read' = 'read committed',
): Promise<T> => {
  for (let attempt = 1; ; attempt += 1) {
    const client = await pool.connect();
    let broken = false;
    try {
      await client.query(`BEGIN ISOLATION LEVEL ${isolation.toUpperCase()}`);
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {
        broken = true;
      });
      if (attempt >= MAX_ATTEMPTS || !RETRYABLE.has(pgErrorCode(error) ?? '')) throw error;
    } finally {
      client.release(broken);
    }
  }
};
