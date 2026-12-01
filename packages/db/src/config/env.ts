import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.url(),
  SEED_ENABLED: z.stringbool().default(true),
  SEED_PASSWORD: z.string().min(8),
  ARGON2_MEMORY_KIB: z.coerce.number().int().min(8192).default(19456),
  ARGON2_TIME: z.coerce.number().int().min(2).default(2),
});

const load = () => {
  const parsed = schema.safeParse(process.env);
  if (parsed.success) return Object.freeze(parsed.data);
  const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
  process.stderr.write(`Invalid environment:\n  ${problems.join('\n  ')}\n`);
  return process.exit(1);
};

export const env = load();
