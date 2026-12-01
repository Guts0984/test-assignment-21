import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65535);

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error']).default('info'),
  API_PORT: port.default(3000),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url().default('redis://redis:6379'),
  MINIO_ENDPOINT: z.url().default('http://minio:9000'),
  MINIO_BUCKET: z.string().min(3).default('feed'),
  MINIO_ROOT_USER: z.string().min(3),
  MINIO_ROOT_PASSWORD: z.string().min(8),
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
