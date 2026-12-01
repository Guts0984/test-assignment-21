import { Redis } from 'ioredis';

export type RedisOptions = {
  readonly url: string;
  readonly commandTimeoutMs: number;
  readonly keyPrefix: string;
  readonly onError: (error: unknown) => void;
};

/**
 * Redis is only an accelerator, so every call goes through `attempt`: it fails fast while the
 * server is away and hands the caller `undefined` to take the slow path.
 */
export const createRedis = (options: RedisOptions) => {
  const client = new Redis(options.url, {
    commandTimeout: options.commandTimeoutMs,
    keyPrefix: `${options.keyPrefix}:`,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    // Commands of one event-loop turn share a round trip.
    enableAutoPipelining: true,
    retryStrategy: (times) => Math.min(times * 50, 500),
  });
  // BullMQ manages its own key names and rejects ioredis' keyPrefix, so it gets a sibling.
  const bull = new Redis(options.url, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: null,
    retryStrategy: (times) => Math.min(times * 50, 500),
  });
  // Connection errors are expected during an outage; failed commands are reported below.
  for (const connection of [client, bull]) {
    connection.on('error', () => {
      connection.emit('degraded');
    });
  }
  return {
    client,
    attempt: async <T>(work: (redis: Redis) => Promise<T>): Promise<T | undefined> => {
      if (client.status !== 'ready') return undefined;
      try {
        return await work(client);
      } catch (error) {
        options.onError(error);
        return undefined;
      }
    },
    ready: () =>
      new Promise<void>((resolve) => {
        if (client.status === 'ready') resolve();
        else {
          client.once('ready', () => {
            resolve();
          });
        }
      }),
    bull,
    close: () => {
      client.disconnect();
      bull.disconnect();
    },
  } as const;
};

export type RedisHandle = ReturnType<typeof createRedis>;
