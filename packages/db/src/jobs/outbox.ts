import type { JobKind, JobPayload } from '@app/shared';
import { randomUUID } from 'node:crypto';
import { rows, type Queryable } from '../tx';

/** What a queue needs to know about a row; the payload stays in Postgres. */
export type JobRef = { readonly id: string; readonly kind: JobKind; readonly attempts: number };

export type ClaimedJob = JobRef & { readonly payload: unknown };

/**
 * Writes a job in the same transaction as the change that causes it, so one never exists
 * without the other. `dedupeKey` makes a second write of the same job a no-op.
 */
export const enqueue = async <K extends JobKind>(
  tx: Queryable,
  kind: K,
  payload: Omit<JobPayload<K>, 'after'> & { readonly after?: number },
  dedupeKey: string = randomUUID(),
): Promise<JobRef | undefined> => {
  const [row] = await rows<{ id: string }>(
    tx,
    `INSERT INTO outbox (kind, dedupe_key, payload) VALUES ($1, $2, $3)
     ON CONFLICT (dedupe_key) DO NOTHING RETURNING id::text`,
    [kind, `${kind}:${dedupeKey}`, JSON.stringify(payload)],
  );
  return row ? { id: row.id, kind, attempts: 0 } : undefined;
};

const OPEN = `done_at IS NULL AND failed_at IS NULL AND available_at <= clock_timestamp()
  AND (lease_until IS NULL OR lease_until < clock_timestamp())`;

/**
 * Takes the job for `leaseSec`. `undefined`: done, running elsewhere, or not due. A job that has
 * used up its attempts without ever reporting a failure took its process down each time, so it
 * is given up here.
 */
export const claim = async (
  db: Queryable,
  id: string,
  leaseSec: number,
  maxAttempts = Number.MAX_SAFE_INTEGER,
): Promise<ClaimedJob | undefined> => {
  const [row] = await rows<ClaimedJob & { exhausted: boolean }>(
    db,
    `UPDATE outbox SET
       attempts = CASE WHEN attempts >= $3::bigint THEN attempts ELSE attempts + 1 END,
       lease_until = CASE WHEN attempts < $3::bigint
                          THEN clock_timestamp() + make_interval(secs => $2) END,
       failed_at = CASE WHEN attempts >= $3::bigint THEN clock_timestamp() END,
       last_error = CASE WHEN attempts >= $3::bigint
                         THEN coalesce(last_error, 'the worker died while running this job')
                         ELSE last_error END
     WHERE id = $1 AND ${OPEN}
     RETURNING id::text, kind, attempts, payload, failed_at IS NOT NULL AS exhausted`,
    [id, leaseSec, maxAttempts],
  );
  if (!row || row.exhausted) return undefined;
  const { id: jobId, kind, attempts, payload } = row;
  return { id: jobId, kind, attempts, payload };
};

/** Extends the lease. `false`: somebody else owns the job now and this run must stop. */
export const heartbeat = async (
  db: Queryable,
  job: JobRef,
  leaseSec: number,
  progress: Record<string, unknown> = {},
): Promise<boolean> =>
  (
    await rows(
      db,
      `UPDATE outbox SET lease_until = clock_timestamp() + make_interval(secs => $3),
         payload = payload || $4::jsonb
       WHERE id = $1 AND attempts = $2 AND done_at IS NULL RETURNING 1`,
      [job.id, job.attempts, leaseSec, JSON.stringify(progress)],
    )
  ).length > 0;

export const complete = async (db: Queryable, job: JobRef): Promise<void> => {
  await db.query(
    `UPDATE outbox SET done_at = clock_timestamp(), lease_until = NULL
     WHERE id = $1 AND attempts = $2`,
    [job.id, job.attempts],
  );
};

/** Schedules a retry with exponential backoff, or gives up after the last attempt. */
export const release = async (
  db: Queryable,
  job: JobRef,
  reason: string,
  maxAttempts: number,
): Promise<void> => {
  const backoffSec = Math.min(2 ** (job.attempts - 1), 300);
  await db.query(
    `UPDATE outbox SET lease_until = NULL, dispatched_at = NULL, last_error = $3,
       available_at = clock_timestamp() + make_interval(secs => $4),
       failed_at = CASE WHEN attempts >= $5 THEN clock_timestamp() END
     WHERE id = $1 AND attempts = $2`,
    [job.id, job.attempts, reason.slice(0, 500), backoffSec, maxAttempts],
  );
};

/**
 * Open jobs nobody has been told about lately. This is how work survives a lost queue
 * (FLUSHALL, restart) and a worker killed in the middle of a job.
 */
export const takeDue = (db: Queryable, redispatchMs: number, limit: number): Promise<JobRef[]> =>
  rows<JobRef>(
    db,
    `UPDATE outbox SET dispatched_at = clock_timestamp()
     WHERE id IN (
       SELECT id FROM outbox
       WHERE ${OPEN}
         AND (dispatched_at IS NULL
              OR dispatched_at < clock_timestamp() - make_interval(secs => $1::float / 1000))
       ORDER BY available_at, id
       LIMIT $2
       FOR UPDATE SKIP LOCKED)
     RETURNING id::text, kind, attempts`,
    [redispatchMs, limit],
  );

export const purgeDone = async (db: Queryable, olderThanSec: number): Promise<void> => {
  await db.query(
    `DELETE FROM outbox WHERE id IN (
       SELECT id FROM outbox
       WHERE done_at < clock_timestamp() - make_interval(secs => $1) LIMIT 5000)`,
    [olderThanSec],
  );
};
