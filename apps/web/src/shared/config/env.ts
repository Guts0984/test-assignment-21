import { z } from 'zod';

/** Server-side only. The browser needs no configuration: everything is same-origin. */
const schema = z.object({
  API_INTERNAL_URL: z.url().default('http://nginx:8080'),
});

export const serverEnv = () => Object.freeze(schema.parse(process.env));
