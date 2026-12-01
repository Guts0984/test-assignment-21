import 'reflect-metadata';
import { createApp } from './app.factory';
import { env } from './config/env';

const bootstrap = async () => {
  const app = await createApp({ env });
  await app.listen(env.API_PORT, '0.0.0.0');
};

void bootstrap();
