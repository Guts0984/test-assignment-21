import { z } from 'zod';

const schema = z.object({
  BENCH_PROJECT: z.string().default('feed-bench'),
  BENCH_PORT: z.coerce.number().int().default(8090),
  /** Logical CPUs the application stack may use. */
  BENCH_CPUS: z.coerce.number().int().min(1).default(4),
  POSTGRES_USER: z.string(),
  POSTGRES_DB: z.string(),
  POSTGRES_PASSWORD: z.string(),
  MINIO_BUCKET: z.string(),
  MINIO_ROOT_USER: z.string(),
  MINIO_ROOT_PASSWORD: z.string(),
  JWT_ACCESS_SECRET: z.string(),
});

export const readEnv = () => Object.freeze(schema.parse(process.env));
export type BenchEnv = ReturnType<typeof readEnv>;
