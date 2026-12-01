import { Redis } from 'ioredis';
import { createBreaker } from './breaker';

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
const BREAKER_OPEN_MS = 1_000;
const BREAKER_FAILURE_LIMIT = 5;

const isTimeout = (error: unknown): boolean =>
  error instanceof Error && /timed? ?out/i.test(error.message);

export const createRedis = (options: RedisOptions) => {
  const breaker = createBreaker({ openMs: BREAKER_OPEN_MS, failureLimit: BREAKER_FAILURE_LIMIT });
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
  /**
   * A hung server accepts commands and never answers, so the connection still says 'ready'.
   * The breaker makes only one request per period pay the timeout; the rest skip Redis.
   */
  const guard = async <T>(work: () => Promise<T>): Promise<T | undefined> => {
    const ticket = breaker.enter();
    if (ticket === undefined) return undefined;
    try {
      const result = await work();
      breaker.succeed(ticket);
      return result;
    } catch (error) {
      breaker.fail(ticket, isTimeout(error));
      options.onError(error);
      return undefined;
    }
  };
  const attempt = <T>(work: (redis: Redis) => Promise<T>): Promise<T | undefined> =>
    client.status === 'ready' ? guard(() => work(client)) : Promise.resolve(undefined);
  // Nothing else sends a command once the breaker is open, so without a probe a quiet process
  // would never notice that Redis is back.
  const probe = setInterval(() => {
    if (breaker.isOpen()) void attempt((redis) => redis.ping());
  }, BREAKER_OPEN_MS);
  probe.unref();
  return {
    client,
    attempt,
    guard,
    /** The connections are up and the server has not recently failed to answer. */
    healthy: () => client.status === 'ready' && bull.status === 'ready' && !breaker.isOpen(),
    /** Realtime cannot be relied on: clients should poll. */
    degraded: () => client.status !== 'ready' || breaker.isOpen(),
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
      clearInterval(probe);
      client.disconnect();
      bull.disconnect();
    },
  } as const;
};

export type RedisHandle = ReturnType<typeof createRedis>;
