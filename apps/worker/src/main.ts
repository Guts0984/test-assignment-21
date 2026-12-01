import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { env } from './config/env';
import { WorkerModule } from './worker.module';

const bootstrap = async () => {
  const app = await NestFactory.createApplicationContext(WorkerModule.forRoot(env), {
    logger: ['log', 'warn', 'error'],
  });
  app.enableShutdownHooks();
  new Logger('worker').log(`ready (${env.NODE_ENV})`);
};

void bootstrap();
