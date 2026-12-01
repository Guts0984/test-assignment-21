import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65535);
const int = (fallback: number, min = 1) => z.coerce.number().int().min(min).default(fallback);

/** Every rate limit: at most `<NAME>_MAX` actions per `<NAME>_WINDOW_SEC`. */
const limits = {
  RL_LOGIN_IP_MAX: int(30),
  RL_LOGIN_IP_WINDOW_SEC: int(60),
  RL_LOGIN_IP_EMAIL_MAX: int(5),
  RL_LOGIN_IP_EMAIL_WINDOW_SEC: int(60),
  RL_REGISTER_IP_MAX: int(10),
  RL_REGISTER_IP_WINDOW_SEC: int(60),
  RL_FOLLOWS_MAX: int(60),
  RL_FOLLOWS_WINDOW_SEC: int(60),
  RL_POSTS_MAX: int(10),
  RL_POSTS_WINDOW_SEC: int(60),
  RL_LIKES_MAX: int(120),
  RL_LIKES_WINDOW_SEC: int(60),
  RL_COMMENTS_MAX: int(30),
  RL_COMMENTS_WINDOW_SEC: int(60),
  RL_SEARCH_MAX: int(120),
  RL_SEARCH_WINDOW_SEC: int(60),
  RL_UPLOADS_MAX: int(30),
  RL_UPLOADS_WINDOW_SEC: int(60),
  RL_EXPORTS_MAX: int(3),
  RL_EXPORTS_WINDOW_SEC: int(3600),
};

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error']).default('info'),
  API_PORT: port.default(3000),
  PUBLIC_ORIGIN: z.url().default('http://localhost:8080'),
  /** The only network whose X-Forwarded-For is believed. */
  EDGE_SUBNET: z.union([z.cidrv4(), z.cidrv6()]).default('172.31.250.0/24'),
  DATABASE_URL: z.url(),
  DB_POOL_MAX: int(10),
  DB_STATEMENT_TIMEOUT_MS: int(10_000),
  REDIS_URL: z.url().default('redis://redis:6379'),
  REDIS_COMMAND_TIMEOUT_MS: int(500),
  REDIS_KEY_PREFIX: z.string().min(1).default('feed'),
  MINIO_ENDPOINT: z.url().default('http://minio:9000'),
  MINIO_BUCKET: z.string().min(3).default('feed'),
  MINIO_ROOT_USER: z.string().min(3),
  MINIO_ROOT_PASSWORD: z.string().min(8),
  JWT_ACCESS_SECRET: z.string().min(32),
  REFRESH_TOKEN_PEPPER: z.string().min(32),
  ACCESS_TTL_SEC: int(900),
  REFRESH_TTL_DAYS: int(30),
  COOKIE_SECURE: z.stringbool().default(false),
  ARGON2_MEMORY_KIB: int(19456, 8192),
  ARGON2_TIME: int(2, 2),
  /** Largest accepted photo. */
  UPLOAD_MAX_BYTES: int(10_485_760),
  /** `true` behind nginx: the proxy moves file bytes, the API only authorizes. */
  MEDIA_ACCEL: z.stringbool().default(false),
  EXPORT_LINK_SECRET: z.string().min(32),
  EXPORT_LINK_TTL_SEC: int(300),
  /** Likes arriving within this window are committed together. */
  LIKE_BATCH_MS: int(8, 0),
  ...limits,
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
