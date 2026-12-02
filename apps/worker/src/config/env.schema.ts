import { z } from 'zod';

const int = (fallback: number, min = 1) => z.coerce.number().int().min(min).default(fallback);

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error']).default('info'),
  DATABASE_URL: z.url(),
  DB_POOL_MAX: int(10),
  REDIS_URL: z.url().default('redis://redis:6379'),
  REDIS_COMMAND_TIMEOUT_MS: int(500),
  REDIS_KEY_PREFIX: z.string().min(1).default('feed'),
  MINIO_ENDPOINT: z.url().default('http://minio:9000'),
  MINIO_BUCKET: z.string().min(3).default('feed'),
  MINIO_ROOT_USER: z.string().min(3),
  MINIO_ROOT_PASSWORD: z.string().min(8),
  /** How often the reconciler looks for work the queue has not delivered. */
  OUTBOX_POLL_MS: int(500),
  /** An open job nobody claimed for this long is announced again. */
  OUTBOX_REDISPATCH_MS: int(3000),
  /** A running job silent for this long is taken over: its worker is presumed dead. */
  OUTBOX_LEASE_SEC: int(10),
  OUTBOX_MAX_ATTEMPTS: int(10),
  FANOUT_CHUNK: int(5000),
  FANOUT_CONCURRENCY: int(4),
  /** Decompression-bomb limit, checked from the header before decoding. */
  UPLOAD_MAX_PIXELS: int(50_000_000),
  /** Lower limit for HEIC, PNG and progressive JPEG, which cannot be shrunk while read. */
  PHOTO_UNSHRINKABLE_MAX_PIXELS: int(12_500_000),
  PHOTO_HEIC_MAX_PIXELS: int(25_000_000),
  PHOTO_CONCURRENCY: int(3),
  SHARP_CONCURRENCY: int(1),
  EXPORT_CONCURRENCY: int(1),
  /** How often pending like deltas are folded into the post counters. */
  COUNTER_ROLLUP_MS: int(500),
  /** How often all counters are recounted from the tables as a safety net. */
  COUNTER_RECONCILE_SEC: int(600),
  EXPORT_RETENTION_HOURS: int(24),
  /** One person gets at most one notification message per this interval. */
  NOTIFY_MIN_INTERVAL_MS: int(1000, 100),
});

export type Env = Readonly<z.infer<typeof envSchema>>;

export const parseEnv = (source: Readonly<Record<string, string | undefined>>) => {
  const parsed = envSchema.safeParse(source);
  return parsed.success
    ? { ok: true as const, env: Object.freeze(parsed.data) }
    : {
        ok: false as const,
        // Names and reasons only: values may be secrets.
        problems: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      };
};
