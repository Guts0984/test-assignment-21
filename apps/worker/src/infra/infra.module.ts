import { createDb, createRedis, createStorage, type Db, type RedisHandle } from '@app/db';
import sharp from 'sharp';
import { restrictLoaders } from '../modules/photos/domain/decode';
import {
  Global,
  Inject,
  Module,
  type DynamicModule,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Env } from '../config/env.schema';
import { DB, ENV, REDIS, STORAGE } from './tokens';

@Global()
@Module({})
export class InfraModule implements OnApplicationShutdown {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS) private readonly redis: RedisHandle,
  ) {}

  static forRoot(env: Env): DynamicModule {
    // Bounded memory: no operation cache, few threads, only the allowed decoders.
    sharp.cache(false);
    sharp.concurrency(env.SHARP_CONCURRENCY);
    restrictLoaders();
    return {
      module: InfraModule,
      providers: [
        { provide: ENV, useValue: env },
        {
          provide: DB,
          useFactory: () =>
            createDb({
              connectionString: env.DATABASE_URL,
              max: env.DB_POOL_MAX,
              // A job's effects and the mark that it is done reach the disk in that order, so a
              // crash of Postgres loses the mark too and the job runs again.
              relaxedCommit: true,
            }),
        },
        {
          provide: REDIS,
          useFactory: () =>
            createRedis({
              url: env.REDIS_URL,
              commandTimeoutMs: env.REDIS_COMMAND_TIMEOUT_MS,
              keyPrefix: env.REDIS_KEY_PREFIX,
              onError: () => {
                // The reconciler covers every use of Redis in the worker.
              },
            }),
        },
        {
          provide: STORAGE,
          useFactory: () =>
            createStorage({
              endpoint: env.MINIO_ENDPOINT,
              bucket: env.MINIO_BUCKET,
              accessKey: env.MINIO_ROOT_USER,
              secretKey: env.MINIO_ROOT_PASSWORD,
            }),
        },
      ],
      exports: [ENV, DB, REDIS, STORAGE],
    };
  }

  // Nest shuts modules down in reverse order of dependency, so the consumers stop first.
  async onApplicationShutdown() {
    this.redis.close();
    await this.db.close();
  }
}
