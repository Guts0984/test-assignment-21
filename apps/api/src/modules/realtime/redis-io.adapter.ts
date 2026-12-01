import { socketAdapterKey, SOCKET_PATH } from '@app/shared';
import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import type { Server, ServerOptions } from 'socket.io';
import type { Env } from '../../config/env.schema';
import { originAllowed } from '../../common/http/origin';

const MAX_WAITING = 500;

const ADAPTER_COMMANDS = [
  'publish',
  'subscribe',
  'psubscribe',
  'unsubscribe',
  'punsubscribe',
] as const;

/**
 * The adapter never looks at the result of its commands, so one failing while Redis is away or
 * closing would be an unhandled rejection. Local sockets still get every message.
 */
const tolerant = (redis: Redis): Redis => {
  // Against a hung server nothing is ever answered, so sent commands pile up in ioredis. Past
  // this many waiting, further messages are dropped; clients are told to poll anyway.
  let waiting = 0;
  for (const name of ADAPTER_COMMANDS) {
    const send = redis[name].bind(redis) as (...args: unknown[]) => Promise<unknown>;
    Object.assign(redis, {
      [name]: (...args: unknown[]) => {
        if (waiting >= MAX_WAITING) return Promise.resolve(0);
        waiting += 1;
        return send(...args)
          .catch(() => 0)
          .finally(() => {
            waiting -= 1;
          });
      },
    });
  }
  redis.on('error', () => {
    // The gateway tells clients that realtime is degraded.
  });
  return redis;
};

export class RedisIoAdapter extends IoAdapter {
  private readonly connections: Redis[] = [];

  constructor(
    app: INestApplicationContext,
    private readonly env: Env,
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const connect = () => {
      const redis = new Redis(this.env.REDIS_URL, {
        maxRetriesPerRequest: null,
        enableAutoPipelining: true,
        retryStrategy: (times) => Math.min(times * 50, 500),
      });
      this.connections.push(redis);
      return tolerant(redis);
    };
    const settings: Partial<ServerOptions> = {
      ...options,
      path: SOCKET_PATH,
      // No long polling, so any copy behind the proxy can take any connection.
      transports: ['websocket'],
      serveClient: false,
      maxHttpBufferSize: 1024,
      allowRequest: (request, decide) => {
        const { origin, host } = request.headers;
        decide(null, originAllowed(origin, host, this.env.PUBLIC_ORIGIN));
      },
    };
    const server = super.createIOServer(port, settings) as Server;
    server.adapter(
      createAdapter(connect(), connect(), {
        key: socketAdapterKey(this.env.REDIS_KEY_PREFIX),
        // Requests between copies are not used, so nothing waits for an answer.
        publishOnSpecificResponseChannel: true,
      }),
    );
    return server;
  }

  override async close(server: Server): Promise<void> {
    await super.close(server);
    for (const redis of this.connections.splice(0)) redis.disconnect();
  }
}
