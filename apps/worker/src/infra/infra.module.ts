import { createDb, createRedis, type Db, type RedisHandle } from '@app/db';
import {
  Global,
  Inject,
  Module,
  type DynamicModule,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Env } from '../config/env.schema';
import { DB, ENV, REDIS } from './tokens';

@Global()
@Module({})
export class InfraModule implements OnApplicationShutdown {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS) private readonly redis: RedisHandle,
  ) {}

  static forRoot(env: Env): DynamicModule {
    return {
      module: InfraModule,
      providers: [
        { provide: ENV, useValue: env },
        {
          provide: DB,
          useFactory: () => createDb({ connectionString: env.DATABASE_URL, max: env.DB_POOL_MAX }),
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
      ],
      exports: [ENV, DB, REDIS],
    };
  }

  // Nest shuts modules down in reverse order of dependency, so the consumers stop first.
  async onApplicationShutdown() {
    this.redis.close();
    await this.db.close();
  }
}
