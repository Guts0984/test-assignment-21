import { bullPrefix, createQueues, purgeDone, takeDue, type Db, type RedisHandle } from '@app/db';
import { QUEUE_NAMES, type QueueName } from '@app/shared';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { Env } from '../../config/env.schema';
import { DB, ENV, REDIS } from '../../infra/tokens';
import { every, type Loop } from '../../infra/loop';
import { backfill, fanout } from '../fanout/handlers';
import { cleanupFeed, purgePost } from '../cleanup/handlers';
import { notify } from '../notifications/handlers';
import { createDirectRunner } from './direct';
import { createRunner } from './runner';

const DISPATCH_BATCH = 500;
const DONE_RETENTION_SEC = 3600;
const PURGE_EVERY_MS = 60_000;

/**
 * Consumes the queues and, beside them, reconciles the outbox: whatever the queue lost or
 * cannot take is announced again, or run right here while Redis is away.
 */
@Injectable()
export class OutboxService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('outbox');
  private workers: Worker[] = [];
  private connection: Redis | undefined;
  private loops: Loop[] = [];
  private stop: () => Promise<void> = () => Promise.resolve();

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS) private readonly redis: RedisHandle,
  ) {}

  onApplicationBootstrap() {
    const { env, db } = this;
    const run = createRunner({
      db,
      leaseSec: env.OUTBOX_LEASE_SEC,
      maxAttempts: env.OUTBOX_MAX_ATTEMPTS,
      onError: (message) => {
        this.logger.warn(message);
      },
      handlers: {
        fanout: fanout(db, env.FANOUT_CHUNK),
        backfill: backfill(db),
        cleanupFeed: cleanupFeed(db),
        purgePost: purgePost(db),
        notify: notify(db),
      },
    });
    const concurrency: Readonly<Record<QueueName, number>> = {
      fanout: env.FANOUT_CONCURRENCY,
      feed: 4,
      notify: 8,
    };
    this.connection = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      retryStrategy: (times) => Math.min(times * 50, 500),
    });
    this.connection.on('error', () => {
      // Expected during an outage; the reconciler takes over.
    });
    this.workers = QUEUE_NAMES.map((name) => {
      const worker = new Worker<{ outboxId: string }>(name, (job) => run(job.data.outboxId), {
        connection: this.connection as Redis,
        prefix: bullPrefix(env.REDIS_KEY_PREFIX),
        concurrency: concurrency[name],
      });
      worker.on('error', () => {
        // Same as above.
      });
      return worker;
    });

    const queues = createQueues(this.redis, env.REDIS_KEY_PREFIX);
    const direct = createDirectRunner(run, env.FANOUT_CONCURRENCY);
    const reconcile = async () => {
      const redisUp = this.redis.bull.status === 'ready';
      const limit = redisUp ? DISPATCH_BATCH : direct.room();
      if (limit === 0) return;
      const due = await takeDue(db.pool, env.OUTBOX_REDISPATCH_MS, limit);
      if (!(await queues.announce(due))) direct.submit(due.map((job) => job.id));
    };
    const report = (error: unknown) => {
      this.logger.warn(error instanceof Error ? error.message : 'reconciler failed');
    };
    this.loops = [
      every(env.OUTBOX_POLL_MS, reconcile, report),
      every(PURGE_EVERY_MS, () => purgeDone(db.pool, DONE_RETENTION_SEC), report),
    ];
    this.stop = async () => {
      await direct.drain();
      await queues.close();
    };
  }

  async onApplicationShutdown() {
    await Promise.all(this.loops.map((loop) => loop.stop()));
    // `true`: do not wait for Redis when it is away.
    const force = this.connection?.status !== 'ready';
    await Promise.all(this.workers.map((worker) => worker.close(force)));
    await this.stop();
    this.connection?.disconnect();
  }
}
