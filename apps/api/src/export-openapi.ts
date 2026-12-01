import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { createApp } from './app.factory';
import { env } from './config/env';
import { buildOpenApi } from './openapi';

/** Writes the API description that the web client is generated from. Needs no running server. */
const main = async (target: string) => {
  const app = await createApp({ env: { ...env, NODE_ENV: 'test' } });
  writeFileSync(target, `${JSON.stringify(buildOpenApi(app), null, 2)}\n`);
  await app.close();
};

void main(process.argv[2] ?? 'openapi.json');
