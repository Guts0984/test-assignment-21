import {
  createDb,
  createQueues,
  createRedis,
  type Db,
  type Queues,
  type RedisHandle,
} from '@app/db';
import {
  Global,
  Inject,
  Logger,
  Module,
  type DynamicModule,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Env } from '../config/env.schema';
import { createJobs } from './jobs';
import { DB, ENV, JOBS, QUERY_OBSERVER, QUEUES, REDIS } from './tokens';

export type InfraOptions = {
  readonly env: Env;
  /** Lets the tests count SQL statements. */
  readonly onQuery?: (sql: string) => void;
};

@Global()
@Module({})
export class InfraModule implements OnApplicationShutdown {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS) private readonly redis: RedisHandle,
    @Inject(QUEUES) private readonly queues: Queues,
  ) {}

  static forRoot({ env, onQuery }: InfraOptions): DynamicModule {
    const logger = new Logger('redis');
    return {
      module: InfraModule,
      providers: [
        { provide: ENV, useValue: env },
        { provide: QUERY_OBSERVER, useValue: onQuery },
        {
          provide: DB,
          useFactory: () =>
            createDb({
              connectionString: env.DATABASE_URL,
              max: env.DB_POOL_MAX,
              ...(onQuery ? { onQuery } : {}),
            }),
        },
        {
          provide: REDIS,
          useFactory: () =>
            createRedis({
              url: env.REDIS_URL,
              commandTimeoutMs: env.REDIS_COMMAND_TIMEOUT_MS,
              keyPrefix: env.REDIS_KEY_PREFIX,
              onError: (error) => {
                logger.warn(error instanceof Error ? error.message : 'command failed');
              },
            }),
        },
        {
          provide: QUEUES,
          useFactory: (redis: RedisHandle) => createQueues(redis, env.REDIS_KEY_PREFIX),
          inject: [REDIS],
        },
        { provide: JOBS, useFactory: createJobs, inject: [DB, QUEUES] },
      ],
      exports: [ENV, DB, REDIS, JOBS],
    };
  }

  async onApplicationShutdown() {
    await this.queues.close();
    this.redis.close();
    await this.db.close();
  }
}
