import { QUEUE_FOR, QUEUE_NAMES, type QueueName } from '@app/shared';
import { Queue } from 'bullmq';
import type { RedisHandle } from '../redis';
import type { JobRef } from './outbox';

const ADD_TIMEOUT_MS = 500;
const MAX_WAITING_ADDS = 100;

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
  // BullMQ keeps a command for a hung server waiting for ever, so the number waiting is bounded.
  let waiting = 0;
  const settle = () => {
    waiting -= 1;
  };
  return {
    /** `false`: Redis did not take the jobs. */
    announce: async (jobs: readonly JobRef[]): Promise<boolean> => {
      if (jobs.length === 0) return true;
      if (waiting >= MAX_WAITING_ADDS || !redis.healthy()) return false;
      const byQueue = Map.groupBy(jobs, (job) => QUEUE_FOR[job.kind]);
      const added = await redis.guard(async () => {
        waiting += 1;
        const adding = Promise.all(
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
        );
        // Cleared by the add itself, not by the timeout: a hung add is still held by BullMQ.
        adding.then(settle, settle);
        await within(adding, ADD_TIMEOUT_MS);
        return true;
      });
      // `undefined`: the breaker refused or the add failed; the caller keeps the rows for later.
      return added === true;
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
