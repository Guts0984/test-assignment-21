import { rows } from '@app/db';
import type { Context } from './context';
import { pause } from './load/drivers';
import { send } from './load/http';

const DRAIN_MS = 120_000;

const healthy = async (context: Context): Promise<void> => {
  const deadline = Date.now() + 60_000;
  for (let good = 0; good < 12;) {
    const reply = await send({ port: context.port, method: 'GET', path: '/api/health', token: '' });
    good = reply.status === 200 ? good + 1 : 0;
    if (Date.now() > deadline) throw new Error('the API did not come back');
    await pause(250);
  }
};

const openJobs = async (context: Context) => {
  const [row] = await rows<{ n: number }>(
    context.db.pool,
    'SELECT count(*)::int AS n FROM outbox WHERE done_at IS NULL AND failed_at IS NULL',
  );
  return row?.n ?? 0;
};

/**
 * Each process is measured on a quiet stack. An overloaded one keeps working on requests the
 * load generator has long given up on, so the API copies are restarted, their queries ended,
 * and the workers given time to finish. Work they cannot finish is dropped, and reported.
 */
export const settle = async (context: Context): Promise<void> => {
  await context.stack.docker('restart', ...(await context.stack.containers('api')));
  await context.db.pool.query(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
     WHERE datname = current_database() AND state = 'active' AND pid <> pg_backend_pid()
       AND query_start < clock_timestamp() - interval '2 seconds'`,
  );
  await healthy(context);
  const deadline = Date.now() + DRAIN_MS;
  while ((await openJobs(context)) > 0 && Date.now() < deadline) await pause(500);
  const dropped = await context.db.pool.query(
    'UPDATE outbox SET done_at = clock_timestamp() WHERE done_at IS NULL AND failed_at IS NULL',
  );
  if (dropped.rowCount) context.log(`  settle: dropped ${dropped.rowCount} unfinished jobs`);
};
