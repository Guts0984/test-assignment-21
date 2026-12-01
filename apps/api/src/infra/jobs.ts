import { enqueue, withTx, type Db, type JobRef, type Queues } from '@app/db';
import type { JobKind } from '@app/shared';
import type { PoolClient } from 'pg';

export type Emit = <K extends JobKind>(
  kind: K,
  payload: Parameters<typeof enqueue<K>>[2],
  dedupeKey?: string,
) => Promise<void>;

/**
 * A transaction that may leave jobs behind. They are rows of the outbox, committed with the
 * change; after the commit they are announced to the queue, which is only a shortcut.
 */
export const createJobs = (db: Db, queues: Queues) => ({
  transaction: async <T>(work: (tx: PoolClient, emit: Emit) => Promise<T>): Promise<T> => {
    let written: JobRef[] = [];
    const result = await withTx(db.pool, (tx) => {
      // A repeated attempt starts over: what the rolled-back one wrote is gone.
      written = [];
      return work(tx, async (kind, payload, dedupeKey) => {
        const job = await enqueue(tx, kind, payload, dedupeKey);
        if (job) written.push(job);
      });
    });
    // Not awaited: the response must not wait for Redis.
    void queues.announce(written);
    return result;
  },
});

export type Jobs = ReturnType<typeof createJobs>;
