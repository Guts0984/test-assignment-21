import { createDb, type Db } from '@app/db';
import {
  Global,
  Inject,
  Logger,
  Module,
  type DynamicModule,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Env } from '../config/env.schema';
import { createRedis, type RedisHandle } from './redis';
import { DB, ENV, QUERY_OBSERVER, REDIS } from './tokens';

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
      ],
      exports: [ENV, DB, REDIS],
    };
  }

  async onApplicationShutdown() {
    this.redis.close();
    await this.db.close();
  }
}
