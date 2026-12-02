import {
  bullPrefix,
  createQueues,
  foldCounterDeltas,
  purgeDone,
  reconcileCounters,
  takeDue,
  type Db,
  type RedisHandle,
  type Storage,
} from '@app/db';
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
import { DB, ENV, REDIS, STORAGE } from '../../infra/tokens';
import { exportArchive } from '../exports/handlers';
import { photo } from '../photos/handlers';
import { createEmitter } from '../realtime/emitter';
import { sweepNotifications } from '../realtime/notification-sweeper';
import { failAbandoned, removeExpired } from '../sweepers/sweepers';
import { every, type Loop } from '../../infra/loop';
import { backfill, fanout } from '../fanout/handlers';
import { cleanupFeed, purgePost } from '../cleanup/handlers';
import { notify } from '../notifications/handlers';
import { createDirectRunner } from './direct';
import { createRunner } from './runner';

const DISPATCH_BATCH = 500;
const DONE_RETENTION_SEC = 3600;
/** The limit counts at the receiver: a message delayed on its way must not land on the next one. */
const DELIVERY_MARGIN_MS = 200;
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
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}

  onApplicationBootstrap() {
    const { env, db, storage } = this;
    const emit = createEmitter(this.redis, env.REDIS_KEY_PREFIX);
    const run = createRunner({
      db,
      leaseSec: env.OUTBOX_LEASE_SEC,
      maxAttempts: env.OUTBOX_MAX_ATTEMPTS,
      onError: (message) => {
        this.logger.warn(message);
      },
      handlers: {
        fanout: fanout(db, env.FANOUT_CHUNK, emit),
        backfill: backfill(db),
        cleanupFeed: cleanupFeed(db),
        purgePost: purgePost({ db, storage, emit }),
        notify: notify(db),
        photo: photo({
          db,
          storage,
          emit,
          maxPixels: env.UPLOAD_MAX_PIXELS,
          maxUnshrinkablePixels: env.PHOTO_UNSHRINKABLE_MAX_PIXELS,
          maxHeicPixels: env.PHOTO_HEIC_MAX_PIXELS,
          concurrency: env.PHOTO_CONCURRENCY,
        }),
        export: exportArchive({
          db,
          storage,
          emit,
          retentionHours: env.EXPORT_RETENTION_HOURS,
        }),
      },
    });
    const concurrency: Readonly<Record<QueueName, number>> = {
      fanout: env.FANOUT_CONCURRENCY,
      feed: 4,
      notify: 8,
      photos: env.PHOTO_CONCURRENCY,
      exports: env.EXPORT_CONCURRENCY,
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
      const redisUp = this.redis.healthy();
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
      every(PURGE_EVERY_MS, removeExpired(db, storage), report),
      every(env.COUNTER_ROLLUP_MS, () => foldCounterDeltas(db.pool), report),
      every(
        env.COUNTER_RECONCILE_SEC * 1000,
        async () => {
          const wrong = await reconcileCounters(db.pool);
          if (wrong.length > 0) this.logger.warn(`corrected ${wrong.length} counters`);
        },
        report,
      ),
      every(env.OUTBOX_LEASE_SEC * 1000, failAbandoned(db), report),
      // Ticks faster than the interval so a pending message leaves soon after it may.
      every(
        Math.ceil(env.NOTIFY_MIN_INTERVAL_MS / 5),
        sweepNotifications(db, emit, env.NOTIFY_MIN_INTERVAL_MS + DELIVERY_MARGIN_MS),
        report,
      ),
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
