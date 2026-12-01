import { claim, complete, heartbeat, release, type Db } from '@app/db';
import { JOB_SCHEMAS, type JobKind, type JobPayload } from '@app/shared';
import type { Progress } from '../fanout/handlers';

export type Handlers = {
  readonly [K in JobKind]: (payload: JobPayload<K>, progress: Progress) => Promise<void>;
};

export type RunnerOptions = {
  readonly db: Db;
  readonly handlers: Handlers;
  readonly leaseSec: number;
  readonly maxAttempts: number;
  readonly onError: (message: string) => void;
};

class LeaseLost extends Error {}

/**
 * Runs one outbox row, wherever the call came from: the queue or the reconciler. The lease in
 * Postgres lets only one run work on a row at a time.
 */
export const createRunner = ({ db, handlers, leaseSec, maxAttempts, onError }: RunnerOptions) => {
  return async (id: string): Promise<void> => {
    const job = await claim(db.pool, id, leaseSec, maxAttempts);
    if (!job) return;
    const progress: Progress = async (saved) => {
      if (!(await heartbeat(db.pool, job, leaseSec, saved))) throw new LeaseLost();
    };
    // Keeps the lease through a single slow statement as well.
    const beat = setInterval(
      () => {
        void heartbeat(db.pool, job, leaseSec).catch(() => undefined);
      },
      (leaseSec * 1000) / 3,
    );
    try {
      const payload = JOB_SCHEMAS[job.kind].parse(job.payload);
      // The schema of `kind` produced the payload, so it fits the handler of `kind`.
      const handle = handlers[job.kind] as (p: unknown, progress: Progress) => Promise<void>;
      await handle(payload, progress);
      await complete(db.pool, job);
    } catch (error) {
      if (error instanceof LeaseLost) return;
      const reason = error instanceof Error ? error.message : 'unknown error';
      onError(`job ${job.id} (${job.kind}) attempt ${job.attempts}: ${reason}`);
      await release(db.pool, job, reason, maxAttempts);
    } finally {
      clearInterval(beat);
    }
  };
};
