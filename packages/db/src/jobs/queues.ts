import { QUEUE_FOR, QUEUE_NAMES, type QueueName } from '@app/shared';
import { Queue } from 'bullmq';
import type { RedisHandle } from '../redis';
import type { JobRef } from './outbox';

const ADD_TIMEOUT_MS = 500;

export const bullPrefix = (keyPrefix: string): string => `${keyPrefix}:bull`;

/** The same row and attempt give the same job id, so announcing it twice queues it once. */
const jobId = (job: JobRef) => `o-${job.id}-${job.attempts}`;

const within = <T>(work: Promise<T>, ms: number): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('queue timeout'));
    }, ms);
    work.then(resolve, reject).finally(() => {
      clearTimeout(timer);
    });
  });

/**
 * The fast path from the outbox to the workers. It may fail at any time: the row stays open
 * and the reconciler delivers it later.
 */
export const createQueues = (redis: RedisHandle, keyPrefix: string) => {
  let queues: ReadonlyMap<QueueName, Queue> | undefined;
  const open = () =>
    (queues ??= new Map(
      QUEUE_NAMES.map((name) => {
        const queue = new Queue(name, { connection: redis.bull, prefix: bullPrefix(keyPrefix) });
        queue.on('error', () => {
          // Reported by the Redis handle; BullMQ would otherwise print every reconnect.
        });
        return [name, queue] as const;
      }),
    ));
  return {
    /** `false`: Redis did not take the jobs. */
    announce: async (jobs: readonly JobRef[]): Promise<boolean> => {
      if (jobs.length === 0) return true;
      if (redis.bull.status !== 'ready') return false;
      const byQueue = Map.groupBy(jobs, (job) => QUEUE_FOR[job.kind]);
      try {
        await within(
          Promise.all(
            Array.from(byQueue, async ([name, list]) => {
              await open()
                .get(name)
                ?.addBulk(
                  list.map((job) => ({
                    name: job.kind,
                    data: { outboxId: job.id },
                    opts: { jobId: jobId(job), removeOnComplete: true, removeOnFail: true },
                  })),
                );
            }),
          ),
          ADD_TIMEOUT_MS,
        );
        return true;
      } catch {
        // Same as an unreachable Redis: the caller keeps the rows for later.
        return false;
      }
    },
    close: async () => {
      await Promise.all(
        [...(queues?.values() ?? [])].map((queue) =>
          within(queue.close(), ADD_TIMEOUT_MS).catch(() => undefined),
        ),
      );
    },
  } as const;
};

export type Queues = ReturnType<typeof createQueues>;
