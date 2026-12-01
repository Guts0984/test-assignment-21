import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { securityHeaders } from './common/http/headers';
import { jsonBody, lastResort, noStore, originCheck } from './common/http/middleware';
import type { InfraOptions } from './infra/infra.module';
import { RedisIoAdapter } from './modules/realtime/redis-io.adapter';
import { buildOpenApi } from './openapi';

/** Routes whose body is a byte stream, not JSON. */
const RAW_BODY_PATHS: readonly string[] = ['/api/photos'];

/** The whole HTTP application, as the process and the tests both run it. */
export const createApp = async (options: InfraOptions) => {
  const { env } = options;
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(options), {
    bodyParser: false,
    logger: env.NODE_ENV === 'test' ? ['error'] : ['log', 'warn', 'error'],
  });
  app.set('trust proxy', env.EDGE_SUBNET);
  // Answers differ per viewer and are never cached; hashing each one is wasted work.
  app.set('etag', false);
  app.disable('x-powered-by');
  app.useWebSocketAdapter(new RedisIoAdapter(app, env));
  app.use(securityHeaders(env.COOKIE_SECURE));
  app.enableCors({ origin: [new URL(env.PUBLIC_ORIGIN).origin], credentials: true });
  app.use(noStore, originCheck(env.PUBLIC_ORIGIN), cookieParser(), jsonBody(RAW_BODY_PATHS));
  SwaggerModule.setup('docs', app, buildOpenApi(app));
  app.enableShutdownHooks();
  await app.init();
  app.use(lastResort);
  return app;
};
