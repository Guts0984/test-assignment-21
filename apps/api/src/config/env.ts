import { parseEnv } from './env.schema';

const load = () => {
  const result = parseEnv(process.env);
  if (result.ok) return result.env;
  process.stderr.write(`Invalid environment:\n  ${result.problems.join('\n  ')}\n`);
  return process.exit(1);
};

export const env = load();
